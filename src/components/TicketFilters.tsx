import { Search, X } from 'lucide-react';
import {
  PriorityFilter,
  StatusFilter,
  TicketPriority,
  TicketStatus,
} from '../types/ticket';

interface TicketFiltersProps {
  searchQuery: string;
  searchPlaceholder?: string;
  onSearchChange: (value: string) => void;
  statusFilter: StatusFilter;
  onStatusFilterChange: (status: StatusFilter) => void;
  priorityFilter: PriorityFilter;
  onPriorityFilterChange: (priority: PriorityFilter) => void;
  filteredCount: number;
  totalCount: number;
  onResetFilters: () => void;
}

const STATUS_OPTIONS: StatusFilter[] = [
  'All',
  TicketStatus.Open,
  TicketStatus.InProgress,
  TicketStatus.Resolved,
];

export function TicketFilters({
  searchQuery,
  searchPlaceholder = 'Search by title or requester...',
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  filteredCount,
  totalCount,
  onResetFilters,
}: TicketFiltersProps) {
  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'All' ||
    priorityFilter !== 'All';

  return (
    <div className="space-y-3">
      {/* Mobile-only search input (on md+ search lives in the sticky Header to avoid duplication) */}
      <div className="relative md:hidden">
        <label htmlFor="ticket-mobile-search" className="sr-only">
          {searchPlaceholder}
        </label>
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          id="ticket-mobile-search"
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder}
          className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div
          role="group"
          aria-label="Filter by status"
          className="grid grid-cols-4 gap-1 rounded-lg border border-slate-200 bg-slate-100/80 p-1 md:inline-flex md:w-auto"
        >
          {STATUS_OPTIONS.map((status) => {
            const isActive = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => onStatusFilterChange(status)}
                aria-pressed={isActive}
                className={`min-h-[36px] rounded-md px-2 py-1.5 text-center text-xs font-medium transition-colors whitespace-nowrap md:px-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {status}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 md:justify-end">
          <div className="flex items-center gap-2">
            <label
              htmlFor="priority-filter"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Priority
            </label>
            <select
              id="priority-filter"
              value={priorityFilter}
              onChange={(e) =>
                onPriorityFilterChange(e.target.value as PriorityFilter)
              }
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <option value="All">All Priorities</option>
              <option value={TicketPriority.High}>High</option>
              <option value={TicketPriority.Medium}>Medium</option>
              <option value={TicketPriority.Low}>Low</option>
            </select>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span className="tabular-nums whitespace-nowrap">
              {filteredCount} of {totalCount}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="font-medium text-blue-600 hover:text-blue-700 hover:underline whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
