import type { AuthenticatedUserProfile, UserRole } from '../types/auth';
import type {
  CreateTicketRequestPayload,
  TicketFormValues,
} from '../types/ticket';

export interface TicketPermissions {
  role: UserRole | null;
  canListAllTickets: boolean;
  canViewAllTickets: boolean;
  canCreateTicket: boolean;
  canEditTicket: boolean;
  canEditStatus: boolean;
  canEditRequester: boolean;
  canDeleteTicket: boolean;
  requiresManualRequesterOnCreate: boolean;
  requiresManualStatusOnCreate: boolean;
}

const NO_PERMISSIONS: TicketPermissions = {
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
};

const ROLE_PERMISSIONS: Record<UserRole, TicketPermissions> = {
  admin: {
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
  },
  agent: {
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
  },
  requester: {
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
  },
};

export function getTicketPermissions(
  role: UserRole | null | undefined
): TicketPermissions {
  if (!role || !(role in ROLE_PERMISSIONS)) {
    return NO_PERMISSIONS;
  }
  return ROLE_PERMISSIONS[role];
}

export function getRoleDisplayLabel(
  role: UserRole | null | undefined
): string {
  switch (role) {
    case 'admin':
      return 'Admin';
    case 'agent':
      return 'Support Agent';
    case 'requester':
      return 'Requester';
    default:
      return 'Guest';
  }
}

export function deriveProfileRequesterLabel(
  user: Pick<AuthenticatedUserProfile, 'id' | 'displayName' | 'email'> | null
): string {
  if (!user) return '';
  const displayName = user.displayName?.trim() ?? '';
  if (displayName.length >= 2) {
    return displayName.slice(0, 120);
  }
  const emailLocal = user.email.split('@')[0]?.trim() ?? '';
  if (emailLocal.length >= 2) {
    return emailLocal.slice(0, 120);
  }
  return `User #${user.id}`;
}

export function buildCreateTicketPayload(
  role: UserRole | null | undefined,
  values: TicketFormValues
): CreateTicketRequestPayload {
  const permissions = getTicketPermissions(role);

  if (permissions.canEditRequester && permissions.canEditStatus) {
    return {
      title: values.title.trim(),
      requester: values.requester.trim(),
      description: values.description.trim(),
      priority: values.priority,
      status: values.status,
    };
  }

  return {
    title: values.title.trim(),
    description: values.description.trim(),
    priority: values.priority,
  };
}

export function buildUpdateTicketPayload(
  role: UserRole | null | undefined,
  values: TicketFormValues
): Partial<TicketFormValues> {
  const permissions = getTicketPermissions(role);

  if (permissions.canEditRequester && permissions.canEditStatus) {
    return {
      title: values.title.trim(),
      requester: values.requester.trim(),
      description: values.description.trim(),
      priority: values.priority,
      status: values.status,
    };
  }

  return {
    title: values.title.trim(),
    description: values.description.trim(),
    priority: values.priority,
  };
}
