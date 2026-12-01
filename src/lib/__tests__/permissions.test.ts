import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConfirmDeleteModal } from '../../components/ConfirmDeleteModal.tsx';
import { Header } from '../../components/Header.tsx';
import { Sidebar } from '../../components/Sidebar.tsx';
import { SummaryCards } from '../../components/SummaryCards.tsx';
import { TicketFilters } from '../../components/TicketFilters.tsx';
import { TicketModal } from '../../components/TicketModal.tsx';
import { TicketTable } from '../../components/TicketTable.tsx';
import type { AuthenticatedUserProfile, UserRole } from '../../types/auth.ts';
import {
  TicketPriority,
  TicketStatus,
  type Ticket,
  type TicketFormValues,
} from '../../types/ticket.ts';
import {
  buildCreateTicketPayload,
  buildUpdateTicketPayload,
  deriveProfileRequesterLabel,
  getRoleDisplayLabel,
  getTicketPermissions,
} from '../permissions.ts';

function createMockUser(
  overrides: Partial<AuthenticatedUserProfile> = {}
): AuthenticatedUserProfile {
  return {
    id: 42,
    firebaseUid: 'uid-42',
    email: 'maria.silva@example.com',
    displayName: 'Maria Silva',
    role: 'requester',
    isActive: true,
    lastLoginAt: '2026-11-30T10:00:00.000Z',
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-30T10:00:00.000Z',
    ...overrides,
  };
}

const SAMPLE_TICKET: Ticket = {
  id: 'TCK-1042',
  title: 'VPN connection drops intermittently',
  requester: 'Maria Silva',
  description: 'Client disconnects every 10 minutes on corporate Wi-Fi.',
  priority: TicketPriority.High,
  status: TicketStatus.InProgress,
  createdAt: '2026-11-30',
};

const SAMPLE_FORM_VALUES: TicketFormValues = {
  title: '  Laptop charger overheating  ',
  requester: '  Injected Name  ',
  description: '  Adapter gets unusually hot after 15 minutes of charging.  ',
  priority: TicketPriority.High,
  status: TicketStatus.Resolved,
};

test('getTicketPermissions retorna matriz fail-closed para cada papel e valores inválidos', () => {
  assert.deepEqual(getTicketPermissions('admin'), {
    role: 'admin',
    canListAllTickets: true,
    canViewAllTickets: true,
    canCreateTicket: true,
    canEditTicket: true,
    canEditStatus: true,
    canEditRequester: true,
    canDeleteTicket: true,
    requiresManualRequesterOnCreate: true,
    requiresManualStatusOnCreate: true,
  });

  assert.deepEqual(getTicketPermissions('agent'), {
    role: 'agent',
    canListAllTickets: true,
    canViewAllTickets: true,
    canCreateTicket: true,
    canEditTicket: true,
    canEditStatus: true,
    canEditRequester: true,
    canDeleteTicket: false,
    requiresManualRequesterOnCreate: true,
    requiresManualStatusOnCreate: true,
  });

  assert.deepEqual(getTicketPermissions('requester'), {
    role: 'requester',
    canListAllTickets: false,
    canViewAllTickets: false,
    canCreateTicket: true,
    canEditTicket: true,
    canEditStatus: false,
    canEditRequester: false,
    canDeleteTicket: false,
    requiresManualRequesterOnCreate: false,
    requiresManualStatusOnCreate: false,
  });

  for (const invalidRole of [
    null,
    undefined,
    'superadmin' as unknown as UserRole,
    '' as unknown as UserRole,
  ]) {
    assert.deepEqual(getTicketPermissions(invalidRole), {
      role: null,
      canListAllTickets: false,
      canViewAllTickets: false,
      canCreateTicket: false,
      canEditTicket: false,
      canEditStatus: false,
      canEditRequester: false,
      canDeleteTicket: false,
      requiresManualRequesterOnCreate: false,
      requiresManualStatusOnCreate: false,
    });
  }
});

test('getRoleDisplayLabel e deriveProfileRequesterLabel formatam rótulos esperados', () => {
  assert.equal(getRoleDisplayLabel('admin'), 'Admin');
  assert.equal(getRoleDisplayLabel('agent'), 'Support Agent');
  assert.equal(getRoleDisplayLabel('requester'), 'Requester');
  assert.equal(getRoleDisplayLabel(null), 'Guest');
  assert.equal(getRoleDisplayLabel(undefined), 'Guest');

  assert.equal(
    deriveProfileRequesterLabel(createMockUser({ displayName: '  Ana Costa  ' })),
    'Ana Costa'
  );
  assert.equal(
    deriveProfileRequesterLabel(
      createMockUser({ displayName: ' ', email: 'ana.costa@example.com' })
    ),
    'ana.costa'
  );
  assert.equal(
    deriveProfileRequesterLabel(
      createMockUser({ id: 9, displayName: null, email: 'a@example.com' })
    ),
    'User #9'
  );
  assert.equal(deriveProfileRequesterLabel(null), '');
});

test('buildCreateTicketPayload e buildUpdateTicketPayload restringem campos por papel', () => {
  const adminCreate = buildCreateTicketPayload('admin', SAMPLE_FORM_VALUES);
  assert.deepEqual(adminCreate, {
    title: 'Laptop charger overheating',
    requester: 'Injected Name',
    description: 'Adapter gets unusually hot after 15 minutes of charging.',
    priority: TicketPriority.High,
    status: TicketStatus.Resolved,
  });

  const agentUpdate = buildUpdateTicketPayload('agent', SAMPLE_FORM_VALUES);
  assert.deepEqual(agentUpdate, {
    title: 'Laptop charger overheating',
    requester: 'Injected Name',
    description: 'Adapter gets unusually hot after 15 minutes of charging.',
    priority: TicketPriority.High,
    status: TicketStatus.Resolved,
  });

  const requesterCreate = buildCreateTicketPayload(
    'requester',
    SAMPLE_FORM_VALUES
  );
  assert.deepEqual(requesterCreate, {
    title: 'Laptop charger overheating',
    description: 'Adapter gets unusually hot after 15 minutes of charging.',
    priority: TicketPriority.High,
  });
  assert.equal('requester' in requesterCreate, false);
  assert.equal('status' in requesterCreate, false);
  assert.equal('created_by_user_id' in requesterCreate, false);
  assert.equal('role' in requesterCreate, false);

  const requesterUpdate = buildUpdateTicketPayload(
    'requester',
    SAMPLE_FORM_VALUES
  );
  assert.deepEqual(requesterUpdate, {
    title: 'Laptop charger overheating',
    description: 'Adapter gets unusually hot after 15 minutes of charging.',
    priority: TicketPriority.High,
  });
  assert.equal('requester' in requesterUpdate, false);
  assert.equal('status' in requesterUpdate, false);
  assert.equal('created_by_user_id' in requesterUpdate, false);
  assert.equal('role' in requesterUpdate, false);
});

test('TicketTable renderiza botão Delete apenas quando canDeleteTickets é true', () => {
  const commonProps = {
    tickets: [SAMPLE_TICKET],
    totalTicketCount: 1,
    onEditTicket: () => {},
    onDeleteTicket: () => {},
    onResetFilters: () => {},
    onOpenNewTicket: () => {},
  };

  const adminMarkup = renderToStaticMarkup(
    createElement(TicketTable, { ...commonProps, canDeleteTickets: true })
  );
  assert.match(adminMarkup, /Delete ticket TCK-1042/);
  assert.match(adminMarkup, /Edit ticket TCK-1042/);

  const nonAdminMarkup = renderToStaticMarkup(
    createElement(TicketTable, { ...commonProps, canDeleteTickets: false })
  );
  assert.doesNotMatch(nonAdminMarkup, /Delete ticket TCK-1042/);
  assert.doesNotMatch(nonAdminMarkup, />Delete</);
  assert.match(nonAdminMarkup, /Edit ticket TCK-1042/);
});

test('TicketModal exibe campos editáveis para admin/agent e somente leitura para requester', () => {
  const baseProps = {
    isOpen: true,
    editingTicket: SAMPLE_TICKET,
    defaultRequesterName: 'Maria Silva',
    onClose: () => {},
    onSubmit: () => {},
  };

  const privilegedMarkup = renderToStaticMarkup(
    createElement(TicketModal, {
      ...baseProps,
      canEditRequester: true,
      canEditStatus: true,
    })
  );
  assert.match(privilegedMarkup, /id="ticket-requester"/);
  assert.match(privilegedMarkup, /id="ticket-status"/);

  const requesterEditMarkup = renderToStaticMarkup(
    createElement(TicketModal, {
      ...baseProps,
      canEditRequester: false,
      canEditStatus: false,
    })
  );
  assert.doesNotMatch(requesterEditMarkup, /id="ticket-requester"/);
  assert.doesNotMatch(requesterEditMarkup, /id="ticket-status"/);
  assert.match(requesterEditMarkup, /Read-only/);
  assert.match(requesterEditMarkup, /Managed by support/);

  const requesterCreateMarkup = renderToStaticMarkup(
    createElement(TicketModal, {
      ...baseProps,
      editingTicket: null,
      canEditRequester: false,
      canEditStatus: false,
    })
  );
  assert.doesNotMatch(requesterCreateMarkup, /id="ticket-requester"/);
  assert.doesNotMatch(requesterCreateMarkup, /id="ticket-status"/);
  assert.match(requesterCreateMarkup, /Assigned automatically/);
  assert.match(requesterCreateMarkup, /Set automatically/);
});

test('ConfirmDeleteModal renderiza apenas quando montado para admin', () => {
  const adminDeleteMarkup = renderToStaticMarkup(
    createElement(ConfirmDeleteModal, {
      ticket: SAMPLE_TICKET,
      onCancel: () => {},
      onConfirm: () => {},
    })
  );
  assert.match(adminDeleteMarkup, /Delete ticket TCK-1042\?/);

  const permissions = getTicketPermissions('agent');
  const agentDeleteMarkup = permissions.canDeleteTicket
    ? renderToStaticMarkup(
        createElement(ConfirmDeleteModal, {
          ticket: SAMPLE_TICKET,
          onCancel: () => {},
          onConfirm: () => {},
        })
      )
    : '';
  assert.equal(agentDeleteMarkup, '');
});

test('Header, Sidebar, SummaryCards e TicketFilters adaptam identidade, escopo e logout', () => {
  const user = createMockUser({
    role: 'requester',
    displayName: 'Lucas Almeida',
    email: 'lucas@example.com',
  });

  const headerMarkup = renderToStaticMarkup(
    createElement(Header, {
      activePage: 'tickets',
      pageTitle: 'My Tickets',
      searchQuery: '',
      searchPlaceholder: 'Search my tickets...',
      onSearchChange: () => {},
      onOpenNewTicket: () => {},
      onOpenMobileMenu: () => {},
      user,
      roleLabel: getRoleDisplayLabel(user.role),
      isSigningOut: false,
      onSignOut: () => {},
    })
  );
  assert.match(headerMarkup, /<h1[^>]*>My Tickets<\/h1>/);
  assert.match(headerMarkup, /Lucas Almeida/);
  assert.match(headerMarkup, /Requester/);
  assert.match(headerMarkup, /Sign out/);
  assert.match(headerMarkup, /Search my tickets\.\.\./);

  const adminTicketsHeader = renderToStaticMarkup(
    createElement(Header, {
      activePage: 'tickets',
      searchQuery: '',
      onSearchChange: () => {},
      onOpenNewTicket: () => {},
      onOpenMobileMenu: () => {},
      user: createMockUser({ role: 'admin', displayName: 'Admin User' }),
      roleLabel: 'Admin',
      isSigningOut: false,
      onSignOut: () => {},
    })
  );
  assert.match(adminTicketsHeader, /<h1[^>]*>Tickets<\/h1>/);

  const agentTicketsHeader = renderToStaticMarkup(
    createElement(Header, {
      activePage: 'tickets',
      searchQuery: '',
      onSearchChange: () => {},
      onOpenNewTicket: () => {},
      onOpenMobileMenu: () => {},
      user: createMockUser({ role: 'agent', displayName: 'Agent User' }),
      roleLabel: 'Support Agent',
      isSigningOut: false,
      onSignOut: () => {},
    })
  );
  assert.match(agentTicketsHeader, /<h1[^>]*>Tickets<\/h1>/);

  const signingOutHeader = renderToStaticMarkup(
    createElement(Header, {
      activePage: 'dashboard',
      searchQuery: '',
      onSearchChange: () => {},
      onOpenNewTicket: () => {},
      onOpenMobileMenu: () => {},
      user,
      roleLabel: getRoleDisplayLabel(user.role),
      isSigningOut: true,
      onSignOut: () => {},
    })
  );
  assert.match(signingOutHeader, /<h1[^>]*>Dashboard<\/h1>/);
  assert.match(signingOutHeader, /Signing out\.\.\./);
  assert.match(signingOutHeader, /disabled=""/);

  const requesterSidebar = renderToStaticMarkup(
    createElement(Sidebar, {
      activePage: 'tickets',
      onNavigate: () => {},
      isMobileOpen: false,
      onCloseMobile: () => {},
      ticketCount: 3,
      user,
      roleLabel: 'Requester',
      canViewAllTickets: false,
      isSigningOut: false,
      onSignOut: () => {},
    })
  );
  assert.match(requesterSidebar, /My Tickets/);
  assert.match(
    requesterSidebar,
    /Showing only your submitted support tickets\./
  );

  const agentSidebar = renderToStaticMarkup(
    createElement(Sidebar, {
      activePage: 'tickets',
      onNavigate: () => {},
      isMobileOpen: false,
      onCloseMobile: () => {},
      ticketCount: 12,
      user: createMockUser({ role: 'agent', displayName: 'Carla Dias' }),
      roleLabel: 'Support Agent',
      canViewAllTickets: true,
      isSigningOut: false,
      onSignOut: () => {},
    })
  );
  assert.match(agentSidebar, /Support Agent/);
  assert.match(agentSidebar, /Showing all workspace support tickets\./);
  assert.doesNotMatch(agentSidebar, /My Tickets/);

  const summaryMarkup = renderToStaticMarkup(
    createElement(SummaryCards, {
      total: 3,
      open: 1,
      inProgress: 1,
      resolved: 1,
      activeStatusFilter: 'All',
      onSelectStatusFilter: () => {},
      totalLabel: 'My Tickets',
      ariaLabel: 'My ticket summary statistics',
    })
  );
  assert.match(summaryMarkup, /My Tickets/);
  assert.match(summaryMarkup, /My ticket summary statistics/);

  const filtersMarkup = renderToStaticMarkup(
    createElement(TicketFilters, {
      searchQuery: '',
      searchPlaceholder: 'Search my tickets...',
      onSearchChange: () => {},
      statusFilter: 'All',
      onStatusFilterChange: () => {},
      priorityFilter: 'All',
      onPriorityFilterChange: () => {},
      filteredCount: 3,
      totalCount: 3,
      onResetFilters: () => {},
    })
  );
  assert.match(filtersMarkup, /Search my tickets\.\.\./);
});

test('troca de papel/conta não preserva permissões nem armazenamento local de papel', () => {
  const adminPerms = getTicketPermissions('admin');
  assert.equal(adminPerms.canDeleteTicket, true);
  assert.equal(adminPerms.canEditStatus, true);
  assert.equal(adminPerms.canEditRequester, true);

  const requesterPerms = getTicketPermissions('requester');
  assert.equal(requesterPerms.canDeleteTicket, false);
  assert.equal(requesterPerms.canEditStatus, false);
  assert.equal(requesterPerms.canEditRequester, false);

  const mainSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/main.tsx'),
    'utf8'
  );
  assert.match(mainSource, /<App key=\{user\.firebaseUid\} \/>/);
  assert.match(mainSource, /<AuthProvider>/);
  assert.match(mainSource, /<DemoProvider>/);
  assert.match(mainSource, /<LoginScreen onExploreDemo=\{openRoleSelector\} \/>/);
  assert.doesNotMatch(mainSource, /\/auth-test/);
  assert.doesNotMatch(mainSource, /AuthTestPage/);
  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), 'src/components/AuthTestPage.tsx')),
    false
  );

  const appSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );
  assert.doesNotMatch(appSource, /Abrir testes de autenticação/);
  assert.doesNotMatch(appSource, /\/auth-test/);
  assert.doesNotMatch(appSource, /AuthTestPage/);
  assert.match(
    appSource,
    /pageTitle=\{\s*activePage === 'tickets' && !permissions\.canViewAllTickets\s*\?\s*'My Tickets'\s*:\s*undefined\s*\}/
  );

  const permissionsSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/permissions.ts'),
    'utf8'
  );
  assert.doesNotMatch(
    permissionsSource,
    /localStorage|sessionStorage|document\.cookie/
  );
});
