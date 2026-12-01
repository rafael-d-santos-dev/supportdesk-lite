import { StatusFilter, TicketStatus } from '../types/ticket';

interface SummaryCardsProps {
  total: number;
  open: number;
  inProgress: number;
  resolved: number;
  activeStatusFilter: StatusFilter;
  onSelectStatusFilter: (status: StatusFilter) => void;
  totalLabel?: string;
  ariaLabel?: string;
}

interface StatCardConfig {
  label: string;
  value: number;
  filterValue: StatusFilter;
  accentText: string;
}

export function SummaryCards({
  total,
  open,
  inProgress,
  resolved,
  activeStatusFilter,
  onSelectStatusFilter,
  totalLabel = 'Total Tickets',
  ariaLabel = 'Ticket summary statistics',
}: SummaryCardsProps) {
  const cards: StatCardConfig[] = [
    {
      label: totalLabel,
      value: total,
      filterValue: 'All',
      accentText: 'text-slate-900',
    },
    {
      label: 'Open',
      value: open,
      filterValue: TicketStatus.Open,
      accentText: 'text-blue-700',
    },
    {
      label: 'In Progress',
      value: inProgress,
      filterValue: TicketStatus.InProgress,
      accentText: 'text-amber-700',
    },
    {
      label: 'Resolved',
      value: resolved,
      filterValue: TicketStatus.Resolved,
      accentText: 'text-emerald-700',
    },
  ];

  const handleCardClick = (filterValue: StatusFilter) => {
    if (filterValue !== 'All' && activeStatusFilter === filterValue) {
      onSelectStatusFilter('All');
      return;
    }
    onSelectStatusFilter(filterValue);
  };

  return (
    <section aria-label={ariaLabel}>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
        {cards.map((card) => {
          const isSelected = activeStatusFilter === card.filterValue;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => handleCardClick(card.filterValue)}
              aria-pressed={isSelected}
              className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors sm:p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isSelected
                  ? 'border-blue-600 bg-blue-50/35'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <span className="text-xs font-medium text-slate-600 sm:text-sm">
                {card.label}
              </span>
              <span
                className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums sm:mt-3 sm:text-3xl ${card.accentText}`}
              >
                {card.value}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
