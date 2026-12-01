import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createServerApp, type CreateServerAppOptions } from '../../server.ts';
import {
  GENERIC_RATE_LIMIT_MESSAGE,
  RATE_LIMIT_POLICIES,
} from '../middleware/security.ts';

function createTempDistDir(): string {
  const distDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'supportdesk-sec-dist-')
  );
  const assetsDir = path.join(distDir, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.writeFileSync(
    path.join(distDir, 'index.html'),
    '<!doctype html><html><head><title>SupportDesk Security Test</title></head><body><div id="root"></div></body></html>'
  );
  fs.writeFileSync(
    path.join(assetsDir, 'bundle.js'),
    'console.log("security-asset-ok");'
  );
  return distDir;
}

async function startTestApp(options?: CreateServerAppOptions): Promise<{
  baseUrl: string;
  isProduction: boolean;
  close: () => Promise<void>;
}> {
  const { app, httpServer, isProduction, close } =
    await createServerApp(options);
  assert.equal(app.get('trust proxy'), false);

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });

  const address = httpServer.address();
  assert.ok(address && typeof address === 'object');

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    isProduction,
    close,
  };
}

test('centralized rate limit constants are configured with non-blocking production thresholds', () => {
  assert.equal(RATE_LIMIT_POLICIES.authVerify.windowMs, 15 * 60 * 1000);
  assert.equal(RATE_LIMIT_POLICIES.authVerify.limit, 30);
  assert.equal(RATE_LIMIT_POLICIES.meSync.windowMs, 15 * 60 * 1000);
  assert.equal(RATE_LIMIT_POLICIES.meSync.limit, 60);
  assert.equal(RATE_LIMIT_POLICIES.tickets.windowMs, 15 * 60 * 1000);
  assert.equal(RATE_LIMIT_POLICIES.tickets.limit, 120);
});

test('production security headers remove X-Powered-By, apply Helmet + HSTS, and preserve assets/SPA/API', async (t) => {
  const distDir = createTempDistDir();
  const server = await startTestApp({
    isProduction: true,
    distDir,
    enableHsts: true,
  });

  t.after(async () => {
    await server.close();
    fs.rmSync(distDir, { recursive: true, force: true });
  });

  const responses = await Promise.all([
    fetch(`${server.baseUrl}/api/health`),
    fetch(`${server.baseUrl}/`),
    fetch(`${server.baseUrl}/settings`),
    fetch(`${server.baseUrl}/assets/bundle.js`),
    fetch(`${server.baseUrl}/api/nonexistent`),
  ]);

  for (const res of responses) {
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
    assert.equal(res.headers.get('content-security-policy'), null);
  }

  assert.equal(responses[0].status, 200);
  assert.equal(responses[1].status, 200);
  assert.equal(responses[2].status, 200);
  assert.equal(responses[3].status, 200);
  assert.equal(responses[4].status, 404);
  assert.deepEqual(await responses[4].json(), { error: 'API route not found' });
});

test('development HTTP server omits HSTS and X-Frame-Options while keeping Helmet headers and Vite delivery', async (t) => {
  const server = await startTestApp({
    isProduction: false,
  });

  t.after(async () => {
    await server.close();
  });

  const healthRes = await fetch(`${server.baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('x-powered-by'), null);
  assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(healthRes.headers.get('strict-transport-security'), null);
  assert.equal(healthRes.headers.get('x-frame-options'), null);
  assert.equal(
    healthRes.headers.get('cross-origin-opener-policy'),
    'same-origin-allow-popups'
  );

  const rootRes = await fetch(`${server.baseUrl}/`);
  assert.equal(rootRes.status, 200);
  assert.equal(rootRes.headers.get('strict-transport-security'), null);
  assert.match(await rootRes.text(), /<div id="root"><\/div>/);

  const unauthTicketsRes = await fetch(`${server.baseUrl}/api/tickets`);
  assert.equal(unauthTicketsRes.status, 401);
});

test('rate limiting enforces HTTP 429 per group independently, preserves auth 401, and ignores spoofed X-Forwarded-For', async (t) => {
  const distDir = createTempDistDir();
  const server = await startTestApp({
    isProduction: true,
    distDir,
    enableHsts: false,
    rateLimits: {
      authVerify: { limit: 2, windowMs: 60_000 },
      meSync: { limit: 3, windowMs: 60_000 },
      tickets: { limit: 4, windowMs: 60_000 },
    },
  });

  t.after(async () => {
    await server.close();
    fs.rmSync(distDir, { recursive: true, force: true });
  });

  // 1. Below limit on POST /api/auth/verify -> requireAuth still returns 401
  const auth1 = await fetch(`${server.baseUrl}/api/auth/verify`, {
    method: 'POST',
  });
  const auth2 = await fetch(`${server.baseUrl}/api/auth/verify`, {
    method: 'POST',
  });
  assert.equal(auth1.status, 401);
  assert.equal(auth2.status, 401);

  // 2. Exceeding authVerify limit returns HTTP 429 with generic JSON
  const auth3 = await fetch(`${server.baseUrl}/api/auth/verify`, {
    method: 'POST',
  });
  assert.equal(auth3.status, 429);
  assert.equal(auth3.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await auth3.json(), {
    error: GENERIC_RATE_LIMIT_MESSAGE,
    code: 'RATE_LIMIT_EXCEEDED',
  });

  // 3. Spoofing X-Forwarded-For or Forwarded cannot bypass rate limit or emit ValidationError
  const consoleErrors: string[] = [];
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    consoleErrors.push(args.map((a) => String(a)).join(' '));
  };
  try {
    const authSpoofed = await fetch(`${server.baseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: {
        'X-Forwarded-For': '203.0.113.99',
        Forwarded: 'for=203.0.113.42;proto=https;host=example.test',
      },
    });
    assert.equal(authSpoofed.status, 429);
    assert.equal(
      consoleErrors.some((msg) => msg.includes('ValidationError') || msg.includes('ERR_ERL_')),
      false
    );
  } finally {
    console.error = originalConsoleError;
  }

  // 4. Other groups (/api/me, /api/tickets) remain completely independent
  for (let i = 0; i < 3; i += 1) {
    const meRes = await fetch(`${server.baseUrl}/api/me`);
    assert.equal(meRes.status, 401);
  }
  const me4 = await fetch(`${server.baseUrl}/api/me`);
  assert.equal(me4.status, 429);
  assert.deepEqual(await me4.json(), {
    error: GENERIC_RATE_LIMIT_MESSAGE,
    code: 'RATE_LIMIT_EXCEEDED',
  });

  for (let i = 0; i < 4; i += 1) {
    const ticketsRes = await fetch(`${server.baseUrl}/api/tickets`);
    assert.equal(ticketsRes.status, 401);
  }
  const tickets5 = await fetch(`${server.baseUrl}/api/tickets`);
  assert.equal(tickets5.status, 429);
  assert.deepEqual(await tickets5.json(), {
    error: GENERIC_RATE_LIMIT_MESSAGE,
    code: 'RATE_LIMIT_EXCEEDED',
  });

  // 5. Health, frontend SPA routes, static assets, and API 404 keep working
  const healthRes = await fetch(`${server.baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);

  const spaRes = await fetch(`${server.baseUrl}/tickets`);
  assert.equal(spaRes.status, 200);

  const api404Res = await fetch(`${server.baseUrl}/api/unknown-endpoint`);
  assert.equal(api404Res.status, 404);
  assert.deepEqual(await api404Res.json(), { error: 'API route not found' });
});
