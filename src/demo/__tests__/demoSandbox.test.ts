import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DemoRoleSelector } from '../../components/DemoRoleSelector.tsx';
import { Header } from '../../components/Header.tsx';
import { SettingsPlaceholder } from '../../components/SettingsPlaceholder.tsx';
import { Sidebar } from '../../components/Sidebar.tsx';
import type { UserRole } from '../../types/auth.ts';
import { TicketPriority, TicketStatus } from '../../types/ticket.ts';
import {
  DEMO_REQUESTER_NAME,
  DemoSandboxError,
  createDemoTicketStore,
  getDemoDisplayProfile,
  getDemoPermissions,
  listDemoTicketsForRole,
} from '../demoTickets.ts';

test('Isolation: demo modules have zero imports or calls to Firebase, APIs, ticketService, AuthContext, or browser storage', () => {
  const demoFiles = [
    'src/demo/demoTickets.ts',
    'src/contexts/DemoContext.tsx',
    'src/components/DemoRoleSelector.tsx',
    'src/components/DemoWorkspace.tsx',
  ];

  const forbiddenPatterns = [
    /ticketService/,
    /authenticatedFetch/,
    /authSync/,
    /AuthContext/,
    /firebase/,
    /\/api\/me/,
    /\/api\/auth/,
    /\/api\/tickets/,
    /localStorage/,
    /sessionStorage/,
    /indexedDB/,
    /document\.cookie/,
    /\bfetch\(/,
  ];

  for (const relativePath of demoFiles) {
    const content = fs.readFileSync(
      path.resolve(process.cwd(), relativePath),
      'utf8'
    );
    for (const pattern of forbiddenPatterns) {
      assert.doesNotMatch(
        content,
        pattern,
        `${relativePath} must not reference ${pattern}`
      );
    }
  }

  const protectedRealFiles = [
    'src/services/ticketService.ts',
    'src/contexts/AuthContext.tsx',
    'src/App.tsx',
    'src/lib/permissions.ts',
  ];
  for (const relativePath of protectedRealFiles) {
    const content = fs.readFileSync(
      path.resolve(process.cwd(), relativePath),
      'utf8'
    );
    assert.doesNotMatch(content, /DemoContext|demoTickets|DemoWorkspace/);
  }
});

test('Isolation: demo ticket store operations never invoke global fetch', () => {
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch must never be called in Live Demo mode');
  }) as typeof fetch;

  try {
    const store = createDemoTicketStore();
    const initial = store.listTickets('admin');
    assert.equal(initial.length, 6);

    const created = store.createTicket('admin', {
      title: 'Verify sandbox isolation',
      requester: 'Taylor Morgan',
      description: 'Confirming all operations execute in memory only.',
      priority: TicketPriority.Medium,
      status: TicketStatus.Open,
    });
    store.updateTicket('admin', created.id, { status: TicketStatus.Resolved });
    store.deleteTicket('admin', created.id);
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Role behavior: Admin can view all, create, edit, and delete demo tickets', () => {
  const store = createDemoTicketStore();
  const perms = getDemoPermissions('admin');
  assert.equal(perms.canViewAllTickets, true);
  assert.equal(perms.canCreateTicket, true);
  assert.equal(perms.canEditTicket, true);
  assert.equal(perms.canEditStatus, true);
  assert.equal(perms.canEditRequester, true);
  assert.equal(perms.canDeleteTicket, true);

  const initial = store.listTickets('admin');
  assert.equal(initial.length, 6);
  assert.ok(initial.every((t) => t.id.startsWith('DEMO-')));

  const created = store.createTicket('admin', {
    title: 'Replace rack switch firmware',
    requester: 'Chris Parker',
    description: 'Scheduled maintenance update for building B switch.',
    priority: TicketPriority.High,
    status: TicketStatus.InProgress,
  });
  assert.equal(created.requester, 'Chris Parker');
  assert.equal(created.status, TicketStatus.InProgress);
  assert.equal(store.listTickets('admin').length, 7);

  const updated = store.updateTicket('admin', created.id, {
    status: TicketStatus.Resolved,
    title: 'Replace rack switch firmware (verified)',
  });
  assert.equal(updated.status, TicketStatus.Resolved);
  assert.equal(updated.title, 'Replace rack switch firmware (verified)');

  const deleted = store.deleteTicket('admin', created.id);
  assert.deepEqual(deleted, { deleted: true, id: created.id });
  assert.equal(store.listTickets('admin').length, 6);
});

test('Role behavior: Agent can view all, create, and edit, but cannot delete', () => {
  const store = createDemoTicketStore();
  const perms = getDemoPermissions('agent');
  assert.equal(perms.canViewAllTickets, true);
  assert.equal(perms.canCreateTicket, true);
  assert.equal(perms.canEditTicket, true);
  assert.equal(perms.canEditStatus, true);
  assert.equal(perms.canEditRequester, true);
  assert.equal(perms.canDeleteTicket, false);

  assert.equal(store.listTickets('agent').length, 6);

  const created = store.createTicket('agent', {
    title: 'Update printer queue driver',
    requester: 'Morgan Ellis',
    description: 'Deploy updated duplex driver on floor 3 printer.',
    priority: TicketPriority.Low,
    status: TicketStatus.InProgress,
  });

  const updated = store.updateTicket('agent', created.id, {
    status: TicketStatus.Resolved,
  });
  assert.equal(updated.status, TicketStatus.Resolved);

  assert.throws(
    () => store.deleteTicket('agent', created.id),
    (err: unknown) =>
      err instanceof DemoSandboxError && err.code === 'DEMO_FORBIDDEN'
  );
  assert.equal(store.listTickets('agent').length, 7);
});

test('Role behavior: Requester sees only own tickets, cannot edit others, cannot change status/requester, and cannot delete', () => {
  const store = createDemoTicketStore();
  const perms = getDemoPermissions('requester');
  assert.equal(perms.canViewAllTickets, false);
  assert.equal(perms.canCreateTicket, true);
  assert.equal(perms.canEditTicket, true);
  assert.equal(perms.canEditStatus, false);
  assert.equal(perms.canEditRequester, false);
  assert.equal(perms.canDeleteTicket, false);

  const requesterTickets = store.listTickets('requester');
  assert.equal(requesterTickets.length, 2);
  assert.ok(
    requesterTickets.every((t) => t.requester === DEMO_REQUESTER_NAME)
  );

  // Cannot access or edit another user's ticket
  assert.throws(
    () => store.getTicketById('requester', 'DEMO-103'),
    (err: unknown) =>
      err instanceof DemoSandboxError && err.code === 'DEMO_NOT_FOUND'
  );
  assert.throws(
    () =>
      store.updateTicket('requester', 'DEMO-103', {
        title: 'Unauthorized edit attempt',
      }),
    (err: unknown) =>
      err instanceof DemoSandboxError && err.code === 'DEMO_NOT_FOUND'
  );

  // Creating ignores injected requester/status and enforces Open + Jordan Lee
  const created = store.createTicket('requester', {
    title: 'Request monitor stand replacement',
    requester: 'Spoofed Requester',
    description: 'Current dual monitor arm does not hold height lock.',
    priority: TicketPriority.Medium,
    status: TicketStatus.Resolved,
  });
  assert.equal(created.requester, DEMO_REQUESTER_NAME);
  assert.equal(created.status, TicketStatus.Open);
  assert.equal(store.listTickets('requester').length, 3);

  // Allowed update on own ticket succeeds
  const editedOwn = store.updateTicket('requester', 'DEMO-101', {
    title: 'VPN client disconnects on corporate Wi-Fi',
    priority: TicketPriority.Medium,
  });
  assert.equal(editedOwn.title, 'VPN client disconnects on corporate Wi-Fi');
  assert.equal(editedOwn.status, TicketStatus.InProgress);

  // Attempting to alter status or requester fails
  assert.throws(
    () =>
      store.updateTicket('requester', 'DEMO-101', {
        status: TicketStatus.Resolved,
      }),
    (err: unknown) =>
      err instanceof DemoSandboxError && err.code === 'DEMO_FORBIDDEN'
  );
  assert.throws(
    () =>
      store.updateTicket('requester', 'DEMO-101', {
        requester: 'Someone Else',
      }),
    (err: unknown) =>
      err instanceof DemoSandboxError && err.code === 'DEMO_FORBIDDEN'
  );

  // Cannot delete own or other tickets
  assert.throws(
    () => store.deleteTicket('requester', 'DEMO-101'),
    (err: unknown) =>
      err instanceof DemoSandboxError && err.code === 'DEMO_FORBIDDEN'
  );
});

test('Role behavior: Invalid roles fail closed across permissions, profiles, and store operations', () => {
  const invalidRoles: unknown[] = [null, undefined, '', 'owner', 'superadmin'];

  for (const invalid of invalidRoles) {
    const perms = getDemoPermissions(invalid as UserRole);
    assert.equal(perms.role, null);
    assert.equal(perms.canViewAllTickets, false);
    assert.equal(perms.canCreateTicket, false);
    assert.equal(perms.canEditTicket, false);
    assert.equal(perms.canDeleteTicket, false);
    assert.equal(getDemoDisplayProfile(invalid as UserRole), null);
    assert.deepEqual(listDemoTicketsForRole([], invalid as UserRole), []);

    const store = createDemoTicketStore();
    assert.throws(
      () => store.listTickets(invalid as UserRole),
      (err: unknown) =>
        err instanceof DemoSandboxError && err.code === 'INVALID_DEMO_ROLE'
    );
    assert.throws(
      () =>
        store.createTicket(invalid as UserRole, {
          title: 'Invalid role attempt',
          requester: 'Nobody',
          description: 'Should be rejected immediately.',
          priority: TicketPriority.Low,
          status: TicketStatus.Open,
        }),
      (err: unknown) =>
        err instanceof DemoSandboxError && err.code === 'INVALID_DEMO_ROLE'
    );
  }
});

test('Session lifecycle: reset restores fresh fictional dataset and clear UI isolation markers render', () => {
  const store = createDemoTicketStore();
  store.deleteTicket('admin', 'DEMO-106');
  store.createTicket('admin', {
    title: 'Temporary session ticket',
    requester: 'Alex Rivera',
    description: 'This record should disappear after session reset.',
    priority: TicketPriority.Low,
    status: TicketStatus.Open,
  });
  assert.equal(store.listTickets('admin').some((t) => t.id === 'DEMO-106'), false);

  store.reset();
  const afterReset = store.listTickets('admin');
  assert.equal(afterReset.length, 6);
  assert.equal(afterReset.some((t) => t.id === 'DEMO-106'), true);
  assert.equal(
    afterReset.some((t) => t.title === 'Temporary session ticket'),
    false
  );

  // Verify DemoRoleSelector UI
  const selectorHtml = renderToStaticMarkup(
    createElement(DemoRoleSelector, {
      onSelectRole: () => {},
      onBackToLogin: () => {},
    })
  );
  assert.match(selectorHtml, /LIVE DEMO/);
  assert.match(selectorHtml, /Choose a Simulated Role/);
  assert.match(selectorHtml, /Enter as Admin/);
  assert.match(selectorHtml, /Enter as Agent/);
  assert.match(selectorHtml, /Enter as Requester/);
  assert.match(selectorHtml, /Back to Sign In/);
  assert.match(selectorHtml, /do not represent real authenticated accounts/);

  // Verify SettingsPlaceholder in demo mode
  const demoSettingsHtml = renderToStaticMarkup(
    createElement(SettingsPlaceholder, {
      isDemoMode: true,
      onBackToDashboard: () => {},
    })
  );
  assert.match(demoSettingsHtml, /Live Demo sandbox settings/);
  assert.match(demoSettingsHtml, /In-memory demo sandbox only/);
  assert.doesNotMatch(demoSettingsHtml, /Persistent server database/);

  // Verify Header & Sidebar exit label override for demo vs real auth
  const demoProfile = getDemoDisplayProfile('admin');
  const demoHeaderHtml = renderToStaticMarkup(
    createElement(Header, {
      activePage: 'dashboard',
      searchQuery: '',
      onSearchChange: () => {},
      onOpenNewTicket: () => {},
      onOpenMobileMenu: () => {},
      user: demoProfile,
      roleLabel: 'Simulated Admin',
      isSigningOut: false,
      signOutLabel: 'Exit Demo',
      onSignOut: () => {},
    })
  );
  assert.match(demoHeaderHtml, /Exit Demo/);
  assert.match(demoHeaderHtml, /Simulated Admin/);

  const demoSidebarHtml = renderToStaticMarkup(
    createElement(Sidebar, {
      activePage: 'dashboard',
      onNavigate: () => {},
      isMobileOpen: false,
      onCloseMobile: () => {},
      ticketCount: 6,
      user: demoProfile,
      roleLabel: 'Simulated Admin',
      canViewAllTickets: true,
      isSigningOut: false,
      signOutLabel: 'Exit Demo',
      onSignOut: () => {},
    })
  );
  assert.match(demoSidebarHtml, /Exit Demo/);

  // Verify LoginScreen includes Explore Live Demo and standardized English Sign-In copy
  const loginSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/LoginScreen.tsx'),
    'utf8'
  );
  assert.match(loginSource, /Explore Live Demo/);
  assert.match(loginSource, /Sign in with Google/);

  // Verify DemoWorkspace includes persistent LIVE DEMO banner & role switch
  const workspaceSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/DemoWorkspace.tsx'),
    'utf8'
  );
  assert.match(workspaceSource, /LIVE DEMO/);
  assert.match(workspaceSource, /Switch simulated role/);
  assert.match(workspaceSource, /Exit Demo/);
  assert.match(workspaceSource, /fictional and stored in browser memory only/);
});
