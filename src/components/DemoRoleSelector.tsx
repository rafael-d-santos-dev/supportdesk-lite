import { ArrowLeft, ArrowRight, Check, ShieldAlert } from 'lucide-react';
import { DEMO_ROLE_OPTIONS } from '../demo/demoTickets';
import type { UserRole } from '../types/auth';
import { BrandLogo } from './BrandLogo';

interface DemoRoleSelectorProps {
  onSelectRole: (role: UserRole) => void;
  onBackToLogin: () => void;
}

export function DemoRoleSelector({
  onSelectRole,
  onBackToLogin,
}: DemoRoleSelectorProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-8 text-slate-900 sm:px-6">
      <main className="w-full max-w-4xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <BrandLogo variant="full" theme="light" size="md" />
          </div>

          <button
            type="button"
            onClick={onBackToLogin}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 self-start rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Back to Sign In</span>
          </button>
        </div>

        <section
          aria-labelledby="demo-role-heading"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8"
        >
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-medium tracking-wide text-blue-700">
              LIVE DEMO
            </p>
            <h1
              id="demo-role-heading"
              className="mt-2 font-display text-2xl font-semibold tracking-tight text-slate-900"
            >
              Choose a Simulated Role
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Select a role below to explore SupportDesk Lite without signing in
              with Google. You can switch between simulated roles at any time
              inside the sandbox.
            </p>
          </div>

          <div
            role="note"
            className="mt-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600"
          >
            <ShieldAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-slate-500"
              aria-hidden="true"
            />
            <p>
              <span className="font-medium text-slate-800">
                Frontend-only demonstration:
              </span>{' '}
              Simulated roles do not represent real authenticated accounts or
              provide backend security. All records are fictional, stay in
              browser memory only, and reset when you exit the demo or reload
              the page.
            </p>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
            {DEMO_ROLE_OPTIONS.map((option) => (
              <div
                key={option.role}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold text-slate-900">
                      {option.title}
                    </h2>
                    <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
                      {option.badgeLabel}
                    </span>
                  </div>

                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {option.summary}
                  </p>

                  <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
                    {option.capabilities.map((capability) => (
                      <li key={capability} className="flex items-start gap-2">
                        <Check
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600"
                          aria-hidden="true"
                        />
                        <span>{capability}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectRole(option.role)}
                  className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 active:bg-blue-800 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  <span>Enter as {option.title}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
