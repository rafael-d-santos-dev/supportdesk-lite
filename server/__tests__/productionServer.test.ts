import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createServerApp,
  resolvePort,
  shouldRunMigrationsOnStartup,
} from '../../server.ts';

async function listenOnRandomPort(
  isProduction: boolean,
  distDir?: string
): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const { httpServer } = await createServerApp({
    isProduction,
    distDir,
  });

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

test('resolvePort uses 3000 fallback and validates integer range 1..65535', () => {
  const originalPort = process.env.PORT;
  try {
    delete process.env.PORT;
    assert.equal(resolvePort(undefined), 3000);
    process.env.PORT = '8080';
    assert.equal(resolvePort(), 8080);
  } finally {
    if (originalPort === undefined) {
      delete process.env.PORT;
    } else {
      process.env.PORT = originalPort;
    }
  }

  assert.equal(resolvePort(''), 3000);
  assert.equal(resolvePort('   '), 3000);
  assert.equal(resolvePort('1'), 1);
  assert.equal(resolvePort(' 4123 '), 4123);
  assert.equal(resolvePort('65535'), 65535);

  for (const invalid of ['0', '65536', '-1', 'abc', '3000px', '3000.5']) {
    assert.throws(() => resolvePort(invalid), {
      message: /Invalid PORT environment variable/,
    });
  }
});

test('createServerApp throws clear error in production when dist/index.html is missing', async () => {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'supportdesk-empty-dist-'));
  try {
    await assert.rejects(
      () => createServerApp({ isProduction: true, distDir: emptyDir }),
      {
        message: /Production frontend build not found/,
      }
    );
  } finally {
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});

test('production server serves dist static assets, SPA fallback, and API 404 without Vite', async (t) => {
  const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'supportdesk-dist-'));
  const assetsDir = path.join(distDir, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.writeFileSync(
    path.join(distDir, 'index.html'),
    '<!doctype html><html><head><title>SupportDesk Test</title></head><body><div id="root"></div></body></html>'
  );
  fs.writeFileSync(
    path.join(assetsDir, 'app-test.js'),
    'console.log("asset-ok");'
  );

  const server = await listenOnRandomPort(true, distDir);
  t.after(async () => {
    await server.close();
    fs.rmSync(distDir, { recursive: true, force: true });
  });

  const healthRes = await fetch(`${server.baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const healthJson = (await healthRes.json()) as {
    ok: boolean;
    service: string;
  };
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.service, 'supportdesk-lite');

  const rootRes = await fetch(`${server.baseUrl}/`);
  assert.equal(rootRes.status, 200);
  assert.match(rootRes.headers.get('content-type') ?? '', /text\/html/);
  assert.equal(rootRes.headers.get('cache-control'), 'no-cache');
  const rootHtml = await rootRes.text();
  assert.match(rootHtml, /SupportDesk Test/);

  const assetRes = await fetch(`${server.baseUrl}/assets/app-test.js`);
  assert.equal(assetRes.status, 200);
  assert.match(assetRes.headers.get('content-type') ?? '', /javascript/);
  assert.equal(await assetRes.text(), 'console.log("asset-ok");');

  for (const spaRoute of ['/settings', '/tickets', '/dashboard/overview']) {
    const spaRes = await fetch(`${server.baseUrl}${spaRoute}`);
    assert.equal(spaRes.status, 200);
    assert.match(spaRes.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(spaRes.headers.get('cache-control'), 'no-cache');
    assert.match(await spaRes.text(), /SupportDesk Test/);
  }

  const missingAssetRes = await fetch(`${server.baseUrl}/assets/missing.js`);
  assert.equal(missingAssetRes.status, 404);
  const missingAssetJson = (await missingAssetRes.json()) as { error: string };
  assert.equal(missingAssetJson.error, 'Asset not found.');

  for (const apiPath of ['/api/rota-inexistente', '/api']) {
    const api404Res = await fetch(`${server.baseUrl}${apiPath}`);
    assert.equal(api404Res.status, 404);
    assert.match(api404Res.headers.get('content-type') ?? '', /application\/json/);
    const api404Json = (await api404Res.json()) as { error: string };
    assert.equal(api404Json.error, 'API route not found');
  }

  const unauthTicketsRes = await fetch(`${server.baseUrl}/api/tickets`);
  assert.equal(unauthTicketsRes.status, 401);
});

test('shouldRunMigrationsOnStartup respects SKIP_MIGRATIONS without altering default startup', () => {
  assert.equal(shouldRunMigrationsOnStartup({}), true);
  assert.equal(shouldRunMigrationsOnStartup({ SKIP_MIGRATIONS: 'false' }), true);
  assert.equal(shouldRunMigrationsOnStartup({ SKIP_MIGRATIONS: '0' }), true);
  assert.equal(shouldRunMigrationsOnStartup({ SKIP_MIGRATIONS: 'true' }), false);
  assert.equal(shouldRunMigrationsOnStartup({ SKIP_MIGRATIONS: ' TRUE ' }), false);
});

test('production configuration keeps .env.example clean, .gitignore protective, and migration scripts separated', () => {
  const repoRoot = process.cwd();
  const envExample = fs.readFileSync(path.join(repoRoot, '.env.example'), 'utf8');
  const gitignore = fs.readFileSync(path.join(repoRoot, '.gitignore'), 'utf8');
  const pkg = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')
  ) as { scripts: Record<string, string> };

  for (const requiredKey of [
    'DATABASE_URL=',
    'FIREBASE_PROJECT_ID=',
    'PORT=',
    'NODE_ENV=',
    'ENABLE_HSTS=',
    'SKIP_MIGRATIONS=',
    'VITE_FIREBASE_API_KEY=',
    'VITE_FIREBASE_APP_ID=',
    'DISABLE_HMR=',
  ]) {
    assert.ok(
      envExample.includes(requiredKey),
      `Expected .env.example to define ${requiredKey}`
    );
  }

  assert.equal(envExample.includes('GEMINI_API_KEY'), false);
  assert.equal(envExample.includes('APP_URL'), false);
  assert.match(envExample, /^DATABASE_URL=\s*$/m);
  assert.match(envExample, /^VITE_FIREBASE_API_KEY=\s*$/m);
  assert.match(envExample, /^VITE_FIREBASE_APP_ID=\s*$/m);
  assert.equal(/postgres(ql)?:\/\//i.test(envExample), false);
  assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(envExample), false);

  for (const ignoreRule of [
    '.env*',
    '!.env.example',
    '*firebase-adminsdk*.json',
    '*service-account*.json',
    '*.pem',
    '*.key',
  ]) {
    assert.ok(
      gitignore.split(/\r?\n/).includes(ignoreRule),
      `Expected .gitignore to contain ${ignoreRule}`
    );
  }

  assert.match(pkg.scripts.build, /build\/server\.js/);
  assert.match(pkg.scripts.build, /build\/migrate\.js/);
  assert.equal(pkg.scripts.start, 'NODE_ENV=production node build/server.js');
  assert.equal(pkg.scripts.migrate, 'tsx server/migrateCli.ts');
  assert.equal(pkg.scripts['migrate:prod'], 'NODE_ENV=production node build/migrate.js');
});

async function allocateEphemeralPort(): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (!address || typeof address === 'string') {
        probe.close(() => reject(new Error('Failed to allocate ephemeral port.')));
        return;
      }
      const { port } = address;
      probe.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

test('migration library has no CLI side effects and build/server.js excludes migration CLI runner', async () => {
  const repoRoot = process.cwd();
  const migrateSource = fs.readFileSync(
    path.join(repoRoot, 'server', 'migrate.ts'),
    'utf8'
  );
  const migrateCliSource = fs.readFileSync(
    path.join(repoRoot, 'server', 'migrateCli.ts'),
    'utf8'
  );
  const serverBundlePath = path.join(repoRoot, 'build', 'server.js');
  const migrateBundlePath = path.join(repoRoot, 'build', 'migrate.js');

  assert.equal(migrateSource.includes('isEntryPoint'), false);
  assert.equal(migrateSource.includes('process.exit'), false);
  assert.equal(migrateSource.includes('dotenv/config'), false);

  assert.match(migrateCliSource, /runMigrationCli/);
  assert.match(migrateCliSource, /getPool\(\)\.end\(\)/);
  assert.match(migrateCliSource, /process\.exit\(exitCode\)/);

  // Importing server/migrate.ts must never trigger DB access or process.exit.
  const importedMigrate = await import('../migrate.ts');
  assert.equal(typeof importedMigrate.runMigrations, 'function');

  assert.ok(
    fs.existsSync(serverBundlePath),
    'build/server.js must exist before verification (run "npm run build" first).'
  );
  assert.ok(
    fs.existsSync(migrateBundlePath),
    'build/migrate.js must exist before verification (run "npm run build" first).'
  );

  const serverBundle = fs.readFileSync(serverBundlePath, 'utf8');
  const migrateBundle = fs.readFileSync(migrateBundlePath, 'utf8');

  assert.equal(serverBundle.includes('runMigrationCli'), false);
  assert.equal(serverBundle.includes('Database migrations completed'), false);
  assert.equal(serverBundle.includes('Failed to run database migrations'), false);
  assert.equal((serverBundle.match(/process\.exit\(/g) ?? []).length, 1);

  assert.match(migrateBundle, /runMigrationCli/);
  assert.match(migrateBundle, /Database migrations completed/);
  assert.match(migrateBundle, /Failed to run database migrations/);
  assert.match(migrateBundle, /getPool\(\)\.end\(\)/);
  assert.match(migrateBundle, /process\.exit\(exitCode\)/);
});

test('compiled build/server.js starts with SKIP_MIGRATIONS=true, no DATABASE_URL, serves /api/health, and stays alive', async (t) => {
  const repoRoot = process.cwd();
  const serverBundlePath = path.join(repoRoot, 'build', 'server.js');
  assert.ok(
    fs.existsSync(serverBundlePath),
    'build/server.js must exist before running subprocess regression test (run "npm run build" first).'
  );

  const tempWorkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'supportdesk-prod-proc-'));
  const tempDistDir = path.join(tempWorkDir, 'dist');
  fs.mkdirSync(tempDistDir, { recursive: true });
  fs.writeFileSync(
    path.join(tempDistDir, 'index.html'),
    '<!doctype html><html><head><title>Isolated Prod Test</title></head><body><div id="root"></div></body></html>'
  );

  const port = await allocateEphemeralPort();
  const childEnv: NodeJS.ProcessEnv = { ...process.env };
  delete childEnv.DATABASE_URL;
  childEnv.NODE_ENV = 'production';
  childEnv.SKIP_MIGRATIONS = 'true';
  childEnv.ENABLE_HSTS = 'false';
  childEnv.PORT = String(port);

  const child = spawn(process.execPath, [serverBundlePath], {
    cwd: tempWorkDir,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    stdout += chunk.toString('utf8');
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8');
  });

  let exitedEarly: { code: number | null; signal: NodeJS.Signals | null } | null = null;
  const earlyExitPromise = new Promise<never>((_resolve, reject) => {
    child.once('exit', (code, signal) => {
      exitedEarly = { code, signal };
      reject(
        new Error(
          `Production server exited unexpectedly (code=${code}, signal=${signal}). stdout=${stdout} stderr=${stderr}`
        )
      );
    });
  });

  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      await new Promise<void>((resolve) => {
        const forceTimer = setTimeout(() => {
          if (child.exitCode === null && child.signalCode === null) {
            child.kill('SIGKILL');
          }
          resolve();
        }, 2000);
        child.once('exit', () => {
          clearTimeout(forceTimer);
          resolve();
        });
        child.kill('SIGTERM');
      });
    }
    fs.rmSync(tempWorkDir, { recursive: true, force: true });
  });

  const healthUrl = `http://127.0.0.1:${port}/api/health`;
  const deadline = Date.now() + 8000;
  let healthOk = false;

  while (Date.now() < deadline && !healthOk) {
    if (exitedEarly) {
      await earlyExitPromise;
    }

    try {
      const res = await Promise.race([fetch(healthUrl), earlyExitPromise]);
      if (res.status === 200) {
        const body = (await res.json()) as { ok: boolean; service: string };
        assert.equal(body.ok, true);
        assert.equal(body.service, 'supportdesk-lite');
        healthOk = true;
        break;
      }
    } catch (err) {
      if (exitedEarly) {
        throw err;
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  assert.equal(
    healthOk,
    true,
    `Timed out waiting for /api/health on port ${port}. stdout=${stdout} stderr=${stderr}`
  );

  // Confirm the process remains alive after serving health and serves the isolated dist/index.html.
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(child.exitCode, null, `Server exited prematurely: stdout=${stdout} stderr=${stderr}`);
  assert.equal(child.signalCode, null);

  const secondHealthRes = await fetch(healthUrl);
  assert.equal(secondHealthRes.status, 200);

  const rootRes = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(rootRes.status, 200);
  assert.match(await rootRes.text(), /Isolated Prod Test/);

  assert.match(stdout, /Database startup migrations skipped \(SKIP_MIGRATIONS=true\)/);
  assert.match(stdout, /SupportDesk Lite production server listening/);
  assert.equal(stderr, '');
});

test('built dist/ excludes AuthTestPage and /auth-test while preserving real Firebase auth and Live Demo entry', () => {
  const repoRoot = process.cwd();
  const distDir = path.join(repoRoot, 'dist');
  const distAssetsDir = path.join(distDir, 'assets');

  assert.ok(
    fs.existsSync(path.join(distDir, 'index.html')),
    'dist/index.html must exist before bundle verification (run "npm run build" first).'
  );
  assert.ok(
    fs.existsSync(distAssetsDir),
    'dist/assets must exist before bundle verification.'
  );

  const assetFiles = fs.readdirSync(distAssetsDir);
  assert.equal(
    assetFiles.some((file) => /AuthTestPage/i.test(file)),
    false,
    'Built dist/assets must not emit an AuthTestPage chunk.'
  );

  const jsBundles = assetFiles.filter((file) => file.endsWith('.js'));
  assert.ok(jsBundles.length >= 1, 'Expected at least one built JS bundle in dist/assets.');

  const combinedBundle = jsBundles
    .map((file) => fs.readFileSync(path.join(distAssetsDir, file), 'utf8'))
    .join('\n');

  assert.equal(/AuthTestPage|\/auth-test/.test(combinedBundle), false);
  assert.match(combinedBundle, /supportdesk-lite-fa2b3\.firebaseapp\.com/);
  assert.match(combinedBundle, /auth\/popup-blocked/);
  assert.match(combinedBundle, /Explore Live Demo/);
});
