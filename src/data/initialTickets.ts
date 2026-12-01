import { Ticket, TicketPriority, TicketStatus } from '../types/ticket';

export const INITIAL_TICKETS: Ticket[] = [
  {
    id: 'TCK-1001',
    title: 'Login issue',
    requester: 'Alex Morgan',
    priority: TicketPriority.High,
    status: TicketStatus.Open,
    createdAt: '2026-11-20',
    description:
      'Unable to sign in to the employee portal after the SSO certificate update. Browser displays an invalid session redirect error.',
  },
  {
    id: 'TCK-1002',
    title: 'Unable to reset password',
    requester: 'Sarah Chen',
    priority: TicketPriority.Medium,
    status: TicketStatus.Open,
    createdAt: '2026-11-21',
    description:
      'Password reset verification link expires immediately upon opening, preventing recovery on corporate email.',
  },
  {
    id: 'TCK-1003',
    title: 'Software installation request',
    requester: 'James Wilson',
    priority: TicketPriority.Low,
    status: TicketStatus.InProgress,
    createdAt: '2026-11-22',
    description:
      'Requesting license provisioning and managed installation for Figma Desktop and Notion on workstation LT-409.',
  },
  {
    id: 'TCK-1004',
    title: 'Email synchronization problem',
    requester: 'Emily Davis',
    priority: TicketPriority.High,
    status: TicketStatus.Open,
    createdAt: '2026-11-23',
    description:
      'Incoming messages in the desktop mail client are delayed by 45+ minutes compared to webmail.',
  },
  {
    id: 'TCK-1005',
    title: 'Printer connection issue',
    requester: 'Michael Brown',
    priority: TicketPriority.Medium,
    status: TicketStatus.Resolved,
    createdAt: '2026-11-24',
    description:
      'Third-floor network printer HP LaserJet M507 appears offline on macOS workstations following Wi-Fi profile update.',
  },
  {
    id: 'TCK-1006',
    title: 'VPN configuration request',
    requester: 'Olivia Taylor',
    priority: TicketPriority.Low,
    status: TicketStatus.Resolved,
    createdAt: '2026-11-25',
    description:
      'Need WireGuard VPN client profile and split-tunneling setup guide ahead of upcoming remote travel.',
  },
];
