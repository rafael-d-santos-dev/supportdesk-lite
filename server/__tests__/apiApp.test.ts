import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiApp, type CreateApiAppOptions } from '../app.ts';
import {
  GENERIC_RATE_LIMIT_MESSAGE,
  RATE_LIMIT_POLICIES,
} from '../middleware/security.ts';

async function listenApiApp(options?: CreateApiAppOptions): Promise<{
  baseUrl: string;
  app: ReturnType<typeof createApiApp>;
  close: () => Promise<void>;
}> {
  const app = createApiApp(options);
  const httpServer = createHttpServer(app);

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });

  const address = httpServer.address();
  assert.ok(address && typeof address === 'object');

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    app,
    close: () =>
      new Promise<void>((resolve, reject) => {
        httpServer.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      }),
  };
}

test('server/app.ts has no Vite, static dist, migration, or HTTP listener side effects', async () => {
  const appSource = fs.readFileSync(
    path.resolve(process.cwd(), 'server', 'app.ts'),
    'utf8'
  );

  assert.equal(/vite/i.test(appSource), false);
  assert.equal(/express\.static/.test(appSource), false);
  assert.equal(/distIndexPath|index\.html/.test(appSource), false);
  assert.equal(/runMigrations|migrate/.test(appSource), false);
  assert.equal(/\.listen\(/.test(appSource), false);
  assert.equal(/dotenv/.test(appSource), false);

  // Importing and creating the API app must not initialize PG pool or Firebase Admin eagerly.
  const originalDbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    const app = createApiApp({ isProduction: true });
    assert.equal(typeof app, 'function');
    assert.equal(app.get('trust proxy'), false);
  } finally {
    if (originalDbUrl !== undefined) {
      process.env.DATABASE_URL = originalDbUrl;
    }
  }
});

test('createApiApp initializes cleanly without a local dist/ directory and does not serve frontend static files', async (t) => {
  const emptyDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'supportdesk-api-only-')
  );
  const originalCwd = process.cwd();

  let server: Awaited<ReturnType<typeof listenApiApp>>;
  try {
    process.chdir(emptyDir);
    server = await listenApiApp({ isProduction: true, enableHsts: true });
  } finally {
    process.chdir(originalCwd);
  }

  t.after(async () => {
    await server.close();
    fs.rmSync(emptyDir, { recursive: true, force: true });
  });

  const healthRes = await fetch(`${server.baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('cache-control'), 'no-store');
  const healthBody = (await healthRes.json()) as {
    ok: boolean;
    service: string;
    timestamp: string;
  };
  assert.equal(healthBody.ok, true);
  assert.equal(healthBody.service, 'supportdesk-lite');
  assert.ok(!Number.isNaN(Date.parse(healthBody.timestamp)));

  // Non-API routes are not served by the API-only factory.
  const rootRes = await fetch(`${server.baseUrl}/`);
  assert.equal(rootRes.status, 404);
});

test('createApiApp enforces 401 on protected routes, JSON 404 on unknown /api/* paths, JSON validation, and Helmet headers', async (t) => {
  const server = await listenApiApp({ isProduction: true, enableHsts: true });
  t.after(async () => {
    await server.close();
  });

  const protectedRequests = await Promise.all([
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

  for (const res of protectedRequests) {
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(
      res.headers.get('referrer-policy'),
      'strict-origin-when-cross-origin'
    );
    assert.equal(
      res.headers.get('cross-origin-opener-policy'),
      'same-origin-allow-popups'
    );
    assert.equal(res.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.match(
      res.headers.get('strict-transport-security') ?? '',
      /max-age=15552000/
    );
  }

  for (const unknownPath of ['/api', '/api/unknown-route', '/api/v1/test']) {
    const res = await fetch(`${server.baseUrl}${unknownPath}`);
    assert.equal(res.status, 404);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await res.json(), { error: 'API route not found' });
  }

  const malformedJsonRes = await fetch(`${server.baseUrl}/api/tickets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"title":',
  });
  assert.equal(malformedJsonRes.status, 400);
  assert.equal(malformedJsonRes.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await malformedJsonRes.json(), {
    error: 'Invalid JSON payload.',
  });
});

test('createApiApp preserves default rate-limit policies and independent 429 enforcement', async (t) => {
  const defaultServer = await listenApiApp({
    isProduction: true,
    enableHsts: false,
  });
  t.after(async () => {
    await defaultServer.close();
  });

  const authRes = await fetch(`${defaultServer.baseUrl}/api/auth/verify`, {
    method: 'POST',
  });
  assert.equal(authRes.status, 401);
  assert.match(
    authRes.headers.get('ratelimit-policy') ?? '',
    new RegExp(`q=${RATE_LIMIT_POLICIES.authVerify.limit};`)
  );

  const meRes = await fetch(`${defaultServer.baseUrl}/api/me`);
  assert.equal(meRes.status, 401);
  assert.match(
    meRes.headers.get('ratelimit-policy') ?? '',
    new RegExp(`q=${RATE_LIMIT_POLICIES.meSync.limit};`)
  );

  const ticketsRes = await fetch(`${defaultServer.baseUrl}/api/tickets`);
  assert.equal(ticketsRes.status, 401);
  assert.match(
    ticketsRes.headers.get('ratelimit-policy') ?? '',
    new RegExp(`q=${RATE_LIMIT_POLICIES.tickets.limit};`)
  );

  const limitedServer = await listenApiApp({
    isProduction: true,
    enableHsts: false,
    rateLimits: {
      authVerify: { limit: 1, windowMs: 60_000 },
      meSync: { limit: 2, windowMs: 60_000 },
      tickets: { limit: 2, windowMs: 60_000 },
    },
  });
  t.after(async () => {
    await limitedServer.close();
  });

  const firstAuth = await fetch(`${limitedServer.baseUrl}/api/auth/verify`, {
    method: 'POST',
  });
  assert.equal(firstAuth.status, 401);

  const blockedAuth = await fetch(`${limitedServer.baseUrl}/api/auth/verify`, {
    method: 'POST',
  });
  assert.equal(blockedAuth.status, 429);
  assert.equal(blockedAuth.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await blockedAuth.json(), {
    error: GENERIC_RATE_LIMIT_MESSAGE,
    code: 'RATE_LIMIT_EXCEEDED',
  });

  const unaffectedMe = await fetch(`${limitedServer.baseUrl}/api/me`);
  assert.equal(unaffectedMe.status, 401);
});
