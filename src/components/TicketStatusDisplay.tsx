import {
  AlertCircle,
  ArrowDown,
  CheckCircle2,
  CircleDot,
  Clock,
  Minus,
} from 'lucide-react';
import { TicketPriority, TicketStatus } from '../types/ticket';

export function TicketStatusLabel({ status }: { status: TicketStatus }) {
  switch (status) {
    case TicketStatus.Open:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap">
          <CircleDot className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Open</span>
        </span>
      );
    case TicketStatus.InProgress:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>In Progress</span>
        </span>
      );
    case TicketStatus.Resolved:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Resolved</span>
        </span>
      );
  }
}

export function TicketPriorityLabel({ priority }: { priority: TicketPriority }) {
  switch (priority) {
    case TicketPriority.High:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>High</span>
        </span>
      );
    case TicketPriority.Medium:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Minus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Medium</span>
        </span>
      );
    case TicketPriority.Low:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Low</span>
        </span>
      );
  }
}
