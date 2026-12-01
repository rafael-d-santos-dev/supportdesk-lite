export enum TicketPriority {
  High = 'High',
  Medium = 'Medium',
  Low = 'Low',
}

export enum TicketStatus {
  Open = 'Open',
  InProgress = 'In Progress',
  Resolved = 'Resolved',
}

export type NavPage = 'dashboard' | 'tickets' | 'settings';

export type StatusFilter = 'All' | TicketStatus;
export type PriorityFilter = 'All' | TicketPriority;

export interface Ticket {
  id: string;
  title: string;
  requester: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface TicketFormValues {
  title: string;
  requester: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
}

export interface CreateTicketRequestPayload {
  title: string;
  description: string;
  priority: TicketPriority;
  requester?: string;
  status?: TicketStatus;
}

export interface TicketFormErrors {
  title?: string;
  requester?: string;
  description?: string;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'info' | 'danger';
}
