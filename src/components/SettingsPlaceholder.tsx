import { Info } from 'lucide-react';

interface SettingsPlaceholderProps {
  onBackToDashboard: () => void;
  isDemoMode?: boolean;
}

const PREVIEW_ROWS = [
  {
    label: 'Workspace Name',
    value: 'SupportDesk Lite',
    detail: 'Display name shown across the navigation sidebar and page headers.',
  },
  {
    label: 'Data Storage',
    value: 'Persistent server database',
    detail: 'Support tickets are stored and updated via the backend REST API.',
  },
  {
    label: 'Default Ticket Priority',
    value: 'Medium',
    detail: 'Pre-selected priority level when opening the New Ticket modal.',
  },
  {
    label: 'Email Notifications',
    value: 'Not connected',
    detail: 'External mail delivery is not configured in this version.',
  },
];

export function SettingsPlaceholder({
  onBackToDashboard,
  isDemoMode = false,
}: SettingsPlaceholderProps) {
  const rows = isDemoMode
    ? PREVIEW_ROWS.map((row) =>
        row.label === 'Data Storage'
          ? {
              ...row,
              value: 'In-memory demo sandbox only',
              detail:
                'Fictional demo tickets stay in browser memory and reset on exit or reload.',
            }
          : row
      )
    : PREVIEW_ROWS;

  return (
    <section aria-labelledby="settings-heading" className="max-w-3xl space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-sm text-blue-950">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
        <div>
          <p className="font-medium text-slate-900">
            {isDemoMode ? 'Live Demo sandbox settings' : 'Visual placeholder only'}
          </p>
          <p className="mt-1 text-slate-600">
            {isDemoMode
              ? 'You are exploring the frontend-only Live Demo. All records are fictional, stored only in browser memory, and reset when the demo ends.'
              : 'Workspace settings are read-only in this version. Ticket records persist in the database, while workspace settings cannot be modified from this screen.'}
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2
            id="settings-heading"
            className="font-display text-base font-semibold text-slate-900"
          >
            Workspace Configuration Preview
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Overview of the current workspace defaults.
          </p>
        </div>

        <dl className="divide-y divide-slate-200/80">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex flex-col gap-1 px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
            >
              <div>
                <dt className="text-sm font-medium text-slate-900">
                  {row.label}
                </dt>
                <dd className="mt-0.5 text-xs text-slate-500">{row.detail}</dd>
              </div>
              <dd className="text-sm font-medium text-slate-700 sm:text-right whitespace-nowrap">
                {row.value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50/70 px-6 py-4">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    </section>
  );
}
