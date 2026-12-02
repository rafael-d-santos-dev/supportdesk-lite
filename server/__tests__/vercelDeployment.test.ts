import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Express } from 'express';

async function importVercelApiApp(): Promise<Express> {
  const repoRoot = process.cwd();
  const bundlePath = path.join(repoRoot, 'build', 'vercel-api.js');
  assert.ok(
    fs.existsSync(bundlePath),
    'build/vercel-api.js must exist before importing api/index.js (run "npm run build" first).'
  );

  const mod = (await import('../../api/index.js')) as { default: Express };
  return mod.default;
}

async function listenExpressApp(app: Express): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const httpServer = createHttpServer(app);
  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });

  const address = httpServer.address();
  assert.ok(address && typeof address === 'object');

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        httpServer.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      }),
  };
}

test('npm run build produces frontend dist and all backend/Vercel bundles', () => {
  const repoRoot = process.cwd();
  const expectedOutputs = [
    path.join(repoRoot, 'dist', 'index.html'),
    path.join(repoRoot, 'build', 'server.js'),
    path.join(repoRoot, 'build', 'migrate.js'),
    path.join(repoRoot, 'build', 'vercel-api.js'),
  ];

  for (const outputPath of expectedOutputs) {
    assert.ok(
      fs.existsSync(outputPath),
      `Expected build artifact to exist: ${path.relative(repoRoot, outputPath)}`
    );
  }
});

test('api/index.js imports cleanly without DATABASE_URL, listener, Vite, or migrations and works without dist/', async (t) => {
  const emptyDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'supportdesk-vercel-api-')
  );
  const originalCwd = process.cwd();
  const originalDbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;

  let app: Express;
  let server: Awaited<ReturnType<typeof listenExpressApp>>;
  try {
    app = await importVercelApiApp();
    assert.equal(typeof app, 'function');
    assert.equal(app.get('trust proxy'), false);

    process.chdir(emptyDir);
    server = await listenExpressApp(app);
  } finally {
    process.chdir(originalCwd);
    if (originalDbUrl !== undefined) {
      process.env.DATABASE_URL = originalDbUrl;
    }
  }

  t.after(async () => {
    await server.close();
    fs.rmSync(emptyDir, { recursive: true, force: true });
  });

  const healthRes = await fetch(`${server.baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('cache-control'), 'no-store');
  const healthJson = (await healthRes.json()) as {
    ok: boolean;
    service: string;
    timestamp: string;
  };
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.service, 'supportdesk-lite');
  assert.ok(!Number.isNaN(Date.parse(healthJson.timestamp)));

  // Root HTML is served by Vercel static CDN, never by the serverless API function.
  const rootRes = await fetch(`${server.baseUrl}/`);
  assert.equal(rootRes.status, 404);
});

test('Vercel API entrypoint enforces 401 on protected routes and JSON 404 on unknown /api/* paths', async (t) => {
  const app = await importVercelApiApp();
  const server = await listenExpressApp(app);
  t.after(async () => {
    await server.close();
  });

  const protectedResponses = await Promise.all([
    fetch(`${server.baseUrl}/api/auth/verify`, { method: 'POST' }),
    fetch(`${server.baseUrl}/api/me`),
    fetch(`${server.baseUrl}/api/tickets`),
    fetch(`${server.baseUrl}/api/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Test' }),
    }),
    fetch(`${server.baseUrl}/api/tickets/TCK-1001`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Updated' }),
    }),
    fetch(`${server.baseUrl}/api/tickets/TCK-1001`, { method: 'DELETE' }),
  ]);

  for (const res of protectedResponses) {
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(
      res.headers.get('cross-origin-opener-policy'),
      'same-origin-allow-popups'
    );
  }

  for (const unknownPath of ['/api', '/api/unknown-route', '/api/v1/health']) {
    const res = await fetch(`${server.baseUrl}${unknownPath}`);
    assert.equal(res.status, 404);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await res.json(), { error: 'API route not found' });
  }
});

test('build/vercel-api.js has no unresolved .ts imports, no Vite/static/migration/listener code, and no secrets', () => {
  const repoRoot = process.cwd();
  const vercelSource = fs.readFileSync(
    path.join(repoRoot, 'server', 'vercel.ts'),
    'utf8'
  );
  const vercelWrapper = fs.readFileSync(
    path.join(repoRoot, 'api', 'index.js'),
    'utf8'
  );
  const bundlePath = path.join(repoRoot, 'build', 'vercel-api.js');
  const bundle = fs.readFileSync(bundlePath, 'utf8');

  assert.match(vercelSource, /createApiApp/);
  assert.equal(/\.listen\(/.test(vercelSource), false);
  assert.match(vercelWrapper, /\.\.\/build\/vercel-api\.js/);

  // Zero unresolved local TypeScript import specifiers in the compiled ESM bundle.
  assert.equal(
    /(?:import|from)\s+['"]\.[^'"]*\.ts['"]/.test(bundle),
    false,
    'build/vercel-api.js must not contain unresolved relative .ts imports.'
  );

  // External packages & Node built-ins remain external via --packages=external.
  assert.match(bundle, /from\s+["']express["']/);
  assert.match(bundle, /from\s+["']helmet["']/);
  assert.match(bundle, /from\s+["']pg["']/);

  // No Vite, static dist serving, migration runner, dotenv, or HTTP server listen calls.
  assert.equal(/\bvite\b/i.test(bundle), false);
  assert.equal(/express\.static/.test(bundle), false);
  assert.equal(/runMigrations|runMigrationCli/.test(bundle), false);
  assert.equal(/dotenv/.test(bundle), false);
  assert.equal(/\.listen\(/.test(bundle), false);

  // No hardcoded secrets or credentials.
  assert.equal(/postgres(ql)?:\/\//i.test(bundle), false);
  assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(bundle), false);
  assert.equal(/BEGIN PRIVATE KEY/.test(bundle), false);
});

test('vercel.json defines valid Vite output, API/SPA rewrites, and non-conflicting security headers', () => {
  const repoRoot = process.cwd();
  const vercelConfigPath = path.join(repoRoot, 'vercel.json');
  const raw = fs.readFileSync(vercelConfigPath, 'utf8');
  const config = JSON.parse(raw) as {
    buildCommand?: string;
    outputDirectory?: string;
    rewrites?: Array<{ source: string; destination: string }>;
    headers?: Array<{
      source: string;
      headers: Array<{ key: string; value: string }>;
    }>;
  };

  assert.equal(config.buildCommand, 'npm run build');
  assert.equal(config.outputDirectory, 'dist');

  assert.ok(Array.isArray(config.rewrites) && config.rewrites.length >= 2);
  const apiRewrite = config.rewrites.find(
    (r) => r.destination === '/api/index.js'
  );
  const spaRewrite = config.rewrites.find(
    (r) => r.destination === '/index.html'
  );
  assert.ok(apiRewrite, 'Expected API rewrite pointing to /api/index.js');
  assert.ok(spaRewrite, 'Expected SPA fallback rewrite pointing to /index.html');

  // Verify SPA fallback rewrite matches SPA paths while excluding /api, /api/*, and /assets/*.
  const spaRegex = new RegExp(`^${spaRewrite.source}$`);
  for (const spaPath of ['/tickets', '/settings', '/dashboard/overview']) {
    assert.equal(
      spaRegex.test(spaPath),
      true,
      `Expected SPA rewrite to match ${spaPath}`
    );
  }
  for (const excludedPath of [
    '/api',
    '/api/health',
    '/api/tickets',
    '/assets/missing.js',
  ]) {
    assert.equal(
      spaRegex.test(excludedPath),
      false,
      `Expected SPA rewrite to exclude ${excludedPath}`
    );
  }

  assert.ok(Array.isArray(config.headers) && config.headers.length === 1);
  const staticHeadersRule = config.headers[0];
  const headerSourceRegex = new RegExp(`^${staticHeadersRule.source}$`);

  assert.equal(headerSourceRegex.test('/'), true);
  assert.equal(headerSourceRegex.test('/tickets'), true);
  assert.equal(headerSourceRegex.test('/assets/app.js'), true);
  assert.equal(
    headerSourceRegex.test('/api'),
    false,
    'Static headers in vercel.json must not overlap with /api'
  );
  assert.equal(
    headerSourceRegex.test('/api/health'),
    false,
    'Static headers in vercel.json must not overlap with /api/*'
  );

  const headerMap = new Map(
    staticHeadersRule.headers.map((h) => [h.key.toLowerCase(), h.value])
  );
  assert.equal(
    headerMap.get('cross-origin-opener-policy'),
    'same-origin-allow-popups'
  );
  assert.equal(headerMap.get('x-content-type-options'), 'nosniff');
  assert.equal(
    headerMap.get('referrer-policy'),
    'strict-origin-when-cross-origin'
  );
  assert.equal(headerMap.get('x-frame-options'), 'SAMEORIGIN');

  // Must not prematurely add HSTS or an untested restrictive CSP in vercel.json.
  assert.equal(headerMap.has('strict-transport-security'), false);
  assert.equal(headerMap.has('content-security-policy'), false);
});
