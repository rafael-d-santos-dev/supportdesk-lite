import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  isAuthBlockingStatus,
  parseMeSuccessPayload,
  syncProfileWithMeEndpoint,
  type SyncableFirebaseUser,
} from '../authSync.ts';
import { formatFirebaseAuthError } from '../firebase.ts';

function makeJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeUser(
  uid: string,
  token = 'fake-jwt-token-value'
): SyncableFirebaseUser {
  return {
    uid,
    async getIdToken() {
      return token;
    },
  };
}

test('1. Valid GET /api/me response authenticates active user with Bearer token', async () => {
  let capturedUrl = '';
  let capturedAuthHeader = '';

  const outcome = await syncProfileWithMeEndpoint({
    firebaseUser: makeUser('uid-123', 'id-token-abc'),
    fetchImpl: async (input, init) => {
      capturedUrl = input;
      const headers = init?.headers as Record<string, string> | undefined;
      capturedAuthHeader = headers?.Authorization ?? '';
      return makeJsonResponse(200, {
        user: {
          id: 7,
          firebaseUid: 'uid-123',
          email: 'agent@example.test',
          displayName: 'Agent Example',
          role: 'agent',
          isActive: true,
          lastLoginAt: '2026-11-30T10:00:00.000Z',
          createdAt: '2026-11-29T10:00:00.000Z',
          updatedAt: '2026-11-30T10:00:00.000Z',
        },
      });
    },
  });

  assert.equal(capturedUrl, '/api/me');
  assert.equal(capturedAuthHeader, 'Bearer id-token-abc');
  assert.ok(outcome);
  assert.equal(outcome.status, 'authenticated');
  assert.equal(outcome.user?.role, 'agent');
  assert.equal(outcome.user?.isActive, true);
  assert.equal(isAuthBlockingStatus(outcome.status), false);
});

test('2. HTTP 401 moves state to unauthenticated and never releases workspace', async () => {
  const outcome = await syncProfileWithMeEndpoint({
    firebaseUser: makeUser('uid-123'),
    fetchImpl: async () =>
      makeJsonResponse(401, {
        error: 'Unauthorized: Invalid or expired token.',
      }),
  });

  assert.ok(outcome);
  assert.equal(outcome.status, 'unauthenticated');
  assert.equal(outcome.user, null);
  assert.equal(outcome.error?.httpStatus, 401);
  assert.equal(isAuthBlockingStatus(outcome.status), true);
});

test('3. HTTP 403 preserves backend code (ACCOUNT_DISABLED / EMAIL_NOT_VERIFIED) and blocks workspace', async () => {
  for (const code of ['ACCOUNT_DISABLED', 'EMAIL_NOT_VERIFIED'] as const) {
    const outcome = await syncProfileWithMeEndpoint({
      firebaseUser: makeUser('uid-123'),
      fetchImpl: async () =>
        makeJsonResponse(403, { error: 'Blocked.', code }),
    });

    assert.ok(outcome);
    assert.equal(outcome.status, 'blocked');
    assert.equal(outcome.user, null);
    assert.equal(outcome.error?.httpStatus, 403);
    assert.equal(outcome.error?.code, code);
    assert.equal(outcome.error?.canRetrySync, false);
  }
});

test('4. HTTP 409 EMAIL_CONFLICT blocks workspace and preserves code', async () => {
  const outcome = await syncProfileWithMeEndpoint({
    firebaseUser: makeUser('uid-123'),
    fetchImpl: async () =>
      makeJsonResponse(409, {
        error: 'Conflict.',
        code: 'EMAIL_CONFLICT',
      }),
  });

  assert.ok(outcome);
  assert.equal(outcome.status, 'blocked');
  assert.equal(outcome.error?.httpStatus, 409);
  assert.equal(outcome.error?.code, 'EMAIL_CONFLICT');
  assert.equal(outcome.error?.canRetrySync, false);
});

test('5. HTTP 500 or network failure blocks workspace and allows manual retry', async () => {
  const serverErr = await syncProfileWithMeEndpoint({
    firebaseUser: makeUser('uid-123'),
    fetchImpl: async () =>
      makeJsonResponse(500, { error: 'Failed to load user profile.' }),
  });

  assert.ok(serverErr);
  assert.equal(serverErr.status, 'blocked');
  assert.equal(serverErr.error?.httpStatus, 500);
  assert.equal(serverErr.error?.canRetrySync, true);

  const networkErr = await syncProfileWithMeEndpoint({
    firebaseUser: makeUser('uid-123'),
    fetchImpl: async () => {
      throw new Error('Network down');
    },
  });

  assert.ok(networkErr);
  assert.equal(networkErr.status, 'blocked');
  assert.equal(networkErr.error?.code, 'NETWORK_ERROR');
  assert.equal(networkErr.error?.canRetrySync, true);
});

test('6. Rejects profile with mismatched UID, inactive flag, or invalid role', () => {
  const uidMismatch = parseMeSuccessPayload(
    {
      user: {
        id: 1,
        firebaseUid: 'uid-other',
        email: 'a@example.test',
        displayName: 'A',
        role: 'admin',
        isActive: true,
      },
    },
    'uid-expected'
  );
  assert.equal(uidMismatch.ok, false);
  if (!uidMismatch.ok) {
    assert.equal(uidMismatch.error.code, 'UID_MISMATCH');
  }

  const inactive = parseMeSuccessPayload(
    {
      user: {
        id: 1,
        firebaseUid: 'uid-expected',
        email: 'a@example.test',
        displayName: 'A',
        role: 'requester',
        isActive: false,
      },
    },
    'uid-expected'
  );
  assert.equal(inactive.ok, false);
  if (!inactive.ok) {
    assert.equal(inactive.error.code, 'ACCOUNT_DISABLED');
  }

  const invalidRole = parseMeSuccessPayload(
    {
      user: {
        id: 1,
        firebaseUid: 'uid-expected',
        email: 'a@example.test',
        displayName: 'A',
        role: 'superadmin',
        isActive: true,
      },
    },
    'uid-expected'
  );
  assert.equal(invalidRole.ok, false);
  if (!invalidRole.ok) {
    assert.equal(invalidRole.error.code, 'INVALID_PROFILE_SHAPE');
  }
});

test('7. Stale async response from previous Firebase session is discarded', async () => {
  let activeUid = 'uid-old';
  let activeSeq = 1;
  const requestSeq = 1;

  const outcome = await syncProfileWithMeEndpoint({
    firebaseUser: makeUser('uid-old'),
    isCurrentRequest: () => activeSeq === requestSeq && activeUid === 'uid-old',
    fetchImpl: async () => {
      // Simulate user switching account or signing out while /api/me is in flight
      activeSeq = 2;
      activeUid = 'uid-new';
      return makeJsonResponse(200, {
        user: {
          id: 9,
          firebaseUid: 'uid-old',
          email: 'old@example.test',
          displayName: 'Old User',
          role: 'admin',
          isActive: true,
          lastLoginAt: null,
          createdAt: '2026-11-30T00:00:00.000Z',
          updatedAt: '2026-11-30T00:00:00.000Z',
        },
      });
    },
  });

  assert.equal(outcome, null);
});

test('8. All non-authenticated statuses block workspace rendering', () => {
  const blockingStatuses = [
    'initializing',
    'unauthenticated',
    'syncing_profile',
    'blocked',
    'config_error',
  ] as const;

  for (const status of blockingStatuses) {
    assert.equal(isAuthBlockingStatus(status), true);
  }
  assert.equal(isAuthBlockingStatus('authenticated'), false);
});

test('9. formatFirebaseAuthError returns clear English messages without Portuguese text', () => {
  const cases: Array<[string, RegExp]> = [
    ['auth/popup-blocked', /blocked by your browser/i],
    ['auth/popup-closed-by-user', /pop-up window was closed/i],
    ['auth/cancelled-popup-request', /previous sign-in request was canceled/i],
    ['auth/unauthorized-domain', /domain is not authorized/i],
    ['auth/invalid-api-key', /Missing or invalid public Web API key/i],
    ['auth/operation-not-allowed', /Google Sign-In is not enabled/i],
    ['auth/configuration-not-found', /configuration was not found/i],
    ['auth/app-deleted', /application instance was removed/i],
    ['auth/network-request-failed', /connect to the authentication service/i],
    ['auth/unknown-test-code', /Authentication failed \(auth\/unknown-test-code\)/],
  ];

  const portuguesePattern = /[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]/;

  for (const [code, expectedPattern] of cases) {
    const message = formatFirebaseAuthError({ code });
    assert.match(message, expectedPattern);
    assert.doesNotMatch(message, portuguesePattern);
  }

  const fallback = formatFirebaseAuthError(new Error('raw internal error'));
  assert.equal(fallback, 'Unable to complete authentication. Please try again.');
  assert.doesNotMatch(fallback, portuguesePattern);
});

test('10. Auth sync error messages are standardized in English across all failure paths', async () => {
  const portuguesePattern = /[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]/;

  const emptyTokenOutcome = await syncProfileWithMeEndpoint({
    firebaseUser: makeUser('uid-123', '   '),
    fetchImpl: async () => {
      throw new Error('should not fetch');
    },
  });
  assert.equal(emptyTokenOutcome?.error?.code, 'EMPTY_ID_TOKEN');
  assert.match(emptyTokenOutcome?.error?.message ?? '', /Invalid session/i);
  assert.doesNotMatch(emptyTokenOutcome?.error?.message ?? '', portuguesePattern);

  const tokenFailOutcome = await syncProfileWithMeEndpoint({
    firebaseUser: {
      uid: 'uid-123',
      async getIdToken() {
        throw new Error('token error');
      },
    },
    fetchImpl: async () => {
      throw new Error('should not fetch');
    },
  });
  assert.equal(tokenFailOutcome?.error?.code, 'TOKEN_RETRIEVAL_FAILED');
  assert.match(tokenFailOutcome?.error?.message ?? '', /active session token/i);
  assert.doesNotMatch(tokenFailOutcome?.error?.message ?? '', portuguesePattern);

  for (const [status, code] of [
    [401, 'UNAUTHORIZED'],
    [403, 'ACCOUNT_DISABLED'],
    [403, 'EMAIL_NOT_VERIFIED'],
    [403, 'EMAIL_REQUIRED'],
    [403, 'INVALID_UID'],
    [409, 'EMAIL_CONFLICT'],
    [500, 'SYNC_SERVER_ERROR'],
  ] as const) {
    const outcome = await syncProfileWithMeEndpoint({
      firebaseUser: makeUser('uid-123'),
      fetchImpl: async () => makeJsonResponse(status, { code }),
    });
    const msg = outcome?.error?.message ?? '';
    assert.ok(msg.length > 0);
    assert.doesNotMatch(msg, portuguesePattern);
  }
});

test('11. Authentication UI and helper files contain standardized English copy and no Portuguese text', () => {
  const authFiles = [
    'src/components/LoginScreen.tsx',
    'src/lib/firebase.ts',
    'src/lib/authSync.ts',
    'src/contexts/AuthContext.tsx',
    'src/lib/authenticatedFetch.ts',
  ];

  const portuguesePattern = /[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]/;

  for (const relativePath of authFiles) {
    const content = fs.readFileSync(
      path.resolve(process.cwd(), relativePath),
      'utf8'
    );
    assert.doesNotMatch(
      content,
      portuguesePattern,
      `Found Portuguese diacritics in ${relativePath}`
    );
  }

  const loginContent = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/LoginScreen.tsx'),
    'utf8'
  );
  assert.match(loginContent, /Sign in with Google/);
  assert.match(loginContent, /Explore Live Demo/);
  assert.match(loginContent, /Verifying your session\.\.\./);
  assert.match(loginContent, /Setting up your account\.\.\./);
  assert.match(loginContent, /Authentication unavailable/);
  assert.match(loginContent, /Access blocked/);
  assert.match(loginContent, /Unable to sign in/);
  assert.match(loginContent, /Try again/);
  assert.match(loginContent, /Sign out and use another account/);
});
