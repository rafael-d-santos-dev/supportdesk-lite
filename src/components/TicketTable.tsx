import { AlertCircle, Inbox, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Ticket } from '../types/ticket';
import {
  TicketPriorityLabel,
  TicketStatusLabel,
} from './TicketStatusDisplay';

interface TicketTableProps {
  tickets: Ticket[];
  totalTicketCount: number;
  isLoading?: boolean;
  loadError?: string | null;
  canDeleteTickets?: boolean;
  onRetry?: () => void;
  onEditTicket: (ticket: Ticket) => void;
  onDeleteTicket: (ticket: Ticket) => void;
  onResetFilters: () => void;
  onOpenNewTicket: () => void;
}

export function TicketTable({
  tickets,
  totalTicketCount,
  isLoading = false,
  loadError = null,
  canDeleteTickets = false,
  onRetry,
  onEditTicket,
  onDeleteTicket,
  onResetFilters,
  onOpenNewTicket,
}: TicketTableProps) {
  if (isLoading) {
    return (
      <>
        <div
          aria-busy="true"
          aria-label="Loading tickets"
          className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white md:block"
        >
          <div className="divide-y divide-slate-200/75">
            {[0, 1, 2, 3, 4, 5].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-4 px-5 py-4 animate-pulse"
              >
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-48 rounded bg-slate-200" />
                  <div className="h-3 w-80 max-w-full rounded bg-slate-100" />
                </div>
                <div className="h-4 w-24 rounded bg-slate-100" />
                <div className="h-4 w-16 rounded bg-slate-100" />
                <div className="h-4 w-20 rounded bg-slate-100" />
                <div className="h-4 w-20 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        </div>

        <div
          aria-busy="true"
          aria-label="Loading tickets"
          className="space-y-3 md:hidden"
        >
          {[0, 1, 2].map((card) => (
            <div
              key={card}
              className="rounded-xl border border-slate-200 bg-white p-4 animate-pulse space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="h-3 w-28 rounded bg-slate-200" />
                <div className="h-3 w-16 rounded bg-slate-200" />
              </div>
              <div className="h-4 w-3/4 rounded bg-slate-200" />
              <div className="h-3 w-full rounded bg-slate-100" />
            </div>
          ))}
        </div>
      </>
    );
  }

  if (loadError) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center justify-center rounded-xl border border-rose-200 bg-white px-6 py-14 text-center"
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
          <AlertCircle className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="mt-4 font-display text-base font-semibold text-slate-900">
          Unable to load tickets
        </h3>
        <p className="mt-1 max-w-sm text-sm text-slate-600">{loadError}</p>
        {onRetry && (
          <div className="mt-5">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Try again</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  if (tickets.length === 0) {
    const isFilteredEmpty = totalTicketCount > 0;
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
          <Inbox className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="mt-4 font-display text-base font-semibold text-slate-900">
          {isFilteredEmpty ? 'No matching tickets' : 'No tickets yet'}
        </h3>
        <p className="mt-1 max-w-sm text-sm text-slate-500">
          {isFilteredEmpty
            ? 'Adjust your search or filters to view other tickets.'
            : 'Create your first support ticket to get started.'}
        </p>
        <div className="mt-5">
          {isFilteredEmpty ? (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Reset filters
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenNewTicket}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create First Ticket</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Desktop & Tablet Table (no horizontal scroll at 768px or desktop) */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white md:block">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
              <th
                scope="col"
                className="hidden py-3 pl-5 pr-3 whitespace-nowrap xl:table-cell"
              >
                ID
              </th>
              <th scope="col" className="py-3 pl-5 pr-3 xl:pl-3">
                Ticket
              </th>
              <th scope="col" className="px-3 py-3 whitespace-nowrap">
                Requester
              </th>
              <th scope="col" className="px-3 py-3 whitespace-nowrap">
                Priority
              </th>
              <th scope="col" className="px-3 py-3 whitespace-nowrap">
                Status
              </th>
              <th
                scope="col"
                className="hidden px-3 py-3 whitespace-nowrap lg:table-cell"
              >
                Created
              </th>
              <th
                scope="col"
                className="py-3 pl-3 pr-5 text-right whitespace-nowrap"
              >
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/75 text-sm">
            {tickets.map((ticket) => (
              <tr
                key={ticket.id}
                className="transition-colors hover:bg-slate-50/80"
              >
                <td className="hidden py-4 pl-5 pr-3 align-top font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap xl:table-cell">
                  {ticket.id}
                </td>
                <td className="py-4 pl-5 pr-3 align-top xl:pl-3">
                  <button
                    type="button"
                    onClick={() => onEditTicket(ticket)}
                    className="text-left font-medium text-slate-900 hover:text-blue-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                  >
                    {ticket.title}
                  </button>
                  <p className="mt-0.5 line-clamp-1 max-w-md text-xs text-slate-500">
                    <span className="font-mono tabular-nums text-slate-400 xl:hidden">
                      {ticket.id} ·{' '}
                    </span>
                    {ticket.description}
                  </p>
                </td>
                <td className="px-3 py-4 align-top text-slate-700 whitespace-nowrap">
                  {ticket.requester}
                </td>
                <td className="px-3 py-4 align-top whitespace-nowrap">
                  <TicketPriorityLabel priority={ticket.priority} />
                </td>
                <td className="px-3 py-4 align-top whitespace-nowrap">
                  <TicketStatusLabel status={ticket.status} />
                </td>
                <td className="hidden px-3 py-4 align-top font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap lg:table-cell">
                  {ticket.createdAt}
                </td>
                <td className="py-3.5 pl-3 pr-5 align-top text-right whitespace-nowrap">
                  <div className="inline-flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => onEditTicket(ticket)}
                      title={`Edit ${ticket.id}`}
                      aria-label={`Edit ticket ${ticket.id}: ${ticket.title}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    {canDeleteTickets && (
                      <button
                        type="button"
                        onClick={() => onDeleteTicket(ticket)}
                        title={`Delete ${ticket.id}`}
                        aria-label={`Delete ticket ${ticket.id}: ${ticket.title}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Card Layout (< 768px) */}
      <div className="space-y-3 md:hidden" aria-label="Ticket cards">
        {tickets.map((ticket) => (
          <article
            key={ticket.id}
            className="rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-mono tabular-nums">
                {ticket.id} · {ticket.createdAt}
              </span>
              <TicketStatusLabel status={ticket.status} />
            </div>

            <h3 className="mt-2 font-display text-[15px] font-semibold leading-snug text-slate-900">
              <button
                type="button"
                onClick={() => onEditTicket(ticket)}
                className="text-left hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
              >
                {ticket.title}
              </button>
            </h3>

            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-slate-600">
              {ticket.description}
            </p>

            <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
              <div className="flex min-w-0 items-center gap-2 text-xs text-slate-600">
                <span className="truncate font-medium text-slate-800">
                  {ticket.requester}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <TicketPriorityLabel priority={ticket.priority} />
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => onEditTicket(ticket)}
                  aria-label={`Edit ticket ${ticket.id}: ${ticket.title}`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Edit</span>
                </button>
                {canDeleteTickets && (
                  <button
                    type="button"
                    onClick={() => onDeleteTicket(ticket)}
                    aria-label={`Delete ticket ${ticket.id}: ${ticket.title}`}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
