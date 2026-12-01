import assert from 'node:assert/strict';
import { createServer as createHttpServer, type Server } from 'node:http';
import test from 'node:test';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { QueryResult, QueryResultRow } from 'pg';
import {
  createRequireActiveUserMiddleware,
  type ReadOnlyUserQueryable,
} from '../../middleware/requireActiveUser.ts';
import { requireAuth } from '../../middleware/requireAuth.ts';
import { createTicketsRouter, type TicketsQueryable } from '../tickets.ts';

interface StoredTicket {
  id: number;
  ticket_code: string;
  title: string;
  description: string;
  requester: string;
  priority: 'High' | 'Medium' | 'Low';
  status: 'Open' | 'In Progress' | 'Resolved';
  created_by_user_id: number | null;
  created_date: string;
  updated_at: Date;
}

interface StoredUser {
  id: number;
  firebase_uid: string;
  email: string;
  display_name: string | null;
  role: 'admin' | 'agent' | 'requester';
  is_active: boolean;
}

interface RecordedQuery {
  sql: string;
  values: unknown[];
}

function createInMemoryTicketFixture() {
  const users: StoredUser[] = [
    {
      id: 1,
      firebase_uid: 'uid-admin-1',
      email: 'admin@example.test',
      display_name: 'Admin User',
      role: 'admin',
      is_active: true,
    },
    {
      id: 2,
      firebase_uid: 'uid-agent-2',
      email: 'agent@example.test',
      display_name: 'Agent User',
      role: 'agent',
      is_active: true,
    },
    {
      id: 3,
      firebase_uid: 'uid-req-3',
      email: 'requester1@example.test',
      display_name: 'Requester One',
      role: 'requester',
      is_active: true,
    },
    {
      id: 4,
      firebase_uid: 'uid-req-4',
      email: 'requester2@example.test',
      display_name: 'Requester Two',
      role: 'requester',
      is_active: true,
    },
    {
      id: 5,
      firebase_uid: 'uid-disabled-5',
      email: 'disabled@example.test',
      display_name: 'Disabled User',
      role: 'requester',
      is_active: false,
    },
  ];

  let nextTicketId = 100;
  let nextTicketCodeNum = 1010;

  const tickets: StoredTicket[] = [
    {
      id: 1,
      ticket_code: 'TCK-1001',
      title: 'Legacy demo ticket',
      description: 'Legacy seed ticket without owner for admin/agent visibility.',
      requester: 'Demo Requester',
      priority: 'High',
      status: 'Open',
      created_by_user_id: null,
      created_date: '2026-11-20',
      updated_at: new Date('2026-11-20T12:00:00Z'),
    },
    {
      id: 2,
      ticket_code: 'TCK-1007',
      title: 'Requester One VPN issue',
      description: 'VPN tunnel disconnects after 5 minutes on workstation.',
      requester: 'Requester One',
      priority: 'Medium',
      status: 'Open',
      created_by_user_id: 3,
      created_date: '2026-11-26',
      updated_at: new Date('2026-11-26T12:00:00Z'),
    },
    {
      id: 3,
      ticket_code: 'TCK-1008',
      title: 'Requester Two printer issue',
      description: 'Cannot print double-sided documents on floor 2.',
      requester: 'Requester Two',
      priority: 'Low',
      status: 'In Progress',
      created_by_user_id: 4,
      created_date: '2026-11-27',
      updated_at: new Date('2026-11-27T12:00:00Z'),
    },
  ];

  const recordedQueries: RecordedQuery[] = [];

  const userPool: ReadOnlyUserQueryable = {
    async query<T extends QueryResultRow>(
      text: string,
      values: unknown[] = []
    ): Promise<QueryResult<T>> {
      recordedQueries.push({ sql: text, values });
      const uid = String(values[0] ?? '');
      const found = users.find((u) => u.firebase_uid === uid);
      return {
        rows: (found ? [found] : []) as unknown as T[],
        command: 'SELECT',
        rowCount: found ? 1 : 0,
        oid: 0,
        fields: [],
      };
    },
  };

  function filterTicketsBySql(sql: string, values: unknown[]): StoredTicket[] {
    let result = [...tickets];

    const ownerMatch = sql.match(/created_by_user_id = \$(\d+)/);
    if (ownerMatch) {
      const ownerId = Number(values[Number(ownerMatch[1]) - 1]);
      result = result.filter((t) => t.created_by_user_id === ownerId);
    }

    const codeMatch = sql.match(/ticket_code = \$(\d+)/);
    if (codeMatch) {
      const code = String(values[Number(codeMatch[1]) - 1]);
      result = result.filter((t) => t.ticket_code === code);
    }

    const idMatch = sql.match(/\bid = \$(\d+)/);
    if (idMatch) {
      const id = Number(values[Number(idMatch[1]) - 1]);
      result = result.filter((t) => t.id === id);
    }

    return result;
  }

  const ticketPool: TicketsQueryable = {
    async query<T extends QueryResultRow>(
      text: string,
      values: unknown[] = []
    ): Promise<QueryResult<T>> {
      recordedQueries.push({ sql: text, values });
      const normalized = text.trim();

      if (/^SELECT\b/i.test(normalized)) {
        const rows = filterTicketsBySql(normalized, values);
        return {
          rows: rows as unknown as T[],
          command: 'SELECT',
          rowCount: rows.length,
          oid: 0,
          fields: [],
        };
      }

      if (/^INSERT INTO tickets\b/i.test(normalized)) {
        const [title, requester, description, priority, status, ownerId] =
          values as [
            string,
            string,
            string,
            StoredTicket['priority'],
            StoredTicket['status'],
            number,
          ];
        nextTicketId += 1;
        nextTicketCodeNum += 1;
        const created: StoredTicket = {
          id: nextTicketId,
          ticket_code: `TCK-${nextTicketCodeNum}`,
          title,
          requester,
          description,
          priority,
          status,
          created_by_user_id: ownerId,
          created_date: '2026-11-30',
          updated_at: new Date('2026-11-30T12:00:00Z'),
        };
        tickets.push(created);
        return {
          rows: [created] as unknown as T[],
          command: 'INSERT',
          rowCount: 1,
          oid: 0,
          fields: [],
        };
      }

      if (/^UPDATE tickets\b/i.test(normalized)) {
        const matching = filterTicketsBySql(normalized, values);
        if (matching.length === 0) {
          return {
            rows: [],
            command: 'UPDATE',
            rowCount: 0,
            oid: 0,
            fields: [],
          };
        }

        const target = matching[0];
        const setSectionMatch = normalized.match(/SET([\s\S]*?)WHERE/i);
        const setSection = setSectionMatch?.[1] ?? '';

        const setAssignRegex = /(\w+)\s*=\s*\$(\d+)/g;
        let match: RegExpExecArray | null;
        while ((match = setAssignRegex.exec(setSection)) !== null) {
          const col = match[1];
          const val = values[Number(match[2]) - 1];
          if (col === 'title') target.title = String(val);
          else if (col === 'description') target.description = String(val);
          else if (col === 'priority')
            target.priority = val as StoredTicket['priority'];
          else if (col === 'requester') target.requester = String(val);
          else if (col === 'status')
            target.status = val as StoredTicket['status'];
        }
        target.updated_at = new Date();

        return {
          rows: [target] as unknown as T[],
          command: 'UPDATE',
          rowCount: 1,
          oid: 0,
          fields: [],
        };
      }

      if (/^DELETE FROM tickets\b/i.test(normalized)) {
        const matching = filterTicketsBySql(normalized, values);
        if (matching.length === 0) {
          return {
            rows: [],
            command: 'DELETE',
            rowCount: 0,
            oid: 0,
            fields: [],
          };
        }
        const idx = tickets.findIndex((t) => t.id === matching[0].id);
        const [removed] = tickets.splice(idx, 1);
        return {
          rows: [{ ticket_code: removed.ticket_code }] as unknown as T[],
          command: 'DELETE',
          rowCount: 1,
          oid: 0,
          fields: [],
        };
      }

      throw new Error(`Unexpected SQL in test fixture: ${normalized}`);
    },
  };

  return { users, tickets, userPool, ticketPool, recordedQueries };
}

async function withTicketTestServer(
  useRealAuth: boolean,
  run: (
    baseUrl: string,
    fixture: ReturnType<typeof createInMemoryTicketFixture>
  ) => Promise<void>
): Promise<void> {
  const fixture = createInMemoryTicketFixture();

  const fakeAuthMiddleware = (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    const rawUid = req.headers['x-test-uid'];
    if (typeof rawUid !== 'string' || !rawUid.trim()) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    req.user = {
      uid: rawUid.trim(),
      email: `${rawUid.trim()}@example.test`,
      emailVerified: true,
      displayName: 'Test Identity',
    };
    next();
  };

  const router = createTicketsRouter({
    getDbPool: () => fixture.ticketPool,
    authMiddleware: useRealAuth ? requireAuth : fakeAuthMiddleware,
    activeUserMiddleware: createRequireActiveUserMiddleware({
      getDbPool: () => fixture.userPool,
    }),
  });

  const app = express();
  app.use(express.json());
  app.use('/api/tickets', router);

  const server: Server = createHttpServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await run(baseUrl, fixture);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

test('1. Missing token returns 401 with real requireAuth on all ticket routes', async () => {
  await withTicketTestServer(true, async (baseUrl, fixture) => {
    const getAll = await fetch(`${baseUrl}/api/tickets`);
    const getOne = await fetch(`${baseUrl}/api/tickets/TCK-1001`);
    const postOne = await fetch(`${baseUrl}/api/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const patchOne = await fetch(`${baseUrl}/api/tickets/TCK-1001`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Updated' }),
    });
    const deleteOne = await fetch(`${baseUrl}/api/tickets/TCK-1001`, {
      method: 'DELETE',
    });

    assert.equal(getAll.status, 401);
    assert.equal(getOne.status, 401);
    assert.equal(postOne.status, 401);
    assert.equal(patchOne.status, 401);
    assert.equal(deleteOne.status, 401);
    assert.equal(fixture.recordedQueries.length, 0);
  });
});

test('2-3. Unsynchronized user (403 USER_NOT_SYNCED) and inactive user (403 ACCOUNT_DISABLED) are blocked', async () => {
  await withTicketTestServer(false, async (baseUrl) => {
    const unsyncedRes = await fetch(`${baseUrl}/api/tickets`, {
      headers: { 'x-test-uid': 'uid-not-in-db' },
    });
    const unsyncedBody = (await unsyncedRes.json()) as { code?: string };
    assert.equal(unsyncedRes.status, 403);
    assert.equal(unsyncedBody.code, 'USER_NOT_SYNCED');

    const disabledRes = await fetch(`${baseUrl}/api/tickets`, {
      headers: { 'x-test-uid': 'uid-disabled-5' },
    });
    const disabledBody = (await disabledRes.json()) as { code?: string };
    assert.equal(disabledRes.status, 403);
    assert.equal(disabledBody.code, 'ACCOUNT_DISABLED');
  });
});

test('4-5. Admin and agent list all tickets including legacy tickets without owner', async () => {
  await withTicketTestServer(false, async (baseUrl) => {
    for (const uid of ['uid-admin-1', 'uid-agent-2']) {
      const res = await fetch(`${baseUrl}/api/tickets`, {
        headers: { 'x-test-uid': uid },
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        tickets: Array<{ id: string }>;
        total: number;
      };
      assert.equal(body.total, 3);
      assert.deepEqual(
        body.tickets.map((t) => t.id).sort(),
        ['TCK-1001', 'TCK-1007', 'TCK-1008']
      );
    }
  });
});

test('6-8. Requester lists only own tickets, never sees legacy NULL tickets, and gets 404 on another requester ticket', async () => {
  await withTicketTestServer(false, async (baseUrl, fixture) => {
    const listRes = await fetch(`${baseUrl}/api/tickets`, {
      headers: { 'x-test-uid': 'uid-req-3' },
    });
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as {
      tickets: Array<{ id: string }>;
      total: number;
    };
    assert.equal(listBody.total, 1);
    assert.equal(listBody.tickets[0].id, 'TCK-1007');

    // SQL must filter in DB by created_by_user_id = $1
    const selectTicketQuery = fixture.recordedQueries.find((q) =>
      q.sql.includes('FROM tickets')
    );
    assert.ok(selectTicketQuery);
    assert.match(selectTicketQuery.sql, /created_by_user_id = \$1/);
    assert.deepEqual(selectTicketQuery.values, [3]);

    // Legacy ticket without owner -> 404
    const legacyRes = await fetch(`${baseUrl}/api/tickets/TCK-1001`, {
      headers: { 'x-test-uid': 'uid-req-3' },
    });
    assert.equal(legacyRes.status, 404);

    // Another requester's ticket -> 404
    const otherRes = await fetch(`${baseUrl}/api/tickets/TCK-1008`, {
      headers: { 'x-test-uid': 'uid-req-3' },
    });
    assert.equal(otherRes.status, 404);

    // Own ticket -> 200
    const ownRes = await fetch(`${baseUrl}/api/tickets/TCK-1007`, {
      headers: { 'x-test-uid': 'uid-req-3' },
    });
    assert.equal(ownRes.status, 200);
  });
});

test('9-10. Requester creates ticket with server-assigned owner, Open status, and trusted requester name; spoofing attempts fail', async () => {
  await withTicketTestServer(false, async (baseUrl, fixture) => {
    // Attempt to supply created_by_user_id or role must be rejected
    const spoofOwnerRes = await fetch(`${baseUrl}/api/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-req-3',
      },
      body: JSON.stringify({
        title: 'Spoof attempt',
        description: 'Attempting to assign another owner id.',
        priority: 'High',
        created_by_user_id: 1,
      }),
    });
    assert.equal(spoofOwnerRes.status, 400);

    const spoofRoleRes = await fetch(`${baseUrl}/api/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-req-3',
      },
      body: JSON.stringify({
        title: 'Spoof role attempt',
        description: 'Attempting to send role admin in payload.',
        priority: 'High',
        role: 'admin',
      }),
    });
    assert.equal(spoofRoleRes.status, 400);

    // Valid requester payload attempting to force Resolved status and spoof requester name
    const createRes = await fetch(`${baseUrl}/api/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-req-3',
      },
      body: JSON.stringify({
        title: 'Cannot access payroll portal',
        requester: 'Fake Admin Name',
        description: 'Portal throws 403 after password rotation today.',
        priority: 'High',
        status: 'Resolved',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdBody = (await createRes.json()) as {
      ticket: { status: string; requester: string };
    };
    assert.equal(createdBody.ticket.status, 'Open');
    assert.equal(createdBody.ticket.requester, 'Requester One');

    const stored = fixture.tickets[fixture.tickets.length - 1];
    assert.equal(stored.created_by_user_id, 3);
    assert.equal(stored.status, 'Open');
    assert.equal(stored.requester, 'Requester One');
  });
});

test('11-12. Requester cannot edit status/requester/owner, can edit only authorized fields on own ticket, and cannot edit others', async () => {
  await withTicketTestServer(false, async (baseUrl, fixture) => {
    const statusAttempt = await fetch(`${baseUrl}/api/tickets/TCK-1007`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-req-3',
      },
      body: JSON.stringify({ status: 'Resolved' }),
    });
    assert.equal(statusAttempt.status, 403);

    const requesterAttempt = await fetch(`${baseUrl}/api/tickets/TCK-1007`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-req-3',
      },
      body: JSON.stringify({ requester: 'Another Person' }),
    });
    assert.equal(requesterAttempt.status, 403);

    const ownerAttempt = await fetch(`${baseUrl}/api/tickets/TCK-1007`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-req-3',
      },
      body: JSON.stringify({ created_by_user_id: 4 }),
    });
    assert.equal(ownerAttempt.status, 400);

    // Attempt to edit another requester's ticket -> 404
    const editOther = await fetch(`${baseUrl}/api/tickets/TCK-1008`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-req-3',
      },
      body: JSON.stringify({ title: 'Hijacked title' }),
    });
    assert.equal(editOther.status, 404);

    // Valid edit on own ticket (title, description, priority)
    const editOwn = await fetch(`${baseUrl}/api/tickets/TCK-1007`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-req-3',
      },
      body: JSON.stringify({
        title: 'Updated VPN disconnect issue',
        priority: 'High',
      }),
    });
    assert.equal(editOwn.status, 200);
    const updatedBody = (await editOwn.json()) as {
      ticket: { title: string; priority: string; status: string };
    };
    assert.equal(updatedBody.ticket.title, 'Updated VPN disconnect issue');
    assert.equal(updatedBody.ticket.priority, 'High');
    assert.equal(updatedBody.ticket.status, 'Open');

    const updateQuery = [...fixture.recordedQueries]
      .reverse()
      .find((q) => /^UPDATE tickets/i.test(q.sql.trim()));
    assert.ok(updateQuery);
    assert.match(updateQuery.sql, /AND created_by_user_id = \$/);
  });
});

test('13-15. Only admin can delete tickets; agent and requester receive 403 before DELETE runs', async () => {
  await withTicketTestServer(false, async (baseUrl, fixture) => {
    const agentDel = await fetch(`${baseUrl}/api/tickets/TCK-1007`, {
      method: 'DELETE',
      headers: { 'x-test-uid': 'uid-agent-2' },
    });
    assert.equal(agentDel.status, 403);
    assert.equal(
      ((await agentDel.json()) as { code?: string }).code,
      'FORBIDDEN'
    );

    const reqDel = await fetch(`${baseUrl}/api/tickets/TCK-1007`, {
      method: 'DELETE',
      headers: { 'x-test-uid': 'uid-req-3' },
    });
    assert.equal(reqDel.status, 403);
    assert.equal(
      ((await reqDel.json()) as { code?: string }).code,
      'FORBIDDEN'
    );

    // Neither agent nor requester triggered any DELETE SQL
    assert.equal(
      fixture.recordedQueries.some((q) =>
        /^DELETE FROM tickets/i.test(q.sql.trim())
      ),
      false
    );

    // Admin deletes ticket
    const adminDel = await fetch(`${baseUrl}/api/tickets/TCK-1007`, {
      method: 'DELETE',
      headers: { 'x-test-uid': 'uid-admin-1' },
    });
    assert.equal(adminDel.status, 200);
    assert.deepEqual(await adminDel.json(), {
      deleted: true,
      id: 'TCK-1007',
    });

    // Deleting nonexistent ticket returns 404
    const missingDel = await fetch(`${baseUrl}/api/tickets/TCK-9999`, {
      method: 'DELETE',
      headers: { 'x-test-uid': 'uid-admin-1' },
    });
    assert.equal(missingDel.status, 404);
  });
});

test('16. All executed ticket SQL queries are parameterized and never write to users', async () => {
  await withTicketTestServer(false, async (baseUrl, fixture) => {
    await fetch(`${baseUrl}/api/tickets?status=Open&priority=High&search=VPN`, {
      headers: { 'x-test-uid': 'uid-req-3' },
    });

    const ticketSelect = fixture.recordedQueries.find((q) =>
      q.sql.includes('FROM tickets')
    );
    assert.ok(ticketSelect);
    assert.match(ticketSelect.sql, /\$1/);
    assert.match(ticketSelect.sql, /\$2/);
    assert.match(ticketSelect.sql, /\$3/);
    assert.match(ticketSelect.sql, /\$4/);
    assert.deepEqual(ticketSelect.values, [3, 'Open', 'High', '%VPN%']);

    // Ensure zero writes to users table occurred across any query
    const anyUserWrite = fixture.recordedQueries.some((q) =>
      /\b(INSERT|UPDATE|DELETE)\b[\s\S]*\busers\b/i.test(q.sql)
    );
    assert.equal(anyUserWrite, false);
  });
});

test('17. Admin and agent create tickets successfully with server-assigned owner and cannot spoof created_by_user_id', async () => {
  await withTicketTestServer(false, async (baseUrl, fixture) => {
    for (const [uid, expectedOwnerId, requesterName, status] of [
      ['uid-admin-1', 1, 'External Client A', 'In Progress'],
      ['uid-agent-2', 2, 'External Client B', 'Resolved'],
    ] as const) {
      const spoofRes = await fetch(`${baseUrl}/api/tickets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-test-uid': uid,
        },
        body: JSON.stringify({
          title: 'Owner spoofing attempt',
          requester: requesterName,
          description: 'Attempt to set arbitrary owner on ticket creation.',
          priority: 'High',
          created_by_user_id: 999,
        }),
      });
      assert.equal(spoofRes.status, 400);

      const okRes = await fetch(`${baseUrl}/api/tickets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-test-uid': uid,
        },
        body: JSON.stringify({
          title: `Ticket created by ${uid}`,
          requester: requesterName,
          description: 'Authorized admin/agent ticket creation payload.',
          priority: 'High',
          status,
        }),
      });
      assert.equal(okRes.status, 201);
      const body = (await okRes.json()) as {
        ticket: { id: string; requester: string; status: string };
      };
      assert.equal(body.ticket.requester, requesterName);
      assert.equal(body.ticket.status, status);

      const stored = fixture.tickets.find(
        (t) => t.ticket_code === body.ticket.id
      );
      assert.ok(stored);
      assert.equal(stored.created_by_user_id, expectedOwnerId);
    }
  });
});

test('18. Admin and agent retrieve legacy tickets (created_by_user_id IS NULL) individually', async () => {
  await withTicketTestServer(false, async (baseUrl, fixture) => {
    for (const uid of ['uid-admin-1', 'uid-agent-2']) {
      const res = await fetch(`${baseUrl}/api/tickets/TCK-1001`, {
        headers: { 'x-test-uid': uid },
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as { ticket: { id: string } };
      assert.equal(body.ticket.id, 'TCK-1001');
    }

    const legacy = fixture.tickets.find((t) => t.ticket_code === 'TCK-1001');
    assert.ok(legacy);
    assert.equal(legacy.created_by_user_id, null);
  });
});

test('19. Admin and agent update status and requester of tickets without modifying created_by_user_id', async () => {
  await withTicketTestServer(false, async (baseUrl, fixture) => {
    const adminPatch = await fetch(`${baseUrl}/api/tickets/TCK-1007`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-admin-1',
      },
      body: JSON.stringify({
        status: 'In Progress',
        requester: 'Requester One (VIP)',
      }),
    });
    assert.equal(adminPatch.status, 200);
    const adminBody = (await adminPatch.json()) as {
      ticket: { status: string; requester: string };
    };
    assert.equal(adminBody.ticket.status, 'In Progress');
    assert.equal(adminBody.ticket.requester, 'Requester One (VIP)');
    assert.equal(
      fixture.tickets.find((t) => t.ticket_code === 'TCK-1007')
        ?.created_by_user_id,
      3
    );

    const agentPatch = await fetch(`${baseUrl}/api/tickets/TCK-1008`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-agent-2',
      },
      body: JSON.stringify({
        status: 'Resolved',
        requester: 'Requester Two Updated',
      }),
    });
    assert.equal(agentPatch.status, 200);
    const agentBody = (await agentPatch.json()) as {
      ticket: { status: string; requester: string };
    };
    assert.equal(agentBody.ticket.status, 'Resolved');
    assert.equal(agentBody.ticket.requester, 'Requester Two Updated');
    assert.equal(
      fixture.tickets.find((t) => t.ticket_code === 'TCK-1008')
        ?.created_by_user_id,
      4
    );

    for (const uid of ['uid-admin-1', 'uid-agent-2']) {
      const ownerChangeAttempt = await fetch(
        `${baseUrl}/api/tickets/TCK-1007`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-test-uid': uid,
          },
          body: JSON.stringify({
            status: 'Open',
            created_by_user_id: 1,
          }),
        }
      );
      assert.equal(ownerChangeAttempt.status, 400);
      assert.equal(
        fixture.tickets.find((t) => t.ticket_code === 'TCK-1007')
          ?.created_by_user_id,
        3
      );
    }
  });
});

test('20. Admin and agent update legacy tickets without assigning created_by_user_id', async () => {
  await withTicketTestServer(false, async (baseUrl, fixture) => {
    const adminLegacyPatch = await fetch(`${baseUrl}/api/tickets/TCK-1001`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-admin-1',
      },
      body: JSON.stringify({
        status: 'In Progress',
        requester: 'Legacy Requester Admin Edit',
      }),
    });
    assert.equal(adminLegacyPatch.status, 200);
    assert.equal(
      fixture.tickets.find((t) => t.ticket_code === 'TCK-1001')
        ?.created_by_user_id,
      null
    );

    const agentLegacyPatch = await fetch(`${baseUrl}/api/tickets/TCK-1001`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-agent-2',
      },
      body: JSON.stringify({
        status: 'Resolved',
        title: 'Legacy demo ticket updated by agent',
      }),
    });
    assert.equal(agentLegacyPatch.status, 200);
    const updatedLegacy = fixture.tickets.find(
      (t) => t.ticket_code === 'TCK-1001'
    );
    assert.ok(updatedLegacy);
    assert.equal(updatedLegacy.created_by_user_id, null);
    assert.equal(updatedLegacy.status, 'Resolved');

    const ownerAttempt = await fetch(`${baseUrl}/api/tickets/TCK-1001`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-admin-1',
      },
      body: JSON.stringify({ created_by_user_id: 1 }),
    });
    assert.equal(ownerAttempt.status, 400);
    assert.equal(updatedLegacy.created_by_user_id, null);
  });
});

test('21. Repeated status, priority, and search query parameters return 400 on GET /api/tickets', async () => {
  await withTicketTestServer(false, async (baseUrl, fixture) => {
    const repeatedPaths = [
      '/api/tickets?status=Open&status=Resolved',
      '/api/tickets?priority=High&priority=Low',
      '/api/tickets?search=abc&search=def',
    ];

    for (const path of repeatedPaths) {
      const beforeCount = fixture.recordedQueries.filter((q) =>
        q.sql.includes('FROM tickets')
      ).length;
      const res = await fetch(`${baseUrl}${path}`, {
        headers: { 'x-test-uid': 'uid-admin-1' },
      });
      assert.equal(res.status, 400, `Expected 400 for ${path}`);
      const body = (await res.json()) as { error?: string };
      assert.ok(typeof body.error === 'string' && body.error.length > 0);
      const afterCount = fixture.recordedQueries.filter((q) =>
        q.sql.includes('FROM tickets')
      ).length;
      assert.equal(afterCount, beforeCount);
    }

    const validRes = await fetch(
      `${baseUrl}/api/tickets?status=Open&priority=High&search=VPN`,
      { headers: { 'x-test-uid': 'uid-admin-1' } }
    );
    assert.equal(validRes.status, 200);
  });
});

test('22. Requester POST rejects invalid requester types/formats with 400, derives when omitted, and ignores arbitrary valid names', async () => {
  await withTicketTestServer(false, async (baseUrl, fixture) => {
    const invalidRequesterValues: unknown[] = [
      123,
      null,
      '',
      '   ',
      'A',
      { name: 'Spoof' },
      ['Spoof'],
    ];

    const initialCount = fixture.tickets.length;

    for (const invalidRequester of invalidRequesterValues) {
      const res = await fetch(`${baseUrl}/api/tickets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-test-uid': 'uid-req-3',
        },
        body: JSON.stringify({
          title: 'Invalid requester payload test',
          requester: invalidRequester,
          description: 'Testing strict validation of explicit requester.',
          priority: 'Medium',
        }),
      });
      assert.equal(res.status, 400);
    }
    assert.equal(fixture.tickets.length, initialCount);

    // Omitting requester derives from trusted server profile and enforces status Open
    const omittedRes = await fetch(`${baseUrl}/api/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-req-3',
      },
      body: JSON.stringify({
        title: 'Omitted requester derives profile',
        description: 'Requester omitted so server derives trusted identity.',
        priority: 'Low',
        status: 'Resolved',
      }),
    });
    assert.equal(omittedRes.status, 201);
    const omittedBody = (await omittedRes.json()) as {
      ticket: { id: string; requester: string; status: string };
    };
    assert.equal(omittedBody.ticket.requester, 'Requester One');
    assert.equal(omittedBody.ticket.status, 'Open');
    assert.equal(
      fixture.tickets.find((t) => t.ticket_code === omittedBody.ticket.id)
        ?.created_by_user_id,
      3
    );

    // Admin omitting requester still gets 400
    const adminOmittedRes = await fetch(`${baseUrl}/api/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-uid': 'uid-admin-1',
      },
      body: JSON.stringify({
        title: 'Admin omitted requester',
        description: 'Admin must still provide requester explicitly.',
        priority: 'Medium',
      }),
    });
    assert.equal(adminOmittedRes.status, 400);
  });
});

