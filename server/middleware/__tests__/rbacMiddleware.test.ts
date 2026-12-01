import assert from 'node:assert/strict';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import type { QueryResult, QueryResultRow } from 'pg';
import {
  createRequireActiveUserMiddleware,
  type ReadOnlyUserQueryable,
} from '../requireActiveUser.ts';
import { requireRole } from '../requireRole.ts';

interface MockResponseRecorder {
  res: Response;
  statusCode: number | null;
  body: unknown;
  headers: Record<string, string>;
}

function createMockResponse(): MockResponseRecorder {
  const recorder: MockResponseRecorder = {
    res: null as unknown as Response,
    statusCode: null,
    body: null,
    headers: {},
  };

  const mockRes = {
    setHeader(name: string, value: string) {
      recorder.headers[name.toLowerCase()] = value;
      return mockRes;
    },
    status(code: number) {
      recorder.statusCode = code;
      return mockRes;
    },
    json(payload: unknown) {
      recorder.body = payload;
      return mockRes;
    },
  };

  recorder.res = mockRes as unknown as Response;
  return recorder;
}

function createMockRequest(overrides?: Partial<Request>): Request {
  return {
    headers: {},
    query: {},
    params: {},
    body: {},
    ...overrides,
  } as Request;
}

test('1. Active and synchronized user passes and attaches req.currentUser via SELECT only', async () => {
  let capturedSql = '';
  let capturedValues: unknown[] | undefined;

  const fakePool: ReadOnlyUserQueryable = {
    async query<T extends QueryResultRow>(
      text: string,
      values?: unknown[]
    ): Promise<QueryResult<T>> {
      capturedSql = text;
      capturedValues = values;
      return {
        rows: [
          {
            id: 42,
            firebase_uid: 'uid-active-001',
            email: 'user1@example.test',
            display_name: 'Test User',
            role: 'requester',
            is_active: true,
          } as unknown as T,
        ],
        command: 'SELECT',
        rowCount: 1,
        oid: 0,
        fields: [],
      };
    },
  };

  const middleware = createRequireActiveUserMiddleware({
    getDbPool: () => fakePool,
  });

  const req = createMockRequest({
    user: {
      uid: 'uid-active-001',
      email: 'user1@example.test',
      emailVerified: true,
      displayName: 'Test User',
    },
    // Attempted client spoofing should be ignored completely
    body: { role: 'admin', firebase_uid: 'uid-spoofed' },
    query: { role: 'admin', uid: 'uid-spoofed' },
    headers: { 'x-user-role': 'admin' },
  });
  const rec = createMockResponse();

  let nextCalled = false;
  const next: NextFunction = () => {
    nextCalled = true;
  };

  await middleware(req, rec.res, next);

  assert.equal(nextCalled, true);
  assert.equal(rec.statusCode, null);
  assert.equal(rec.headers['cache-control'], 'no-store');
  assert.match(capturedSql.trim(), /^SELECT\b/i);
  assert.doesNotMatch(capturedSql, /\b(INSERT|UPDATE|DELETE)\b/i);
  assert.deepEqual(capturedValues, ['uid-active-001']);
  assert.deepEqual(req.currentUser, {
    id: 42,
    firebaseUid: 'uid-active-001',
    email: 'user1@example.test',
    displayName: 'Test User',
    role: 'requester',
    isActive: true,
  });
});

test('2. Unsynchronized user is blocked with 403 USER_NOT_SYNCED', async () => {
  const fakePool: ReadOnlyUserQueryable = {
    async query<T extends QueryResultRow>(): Promise<QueryResult<T>> {
      return {
        rows: [],
        command: 'SELECT',
        rowCount: 0,
        oid: 0,
        fields: [],
      };
    },
  };

  const middleware = createRequireActiveUserMiddleware({
    getDbPool: () => fakePool,
  });

  const req = createMockRequest({
    user: {
      uid: 'uid-unsynced-002',
      email: 'unsynced@example.test',
      emailVerified: true,
      displayName: null,
    },
  });
  const rec = createMockResponse();

  let nextCalled = false;
  await middleware(req, rec.res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(rec.statusCode, 403);
  assert.equal((rec.body as { code?: string }).code, 'USER_NOT_SYNCED');
  assert.equal(req.currentUser, undefined);
});

test('3. Inactive user is blocked with 403 ACCOUNT_DISABLED', async () => {
  const fakePool: ReadOnlyUserQueryable = {
    async query<T extends QueryResultRow>(): Promise<QueryResult<T>> {
      return {
        rows: [
          {
            id: 7,
            firebase_uid: 'uid-disabled-003',
            email: 'disabled@example.test',
            display_name: 'Disabled User',
            role: 'admin',
            is_active: false,
          } as unknown as T,
        ],
        command: 'SELECT',
        rowCount: 1,
        oid: 0,
        fields: [],
      };
    },
  };

  const middleware = createRequireActiveUserMiddleware({
    getDbPool: () => fakePool,
  });

  const req = createMockRequest({
    user: {
      uid: 'uid-disabled-003',
      email: 'disabled@example.test',
      emailVerified: true,
      displayName: 'Disabled User',
    },
  });
  const rec = createMockResponse();

  let nextCalled = false;
  await middleware(req, rec.res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(rec.statusCode, 403);
  assert.equal((rec.body as { code?: string }).code, 'ACCOUNT_DISABLED');
  assert.equal(req.currentUser, undefined);
});

test('4. Database error returns 500 without leaking internal error details', async () => {
  const originalConsoleError = console.error;
  console.error = () => {};

  try {
    const fakePool: ReadOnlyUserQueryable = {
      async query<T extends QueryResultRow>(): Promise<QueryResult<T>> {
        const dbErr = new Error(
          'FATAL: connection to secret-neon-host.internal failed with password xyz'
        ) as Error & { code?: string };
        dbErr.code = '08006';
        throw dbErr;
      },
    };

    const middleware = createRequireActiveUserMiddleware({
      getDbPool: () => fakePool,
    });

    const req = createMockRequest({
      user: {
        uid: 'uid-dberr-004',
        email: 'user4@example.test',
        emailVerified: true,
        displayName: null,
      },
    });
    const rec = createMockResponse();

    let nextCalled = false;
    await middleware(req, rec.res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(rec.statusCode, 500);
    const serialized = JSON.stringify(rec.body);
    assert.doesNotMatch(serialized, /secret-neon-host|password|08006|FATAL/i);
    assert.deepEqual(rec.body, { error: 'Failed to verify user account.' });
  } finally {
    console.error = originalConsoleError;
  }
});

test('5. Admin role is authorized when admin is allowed', () => {
  const middleware = requireRole('admin');
  const req = createMockRequest({
    currentUser: {
      id: 1,
      firebaseUid: 'uid-admin-1',
      email: 'admin@example.test',
      displayName: 'Admin',
      role: 'admin',
      isActive: true,
    },
  });
  const rec = createMockResponse();

  let nextCalled = false;
  middleware(req, rec.res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(rec.statusCode, null);
});

test('6. Agent role is authorized when agent is allowed', () => {
  const middleware = requireRole('admin', 'agent');
  const req = createMockRequest({
    currentUser: {
      id: 2,
      firebaseUid: 'uid-agent-1',
      email: 'agent@example.test',
      displayName: 'Agent',
      role: 'agent',
      isActive: true,
    },
  });
  const rec = createMockResponse();

  let nextCalled = false;
  middleware(req, rec.res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(rec.statusCode, null);
});

test('7. Requester role is authorized when requester is allowed', () => {
  const middleware = requireRole(['admin', 'agent', 'requester']);
  const req = createMockRequest({
    currentUser: {
      id: 3,
      firebaseUid: 'uid-req-1',
      email: 'requester@example.test',
      displayName: 'Requester',
      role: 'requester',
      isActive: true,
    },
  });
  const rec = createMockResponse();

  let nextCalled = false;
  middleware(req, rec.res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(rec.statusCode, null);
});

test('8. Disallowed role is rejected with 403 FORBIDDEN', () => {
  const middleware = requireRole('admin', 'agent');
  const req = createMockRequest({
    currentUser: {
      id: 3,
      firebaseUid: 'uid-req-2',
      email: 'requester2@example.test',
      displayName: 'Requester Two',
      role: 'requester',
      isActive: true,
    },
  });
  const rec = createMockResponse();

  let nextCalled = false;
  middleware(req, rec.res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(rec.statusCode, 403);
  assert.equal((rec.body as { code?: string }).code, 'FORBIDDEN');
});

test('9. Client-supplied or token-injected role spoofing is rejected', () => {
  const middleware = requireRole('admin');
  const req = createMockRequest({
    user: {
      uid: 'uid-req-3',
      email: 'requester3@example.test',
      emailVerified: true,
      displayName: 'Requester Three',
      // Simulate unexpected role claim attached onto Firebase object
      role: 'admin',
    } as Request['user'],
    body: { role: 'admin', currentUser: { role: 'admin' } },
    query: { role: 'admin' },
    headers: { 'x-role': 'admin', 'x-user-role': 'admin' },
    currentUser: {
      id: 4,
      firebaseUid: 'uid-req-3',
      email: 'requester3@example.test',
      displayName: 'Requester Three',
      role: 'requester',
      isActive: true,
    },
  });
  const rec = createMockResponse();

  let nextCalled = false;
  middleware(req, rec.res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(rec.statusCode, 403);
  assert.equal((rec.body as { code?: string }).code, 'FORBIDDEN');
  assert.equal(req.currentUser?.role, 'requester');
});
