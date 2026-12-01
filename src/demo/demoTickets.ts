import { getTicketPermissions, type TicketPermissions } from '../lib/permissions.ts';
import type { AuthenticatedUserProfile, UserRole } from '../types/auth.ts';
import {
  TicketPriority,
  TicketStatus,
  type Ticket,
  type TicketFormValues,
} from '../types/ticket.ts';

export const DEMO_REQUESTER_OWNER_ID = 'demo-requester';
export const DEMO_REQUESTER_NAME = 'Jordan Lee';

export interface DemoTicketRecord extends Ticket {
  ownerId: string;
}

export interface DemoRoleOption {
  role: UserRole;
  title: string;
  badgeLabel: string;
  summary: string;
  capabilities: readonly string[];
}

export const DEMO_ROLE_OPTIONS: readonly DemoRoleOption[] = [
  {
    role: 'admin',
    title: 'Admin',
    badgeLabel: 'Full sandbox access',
    summary:
      'Explore full workspace administration across all fictional support tickets.',
    capabilities: [
      'View all fictional demo tickets',
      'Create tickets and assign any requester or status',
      'Edit any ticket and delete demo records',
    ],
  },
  {
    role: 'agent',
    title: 'Agent',
    badgeLabel: 'Support queue access',
    summary:
      'Simulate a support agent managing ticket triage, status updates, and details.',
    capabilities: [
      'View all fictional demo tickets',
      'Create tickets and update status, priority, or requester',
      'Delete action disabled for this role',
    ],
  },
  {
    role: 'requester',
    title: 'Requester',
    badgeLabel: 'Self-service scope',
    summary:
      'Experience the isolated requester view scoped to your own submitted tickets.',
    capabilities: [
      `View only tickets submitted by ${DEMO_REQUESTER_NAME}`,
      'Create new requests with status set automatically to Open',
      'Edit only title, priority, and description on own tickets',
    ],
  },
] as const;

const INITIAL_DEMO_TICKETS: readonly DemoTicketRecord[] = [
  {
    id: 'DEMO-101',
    title: 'VPN client disconnects during remote sessions',
    requester: DEMO_REQUESTER_NAME,
    description:
      'Fictional demo record: Corporate VPN tunnel drops every 15 minutes when switching between Wi-Fi access points.',
    priority: TicketPriority.High,
    status: TicketStatus.InProgress,
    createdAt: '2026-11-24',
    updatedAt: '2026-11-28T14:20:00.000Z',
    ownerId: DEMO_REQUESTER_OWNER_ID,
  },
  {
    id: 'DEMO-102',
    title: 'Request access to Q4 analytics workspace',
    requester: DEMO_REQUESTER_NAME,
    description:
      'Fictional demo record: Need read-only dashboard access for the quarterly operations review deck.',
    priority: TicketPriority.Medium,
    status: TicketStatus.Open,
    createdAt: '2026-11-26',
    updatedAt: '2026-11-26T09:45:00.000Z',
    ownerId: DEMO_REQUESTER_OWNER_ID,
  },
  {
    id: 'DEMO-103',
    title: 'Conference room display adapter replacement',
    requester: 'Maya Patel',
    description:
      'Fictional demo record: USB-C to HDMI dongle in Room 4B flickers when presenting high-resolution slides.',
    priority: TicketPriority.Low,
    status: TicketStatus.Resolved,
    createdAt: '2026-11-20',
    updatedAt: '2026-11-22T16:10:00.000Z',
    ownerId: 'demo-other-maya',
  },
  {
    id: 'DEMO-104',
    title: 'SSO login timeout on staging portal',
    requester: 'Devon Brooks',
    description:
      'Fictional demo record: Team members receive a 504 timeout after completing SAML redirect on staging.',
    priority: TicketPriority.High,
    status: TicketStatus.Open,
    createdAt: '2026-11-29',
    updatedAt: '2026-11-29T11:05:00.000Z',
    ownerId: 'demo-other-devon',
  },
  {
    id: 'DEMO-105',
    title: 'Payroll PDF export formatting issue',
    requester: 'Elena Rostova',
    description:
      'Fictional demo record: Summary totals wrap onto a second page when exporting monthly CSV batches to PDF.',
    priority: TicketPriority.Medium,
    status: TicketStatus.InProgress,
    createdAt: '2026-11-25',
    updatedAt: '2026-11-27T13:30:00.000Z',
    ownerId: 'demo-other-elena',
  },
  {
    id: 'DEMO-106',
    title: 'New hire workstation setup checklist',
    requester: 'Samir Hassan',
    description:
      'Fictional demo record: Provision laptop encryption, password manager invite, and team repository permissions.',
    priority: TicketPriority.Low,
    status: TicketStatus.Resolved,
    createdAt: '2026-11-18',
    updatedAt: '2026-11-19T17:45:00.000Z',
    ownerId: 'demo-other-samir',
  },
];

export class DemoSandboxError extends Error {
  public readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = 'DemoSandboxError';
    this.code = code;
  }
}

export function isValidDemoRole(role: unknown): role is UserRole {
  return role === 'admin' || role === 'agent' || role === 'requester';
}

export function getDemoPermissions(
  role: UserRole | null | undefined
): TicketPermissions {
  if (!isValidDemoRole(role)) {
    return getTicketPermissions(null);
  }
  return getTicketPermissions(role);
}

/**
 * Display-only profile passed to existing Header and Sidebar UI components in
 * Live Demo mode. Strictly isolated from real user sessions and any backend.
 */
export function getDemoDisplayProfile(
  role: UserRole | null | undefined
): Pick<AuthenticatedUserProfile, 'displayName' | 'email'> | null {
  if (!isValidDemoRole(role)) {
    return null;
  }

  const labelByRole: Record<UserRole, string> = {
    admin: 'Demo Admin',
    agent: 'Demo Agent',
    requester: DEMO_REQUESTER_NAME,
  };

  return {
    email: 'Simulated role · Fictional data',
    displayName: labelByRole[role],
  };
}

export function createInitialDemoTickets(): DemoTicketRecord[] {
  return INITIAL_DEMO_TICKETS.map((ticket) => ({ ...ticket }));
}

function toPublicDemoTicket(record: DemoTicketRecord): Ticket {
  const { ownerId: _ownerId, ...ticket } = record;
  return { ...ticket };
}

function assertValidRole(role: unknown): UserRole {
  if (!isValidDemoRole(role)) {
    throw new DemoSandboxError(
      'Invalid simulated demo role.',
      'INVALID_DEMO_ROLE'
    );
  }
  return role;
}

function canAccessDemoRecord(role: UserRole, record: DemoTicketRecord): boolean {
  if (role === 'admin' || role === 'agent') {
    return true;
  }
  return record.ownerId === DEMO_REQUESTER_OWNER_ID;
}

export function listDemoTicketsForRole(
  records: readonly DemoTicketRecord[],
  role: UserRole | null | undefined
): Ticket[] {
  if (!isValidDemoRole(role)) {
    return [];
  }
  return records
    .filter((record) => canAccessDemoRecord(role, record))
    .map(toPublicDemoTicket);
}

export function createDemoTicketStore(
  initialRecords: readonly DemoTicketRecord[] = INITIAL_DEMO_TICKETS
) {
  let records: DemoTicketRecord[] = initialRecords.map((item) => ({ ...item }));
  let nextSequence = 107;

  function listTickets(role: UserRole | null | undefined): Ticket[] {
    const validRole = assertValidRole(role);
    return listDemoTicketsForRole(records, validRole);
  }

  function getTicketById(
    role: UserRole | null | undefined,
    id: string
  ): Ticket {
    const validRole = assertValidRole(role);
    const found = records.find((item) => item.id === id);
    if (!found || !canAccessDemoRecord(validRole, found)) {
      throw new DemoSandboxError('Demo ticket not found.', 'DEMO_NOT_FOUND');
    }
    return toPublicDemoTicket(found);
  }

  function createTicket(
    role: UserRole | null | undefined,
    values: TicketFormValues
  ): Ticket {
    const validRole = assertValidRole(role);
    const permissions = getDemoPermissions(validRole);
    if (!permissions.canCreateTicket) {
      throw new DemoSandboxError(
        'Simulated role cannot create tickets.',
        'DEMO_FORBIDDEN'
      );
    }

    const title = values.title.trim();
    const description = values.description.trim();
    if (title.length < 3 || description.length < 10) {
      throw new DemoSandboxError(
        'Ticket title and description must meet validation rules.',
        'DEMO_VALIDATION_ERROR'
      );
    }

    const isPrivileged =
      permissions.canEditRequester && permissions.canEditStatus;
    const requester = isPrivileged
      ? values.requester.trim()
      : DEMO_REQUESTER_NAME;
    if (requester.length < 2) {
      throw new DemoSandboxError(
        'Requester name must be at least 2 characters.',
        'DEMO_VALIDATION_ERROR'
      );
    }

    const nowIso = new Date().toISOString();
    const createdRecord: DemoTicketRecord = {
      id: `DEMO-${nextSequence}`,
      title,
      requester,
      description,
      priority: values.priority,
      status: isPrivileged ? values.status : TicketStatus.Open,
      createdAt: nowIso.slice(0, 10),
      updatedAt: nowIso,
      ownerId:
        validRole === 'requester'
          ? DEMO_REQUESTER_OWNER_ID
          : `demo-created-${validRole}`,
    };
    nextSequence += 1;
    records = [createdRecord, ...records];
    return toPublicDemoTicket(createdRecord);
  }

  function updateTicket(
    role: UserRole | null | undefined,
    id: string,
    values: Partial<TicketFormValues>
  ): Ticket {
    const validRole = assertValidRole(role);
    const permissions = getDemoPermissions(validRole);
    if (!permissions.canEditTicket) {
      throw new DemoSandboxError(
        'Simulated role cannot edit tickets.',
        'DEMO_FORBIDDEN'
      );
    }

    const index = records.findIndex((item) => item.id === id);
    if (index === -1 || !canAccessDemoRecord(validRole, records[index])) {
      throw new DemoSandboxError('Demo ticket not found.', 'DEMO_NOT_FOUND');
    }

    if (
      validRole === 'requester' &&
      ((values.status !== undefined &&
        values.status !== records[index].status) ||
        (values.requester !== undefined &&
          values.requester.trim() !== records[index].requester))
    ) {
      throw new DemoSandboxError(
        'Simulated requester cannot change ticket status or requester.',
        'DEMO_FORBIDDEN'
      );
    }

    const current = records[index];
    const nextTitle =
      values.title !== undefined ? values.title.trim() : current.title;
    const nextDescription =
      values.description !== undefined
        ? values.description.trim()
        : current.description;
    if (nextTitle.length < 3 || nextDescription.length < 10) {
      throw new DemoSandboxError(
        'Ticket title and description must meet validation rules.',
        'DEMO_VALIDATION_ERROR'
      );
    }

    const nextRequester =
      permissions.canEditRequester && values.requester !== undefined
        ? values.requester.trim()
        : current.requester;
    if (nextRequester.length < 2) {
      throw new DemoSandboxError(
        'Requester name must be at least 2 characters.',
        'DEMO_VALIDATION_ERROR'
      );
    }

    const updatedRecord: DemoTicketRecord = {
      ...current,
      title: nextTitle,
      description: nextDescription,
      priority: values.priority ?? current.priority,
      requester: nextRequester,
      status:
        permissions.canEditStatus && values.status !== undefined
          ? values.status
          : current.status,
      updatedAt: new Date().toISOString(),
    };

    records = records.map((item, idx) => (idx === index ? updatedRecord : item));
    return toPublicDemoTicket(updatedRecord);
  }

  function deleteTicket(
    role: UserRole | null | undefined,
    id: string
  ): { deleted: true; id: string } {
    const validRole = assertValidRole(role);
    const permissions = getDemoPermissions(validRole);
    if (!permissions.canDeleteTicket) {
      throw new DemoSandboxError(
        'Only the simulated Admin role can delete demo tickets.',
        'DEMO_FORBIDDEN'
      );
    }

    const exists = records.some((item) => item.id === id);
    if (!exists) {
      throw new DemoSandboxError('Demo ticket not found.', 'DEMO_NOT_FOUND');
    }

    records = records.filter((item) => item.id !== id);
    return { deleted: true, id };
  }

  function reset(): void {
    records = initialRecords.map((item) => ({ ...item }));
    nextSequence = 107;
  }

  function getSnapshot(): DemoTicketRecord[] {
    return records.map((item) => ({ ...item }));
  }

  return {
    listTickets,
    getTicketById,
    createTicket,
    updateTicket,
    deleteTicket,
    reset,
    getSnapshot,
  };
}
