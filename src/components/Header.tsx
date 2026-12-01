import { LogOut, Menu, Plus, Search, X } from 'lucide-react';
import type { AuthenticatedUserProfile } from '../types/auth';
import { NavPage } from '../types/ticket';
import { BrandLogo } from './BrandLogo';

interface HeaderProps {
  activePage: NavPage;
  pageTitle?: string;
  searchQuery: string;
  searchPlaceholder?: string;
  onSearchChange: (value: string) => void;
  onOpenNewTicket: () => void;
  onOpenMobileMenu: () => void;
  user: Pick<AuthenticatedUserProfile, 'displayName' | 'email'> | null;
  roleLabel: string;
  isSigningOut: boolean;
  signOutLabel?: string;
  onSignOut: () => void | Promise<void>;
}

const PAGE_TITLES: Record<NavPage, string> = {
  dashboard: 'Dashboard',
  tickets: 'Tickets',
  settings: 'Settings',
};

export function Header({
  activePage,
  pageTitle,
  searchQuery,
  searchPlaceholder = 'Search title or requester...',
  onSearchChange,
  onOpenNewTicket,
  onOpenMobileMenu,
  user,
  roleLabel,
  isSigningOut,
  signOutLabel = 'Sign out',
  onSignOut,
}: HeaderProps) {
  const userLabel = user?.displayName?.trim() || user?.email || '';
  const resolvedPageTitle = pageTitle ?? PAGE_TITLES[activePage];

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
      <div className="flex h-16 items-center justify-between gap-2 sm:gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <BrandLogo
            variant="symbol"
            theme="light"
            size="sm"
            className="lg:hidden"
          />
          <h1 className="truncate font-display text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">
            {resolvedPageTitle}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <div className="relative hidden md:block md:w-56 lg:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50/80 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenNewTicket}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 active:bg-blue-800 whitespace-nowrap sm:gap-2 sm:px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New Ticket</span>
          </button>

          {user && (
            <div className="flex items-center gap-2 border-l border-slate-200 pl-2 sm:pl-3">
              <div className="hidden text-right sm:block">
                <p
                  className="max-w-[160px] truncate text-xs font-medium text-slate-900"
                  title={user.email}
                >
                  {userLabel}
                </p>
                <p className="text-[11px] text-slate-500">{roleLabel}</p>
              </div>

                <button
                type="button"
                disabled={isSigningOut}
                onClick={() => void onSignOut()}
                aria-label={signOutLabel}
                title={isSigningOut ? 'Signing out...' : signOutLabel}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline">
                  {isSigningOut ? 'Signing out...' : signOutLabel}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
