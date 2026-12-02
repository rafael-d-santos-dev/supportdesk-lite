import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createServerApp } from '../../server.ts';
import {
  createApiApp,
  resolveTrustProxy,
  type TrustProxySetting,
} from '../app.ts';
import {
  DEFAULT_STANDALONE_POOL_MAX,
  DEFAULT_VERCEL_POOL_MAX,
  getPool,
  resolvePgPoolMax,
  resolvePoolConfig,
} from '../db.ts';
import { GENERIC_RATE_LIMIT_MESSAGE } from '../middleware/security.ts';
import { createVercelApp } from '../vercel.ts';

test('resolveTrustProxy defaults to false, enables 1 only when VERCEL==="1", and rejects permissive values', () => {
  assert.equal(resolveTrustProxy(undefined, {}), false);
  assert.equal(resolveTrustProxy(undefined, { VERCEL: '0' }), false);
  assert.equal(resolveTrustProxy(undefined, { VERCEL: 'false' }), false);
  assert.equal(resolveTrustProxy(undefined, { VERCEL: 'true' }), false);
  assert.equal(resolveTrustProxy(undefined, { VERCEL: '1' }), 1);

  assert.equal(resolveTrustProxy(false, { VERCEL: '1' }), false);
  assert.equal(resolveTrustProxy(1, {}), 1);

  assert.throws(
    () => resolveTrustProxy(true as unknown as TrustProxySetting, {}),
    /Invalid trustProxy setting/
  );
  assert.throws(
    () => resolveTrustProxy(2 as unknown as TrustProxySetting, {}),
    /Invalid trustProxy setting/
  );
});

test('createApiApp and createVercelApp configure trust proxy per environment while standalone createServerApp always keeps false', async (t) => {
  const originalVercel = process.env.VERCEL;
  delete process.env.VERCEL;

  const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'supportdesk-v3-dist-'));
  fs.writeFileSync(
    path.join(distDir, 'index.html'),
    '<!doctype html><html><body><div id="root"></div></body></html>'
  );

  t.after(() => {
    if (originalVercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = originalVercel;
    }
    fs.rmSync(distDir, { recursive: true, force: true });
  });

  const defaultApiApp = createApiApp();
  assert.equal(defaultApiApp.get('trust proxy'), false);

  const explicitVercelApiApp = createApiApp({ trustProxy: 1 });
  assert.equal(explicitVercelApiApp.get('trust proxy'), 1);

  const nonVercelEntryApp = createVercelApp({ env: {} });
  assert.equal(nonVercelEntryApp.get('trust proxy'), false);

  const vercelEntryApp = createVercelApp({ env: { VERCEL: '1' } });
  assert.equal(vercelEntryApp.get('trust proxy'), 1);

  // Even if VERCEL=1 is set in env, standalone/dev servers keep trust proxy = false.
  process.env.VERCEL = '1';
  const standaloneProd = await createServerApp({ isProduction: true, distDir });
  try {
    assert.equal(standaloneProd.app.get('trust proxy'), false);
  } finally {
    await standaloneProd.close();
  }

  const standaloneDev = await createServerApp({ isProduction: false });
  try {
    assert.equal(standaloneDev.app.get('trust proxy'), false);
  } finally {
    await standaloneDev.close();
  }
});

test('Vercel trust proxy = 1 isolates rate limits per single trusted proxy client IP without ValidationError', async (t) => {
  const app = createVercelApp({
    env: { VERCEL: '1' },
    isProduction: true,
    enableHsts: false,
    rateLimits: {
      authVerify: { limit: 1, windowMs: 60_000 },
    },
  });
  assert.equal(app.get('trust proxy'), 1);

  const httpServer = createHttpServer(app);
  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  t.after(async () => {
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  });

  const address = httpServer.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const consoleErrors: string[] = [];
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    consoleErrors.push(args.map((a) => String(a)).join(' '));
  };

  try {
    // Client A reaches limit (401 -> 429)
    const clientA1 = await fetch(`${baseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: { 'X-Forwarded-For': '198.51.100.10' },
    });
    assert.equal(clientA1.status, 401);

    const clientA2 = await fetch(`${baseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: { 'X-Forwarded-For': '198.51.100.10' },
    });
    assert.equal(clientA2.status, 429);
    assert.deepEqual(await clientA2.json(), {
      error: GENERIC_RATE_LIMIT_MESSAGE,
      code: 'RATE_LIMIT_EXCEEDED',
    });

    // Spoofing leftmost X-Forwarded-For hop cannot bypass single-hop trust proxy for Client A
    const clientASpoofed = await fetch(`${baseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: {
        'X-Forwarded-For': '203.0.113.99, 198.51.100.10',
        Forwarded: 'for=203.0.113.42;proto=https',
      },
    });
    assert.equal(clientASpoofed.status, 429);

    // Distinct Client B retains independent quota
    const clientB1 = await fetch(`${baseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: { 'X-Forwarded-For': '198.51.100.20' },
    });
    assert.equal(clientB1.status, 401);

    assert.equal(
      consoleErrors.some(
        (msg) => msg.includes('ValidationError') || msg.includes('ERR_ERL_')
      ),
      false
    );
  } finally {
    console.error = originalConsoleError;
  }
});

test('resolvePgPoolMax and resolvePoolConfig enforce environment defaults, strict bounds, and secret-safe errors', () => {
  assert.equal(resolvePgPoolMax({}), DEFAULT_STANDALONE_POOL_MAX);
  assert.equal(DEFAULT_STANDALONE_POOL_MAX, 10);
  assert.equal(resolvePgPoolMax({ PG_POOL_MAX: '   ' }), 10);
  assert.equal(resolvePgPoolMax({ VERCEL: '0' }), 10);

  assert.equal(resolvePgPoolMax({ VERCEL: '1' }), DEFAULT_VERCEL_POOL_MAX);
  assert.equal(DEFAULT_VERCEL_POOL_MAX, 3);
  assert.equal(resolvePgPoolMax({ VERCEL: '1', PG_POOL_MAX: '' }), 3);

  assert.equal(resolvePgPoolMax({ PG_POOL_MAX: '1' }), 1);
  assert.equal(resolvePgPoolMax({ PG_POOL_MAX: ' 5 ' }), 5);
  assert.equal(resolvePgPoolMax({ PG_POOL_MAX: '20' }), 20);
  assert.equal(resolvePgPoolMax({ VERCEL: '1', PG_POOL_MAX: '2' }), 2);

  for (const invalid of ['0', '-1', '21', '100', '3.5', 'abc', '5px']) {
    assert.throws(
      () =>
        resolvePoolConfig({
          DATABASE_URL: 'postgresql://secret-user:secret-pass@db.example.invalid/app?sslmode=require',
          PG_POOL_MAX: invalid,
        }),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /Invalid PG_POOL_MAX environment variable/);
        assert.equal(err.message.includes('secret-user'), false);
        assert.equal(err.message.includes('secret-pass'), false);
        assert.equal(err.message.includes('postgresql://'), false);
        return true;
      }
    );
  }

  assert.throws(
    () => resolvePoolConfig({}),
    /DATABASE_URL environment variable is not configured/
  );

  const vercelConfig = resolvePoolConfig({
    VERCEL: '1',
    DATABASE_URL: 'postgresql://user:pass@ep-demo-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require',
  });
  assert.equal(vercelConfig.max, 3);
  assert.equal(vercelConfig.idleTimeoutMillis, 30_000);
  assert.equal(vercelConfig.connectionTimeoutMillis, 10_000);
});

test('getPool lazily creates and reuses globalThis singleton with standalone (10) and Vercel (3) pool limits', async (t) => {
  const dummyUrl =
    'postgresql://test-user:test-pass@127.0.0.1:5432/supportdesk_test?sslmode=require';
  const originalDbUrl = process.env.DATABASE_URL;
  const originalVercel = process.env.VERCEL;
  const originalPoolMax = process.env.PG_POOL_MAX;
  const originalGlobalPool = globalThis._supportDeskPgPool;

  const resetPool = async () => {
    const active = globalThis._supportDeskPgPool;
    globalThis._supportDeskPgPool = undefined;
    if (active && active !== originalGlobalPool) {
      await active.end();
    }
  };

  t.after(async () => {
    await resetPool();
    globalThis._supportDeskPgPool = originalGlobalPool;
    if (originalDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDbUrl;
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
    if (originalPoolMax === undefined) delete process.env.PG_POOL_MAX;
    else process.env.PG_POOL_MAX = originalPoolMax;
  });

  // 1. Standalone mode -> max 10 + singleton reuse
  await resetPool();
  process.env.DATABASE_URL = dummyUrl;
  delete process.env.VERCEL;
  delete process.env.PG_POOL_MAX;

  const standalonePoolA = getPool();
  const standalonePoolB = getPool();
  assert.equal(standalonePoolA, standalonePoolB);
  assert.equal(globalThis._supportDeskPgPool, standalonePoolA);
  assert.equal(standalonePoolA.options.max, 10);

  // 2. Vercel serverless mode -> max 3 + singleton reuse
  await resetPool();
  process.env.DATABASE_URL = dummyUrl;
  process.env.VERCEL = '1';
  delete process.env.PG_POOL_MAX;

  const vercelPoolA = getPool();
  const vercelPoolB = getPool();
  assert.equal(vercelPoolA, vercelPoolB);
  assert.equal(vercelPoolA.options.max, 3);

  // 3. Explicit validated override -> max 4
  await resetPool();
  process.env.DATABASE_URL = dummyUrl;
  process.env.VERCEL = '1';
  process.env.PG_POOL_MAX = '4';

  const overridePool = getPool();
  assert.equal(overridePool.options.max, 4);
});
