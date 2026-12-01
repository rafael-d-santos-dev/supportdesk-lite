import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AuthenticatedRequestError,
  authenticatedFetch,
  type AuthenticatedSessionUser,
} from '../authenticatedFetch.ts';
import { TicketApiError, createTicketService } from '../../services/ticketService.ts';
import { TicketPriority, TicketStatus } from '../../types/ticket.ts';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('1. Authenticated user sends Authorization: Bearer token and preserves caller headers', async () => {
  const capturedCalls: Array<{
    url: string;
    method: string;
    auth: string | null;
    contentType: string | null;
    accept: string | null;
  }> = [];

  const user: AuthenticatedSessionUser = {
    uid: 'uid-user-1',
    async getIdToken(forceRefresh) {
      assert.equal(forceRefresh, false);
      return 'initial-token-123';
    },
  };

  const response = await authenticatedFetch(
    '/api/tickets?status=Open',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ title: 'Test' }),
    },
    {
      getCurrentUser: () => user,
      fetchImpl: async (input, init) => {
        const headers = new Headers(init?.headers);
        capturedCalls.push({
          url: input,
          method: init?.method ?? 'GET',
          auth: headers.get('Authorization'),
          contentType: headers.get('Content-Type'),
          accept: headers.get('Accept'),
        });
        return jsonResponse(201, { ok: true });
      },
    }
  );

  assert.equal(response.status, 201);
  assert.equal(capturedCalls.length, 1);
  assert.deepEqual(capturedCalls[0], {
    url: '/api/tickets?status=Open',
    method: 'POST',
    auth: 'Bearer initial-token-123',
    contentType: 'application/json',
    accept: 'application/json',
  });
});

test('2. Request without authenticated user is blocked before calling fetch', async () => {
  let fetchCalled = false;

  await assert.rejects(
    () =>
      authenticatedFetch('/api/tickets', undefined, {
        getCurrentUser: () => null,
        fetchImpl: async () => {
          fetchCalled = true;
          return jsonResponse(200, {});
        },
      }),
    (err: unknown) => {
      assert.ok(err instanceof AuthenticatedRequestError);
      assert.equal(err.code, 'AUTH_REQUIRED');
      assert.equal(err.status, 401);
      return true;
    }
  );

  assert.equal(fetchCalled, false);
});

test('3-4. First HTTP 401 triggers getIdToken(true) and retries once with refreshed token', async () => {
  const getIdTokenArgs: boolean[] = [];
  const authHeaders: Array<string | null> = [];

  const user: AuthenticatedSessionUser = {
    uid: 'uid-user-2',
    async getIdToken(forceRefresh = false) {
      getIdTokenArgs.push(forceRefresh);
      return forceRefresh ? 'refreshed-token-999' : 'stale-token-111';
    },
  };

  let attempt = 0;
  const response = await authenticatedFetch(
    '/api/tickets',
    { method: 'GET' },
    {
      getCurrentUser: () => user,
      fetchImpl: async (_input, init) => {
        attempt += 1;
        authHeaders.push(new Headers(init?.headers).get('Authorization'));
        if (attempt === 1) {
          return jsonResponse(401, { error: 'Unauthorized: Expired token.' });
        }
        return jsonResponse(200, { tickets: [] });
      },
    }
  );

  assert.equal(response.status, 200);
  assert.deepEqual(getIdTokenArgs, [false, true]);
  assert.deepEqual(authHeaders, [
    'Bearer stale-token-111',
    'Bearer refreshed-token-999',
  ]);
});

test('5. Second HTTP 401 terminates without retry loop and notifies auth layer', async () => {
  const getIdTokenArgs: boolean[] = [];
  const failureNotifications: Array<{ reason: string; status: number | null }> =
    [];
  let fetchCount = 0;

  const user: AuthenticatedSessionUser = {
    uid: 'uid-user-3',
    async getIdToken(forceRefresh = false) {
      getIdTokenArgs.push(forceRefresh);
      return forceRefresh ? 'refreshed-but-rejected' : 'expired-token';
    },
  };

  await assert.rejects(
    () =>
      authenticatedFetch('/api/tickets', undefined, {
        getCurrentUser: () => user,
        onAuthFailure: (info) => failureNotifications.push(info),
        fetchImpl: async () => {
          fetchCount += 1;
          return jsonResponse(401, { error: 'Unauthorized.' });
        },
      }),
    (err: unknown) => {
      assert.ok(err instanceof AuthenticatedRequestError);
      assert.equal(err.code, 'SESSION_EXPIRED');
      assert.equal(err.status, 401);
      return true;
    }
  );

  assert.equal(fetchCount, 2);
  assert.deepEqual(getIdTokenArgs, [false, true]);
  assert.deepEqual(failureNotifications, [
    { reason: 'UNAUTHORIZED_AFTER_REFRESH', status: 401 },
  ]);
});

test('6. HTTP 403 does not trigger token refresh or retry', async () => {
  const getIdTokenArgs: boolean[] = [];
  let fetchCount = 0;
  let failureNotified = false;

  const user: AuthenticatedSessionUser = {
    uid: 'uid-user-4',
    async getIdToken(forceRefresh = false) {
      getIdTokenArgs.push(forceRefresh);
      return 'valid-token';
    },
  };

  const response = await authenticatedFetch('/api/tickets/TCK-1001', {
    method: 'DELETE',
  }, {
    getCurrentUser: () => user,
    onAuthFailure: () => {
      failureNotified = true;
    },
    fetchImpl: async () => {
      fetchCount += 1;
      return jsonResponse(403, { error: 'Forbidden.', code: 'FORBIDDEN' });
    },
  });

  assert.equal(response.status, 403);
  assert.equal(fetchCount, 1);
  assert.deepEqual(getIdTokenArgs, [false]);
  assert.equal(failureNotified, false);
});

test('7. HTTP 500 and HTTP 409 do not trigger token refresh or retry', async () => {
  for (const status of [500, 409] as const) {
    const getIdTokenArgs: boolean[] = [];
    let fetchCount = 0;
    let failureNotified = false;

    const user: AuthenticatedSessionUser = {
      uid: 'uid-user-5',
      async getIdToken(forceRefresh = false) {
        getIdTokenArgs.push(forceRefresh);
        return 'valid-token';
      },
    };

    const response = await authenticatedFetch('/api/tickets', undefined, {
      getCurrentUser: () => user,
      onAuthFailure: () => {
        failureNotified = true;
      },
      fetchImpl: async () => {
        fetchCount += 1;
        return jsonResponse(status, { error: `Status ${status}` });
      },
    });

    assert.equal(response.status, status);
    assert.equal(fetchCount, 1);
    assert.deepEqual(getIdTokenArgs, [false]);
    assert.equal(failureNotified, false);
  }
});

test('8. Account switch during request prevents retrying with stale identity or invalidating new account', async () => {
  let activeUser: AuthenticatedSessionUser | null = {
    uid: 'uid-account-A',
    async getIdToken(forceRefresh = false) {
      if (forceRefresh) {
        // Account switches right during forced token refresh
        activeUser = {
          uid: 'uid-account-B',
          async getIdToken() {
            return 'token-B';
          },
        };
      }
      return 'token-A';
    },
  };

  let fetchCount = 0;
  let failureNotified = false;

  await assert.rejects(
    () =>
      authenticatedFetch('/api/tickets', undefined, {
        getCurrentUser: () => activeUser,
        onAuthFailure: () => {
          failureNotified = true;
        },
        fetchImpl: async () => {
          fetchCount += 1;
          return jsonResponse(401, { error: 'Unauthorized.' });
        },
      }),
    (err: unknown) => {
      assert.ok(err instanceof AuthenticatedRequestError);
      assert.equal(err.code, 'AUTH_IDENTITY_CHANGED');
      return true;
    }
  );

  // Only the first request ran; retry with account A's token was blocked after switch to account B
  assert.equal(fetchCount, 1);
  assert.equal(failureNotified, false);

  // Also test switch before first 401 refresh starts
  let currentUid = 'uid-A';
  let refreshCalled = false;
  await assert.rejects(
    () =>
      authenticatedFetch('/api/tickets', undefined, {
        getCurrentUser: () => ({
          uid: currentUid,
          async getIdToken(forceRefresh = false) {
            if (forceRefresh) refreshCalled = true;
            return 'token-A';
          },
        }),
        fetchImpl: async () => {
          currentUid = 'uid-B';
          return jsonResponse(401, { error: 'Unauthorized.' });
        },
      }),
    (err: unknown) => {
      assert.ok(err instanceof AuthenticatedRequestError);
      assert.equal(err.code, 'AUTH_IDENTITY_CHANGED');
      return true;
    }
  );
  assert.equal(refreshCalled, false);
});

test('9-10. All ticketService operations use authenticatedFetch and preserve methods, headers, payloads, and errors', async () => {
  const recordedRequests: Array<{
    url: string;
    method: string;
    auth: string | null;
    contentType: string | null;
    accept: string | null;
    body: unknown;
  }> = [];

  const sessionUser: AuthenticatedSessionUser = {
    uid: 'uid-admin-1',
    async getIdToken() {
      return 'ticket-service-jwt';
    },
  };

  const sampleTicket = {
    id: 'TCK-1007',
    title: 'VPN failure',
    requester: 'Jordan Lee',
    description: 'Cannot connect to corporate VPN.',
    priority: TicketPriority.High,
    status: TicketStatus.Open,
    createdAt: '2026-11-30',
    updatedAt: '2026-11-30T10:00:00.000Z',
  };

  const service = createTicketService((input, init) =>
    authenticatedFetch(input, init, {
      getCurrentUser: () => sessionUser,
      fetchImpl: async (url, reqInit) => {
        const headers = new Headers(reqInit?.headers);
        const parsedBody =
          typeof reqInit?.body === 'string' ? JSON.parse(reqInit.body) : null;
        recordedRequests.push({
          url,
          method: reqInit?.method ?? 'GET',
          auth: headers.get('Authorization'),
          contentType: headers.get('Content-Type'),
          accept: headers.get('Accept'),
          body: parsedBody,
        });

        if (url === '/api/tickets' && reqInit?.method === 'GET') {
          return jsonResponse(200, { tickets: [sampleTicket] });
        }
        if (url === '/api/tickets/TCK-1007' && reqInit?.method === 'GET') {
          return jsonResponse(200, { ticket: sampleTicket });
        }
        if (url === '/api/tickets' && reqInit?.method === 'POST') {
          return jsonResponse(201, { ticket: sampleTicket });
        }
        if (url === '/api/tickets/TCK-1007' && reqInit?.method === 'PATCH') {
          return jsonResponse(200, {
            ticket: { ...sampleTicket, status: TicketStatus.InProgress },
          });
        }
        if (url === '/api/tickets/TCK-1007' && reqInit?.method === 'DELETE') {
          return jsonResponse(200, { deleted: true, id: 'TCK-1007' });
        }
        return jsonResponse(404, { error: 'Not found' });
      },
    })
  );

  const list = await service.listTickets();
  assert.equal(list.length, 1);

  const single = await service.getTicketById('TCK-1007');
  assert.equal(single.id, 'TCK-1007');

  const created = await service.createTicket({
    title: 'VPN failure',
    requester: 'Jordan Lee',
    description: 'Cannot connect to corporate VPN.',
    priority: TicketPriority.High,
    status: TicketStatus.Open,
  });
  assert.equal(created.id, 'TCK-1007');

  const updated = await service.updateTicket('TCK-1007', {
    status: TicketStatus.InProgress,
  });
  assert.equal(updated.status, TicketStatus.InProgress);

  const deleted = await service.deleteTicket('TCK-1007');
  assert.deepEqual(deleted, { deleted: true, id: 'TCK-1007' });

  assert.deepEqual(recordedRequests, [
    {
      url: '/api/tickets',
      method: 'GET',
      auth: 'Bearer ticket-service-jwt',
      contentType: null,
      accept: 'application/json',
      body: null,
    },
    {
      url: '/api/tickets/TCK-1007',
      method: 'GET',
      auth: 'Bearer ticket-service-jwt',
      contentType: null,
      accept: 'application/json',
      body: null,
    },
    {
      url: '/api/tickets',
      method: 'POST',
      auth: 'Bearer ticket-service-jwt',
      contentType: 'application/json',
      accept: 'application/json',
      body: {
        title: 'VPN failure',
        requester: 'Jordan Lee',
        description: 'Cannot connect to corporate VPN.',
        priority: TicketPriority.High,
        status: TicketStatus.Open,
      },
    },
    {
      url: '/api/tickets/TCK-1007',
      method: 'PATCH',
      auth: 'Bearer ticket-service-jwt',
      contentType: 'application/json',
      accept: 'application/json',
      body: { status: TicketStatus.InProgress },
    },
    {
      url: '/api/tickets/TCK-1007',
      method: 'DELETE',
      auth: 'Bearer ticket-service-jwt',
      contentType: null,
      accept: 'application/json',
      body: null,
    },
  ]);

  // Verify HTTP 403 and unauthenticated TicketApiError contract preservation
  const forbiddenService = createTicketService((input, init) =>
    authenticatedFetch(input, init, {
      getCurrentUser: () => sessionUser,
      fetchImpl: async () =>
        jsonResponse(403, { error: 'Forbidden action.', code: 'FORBIDDEN' }),
    })
  );

  await assert.rejects(
    () => forbiddenService.deleteTicket('TCK-1007'),
    (err: unknown) => {
      assert.ok(err instanceof TicketApiError);
      assert.equal(err.status, 403);
      assert.equal(err.code, 'FORBIDDEN');
      assert.equal(err.message, 'Forbidden action.');
      return true;
    }
  );
});

test('11. User A request switching to B during first fetch returning 200 throws AUTH_IDENTITY_CHANGED without delivering response', async () => {
  let activeUser: AuthenticatedSessionUser = {
    uid: 'uid-A',
    async getIdToken() {
      return 'token-A';
    },
  };
  let failureNotified = false;

  await assert.rejects(
    () =>
      authenticatedFetch('/api/tickets', undefined, {
        getCurrentUser: () => activeUser,
        onAuthFailure: () => {
          failureNotified = true;
        },
        fetchImpl: async () => {
          activeUser = {
            uid: 'uid-B',
            async getIdToken() {
              return 'token-B';
            },
          };
          return jsonResponse(200, { tickets: [{ id: 'TCK-SECRET-A' }] });
        },
      }),
    (err: unknown) => {
      assert.ok(err instanceof AuthenticatedRequestError);
      assert.equal(err.code, 'AUTH_IDENTITY_CHANGED');
      return true;
    }
  );

  assert.equal(failureNotified, false);
});

test('12. User A request switching to B during first fetch returning 403 throws AUTH_IDENTITY_CHANGED without delivering response', async () => {
  let activeUser: AuthenticatedSessionUser = {
    uid: 'uid-A',
    async getIdToken() {
      return 'token-A';
    },
  };
  let failureNotified = false;

  await assert.rejects(
    () =>
      authenticatedFetch('/api/tickets/TCK-1001', undefined, {
        getCurrentUser: () => activeUser,
        onAuthFailure: () => {
          failureNotified = true;
        },
        fetchImpl: async () => {
          activeUser = {
            uid: 'uid-B',
            async getIdToken() {
              return 'token-B';
            },
          };
          return jsonResponse(403, { error: 'Forbidden for A', code: 'FORBIDDEN' });
        },
      }),
    (err: unknown) => {
      assert.ok(err instanceof AuthenticatedRequestError);
      assert.equal(err.code, 'AUTH_IDENTITY_CHANGED');
      return true;
    }
  );

  assert.equal(failureNotified, false);
});

test('13. Identity remaining A on first fetch returning 200 delivers response normally', async () => {
  const userA: AuthenticatedSessionUser = {
    uid: 'uid-A',
    async getIdToken() {
      return 'token-A';
    },
  };

  const response = await authenticatedFetch('/api/tickets', undefined, {
    getCurrentUser: () => userA,
    fetchImpl: async () => jsonResponse(200, { tickets: [{ id: 'TCK-A-1' }] }),
  });

  assert.equal(response.status, 200);
  const body = (await response.json()) as { tickets: Array<{ id: string }> };
  assert.equal(body.tickets[0].id, 'TCK-A-1');
});

test('14-15. Account switch A -> B during first request never calls getIdToken(true) for B and never invalidates session B', async () => {
  let bRefreshCalled = false;
  let aRefreshCalled = false;
  let failureHandlerCalled = false;

  const userA: AuthenticatedSessionUser = {
    uid: 'uid-A',
    async getIdToken(forceRefresh = false) {
      if (forceRefresh) aRefreshCalled = true;
      return 'token-A';
    },
  };
  const userB: AuthenticatedSessionUser = {
    uid: 'uid-B',
    async getIdToken(forceRefresh = false) {
      if (forceRefresh) bRefreshCalled = true;
      return 'token-B';
    },
  };

  let currentUser: AuthenticatedSessionUser = userA;

  await assert.rejects(
    () =>
      authenticatedFetch('/api/tickets', undefined, {
        getCurrentUser: () => currentUser,
        onAuthFailure: () => {
          failureHandlerCalled = true;
        },
        fetchImpl: async () => {
          currentUser = userB;
          return jsonResponse(401, { error: 'Unauthorized.' });
        },
      }),
    (err: unknown) => {
      assert.ok(err instanceof AuthenticatedRequestError);
      assert.equal(err.code, 'AUTH_IDENTITY_CHANGED');
      return true;
    }
  );

  assert.equal(aRefreshCalled, false);
  assert.equal(bRefreshCalled, false);
  assert.equal(failureHandlerCalled, false);

  // Confirm session B remains completely valid for subsequent requests
  const resB = await authenticatedFetch('/api/tickets', undefined, {
    getCurrentUser: () => currentUser,
    fetchImpl: async (_url, init) => {
      assert.equal(
        new Headers(init?.headers).get('Authorization'),
        'Bearer token-B'
      );
      return jsonResponse(200, { tickets: [] });
    },
  });
  assert.equal(resB.status, 200);
});

