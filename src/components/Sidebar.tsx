import { useEffect } from 'react';
import {
  LayoutDashboard,
  LogOut,
  Settings,
  Ticket as TicketIcon,
  X,
} from 'lucide-react';
import type { AuthenticatedUserProfile } from '../types/auth';
import { NavPage } from '../types/ticket';
import { BrandLogo } from './BrandLogo';

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  ticketCount: number;
  user: Pick<AuthenticatedUserProfile, 'displayName' | 'email'> | null;
  roleLabel: string;
  canViewAllTickets: boolean;
  isSigningOut: boolean;
  signOutLabel?: string;
  onSignOut: () => void | Promise<void>;
}

interface NavItem {
  id: NavPage;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'tickets', label: 'Tickets', icon: TicketIcon },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activePage,
  onNavigate,
  isMobileOpen,
  onCloseMobile,
  ticketCount,
  user,
  roleLabel,
  canViewAllTickets,
  isSigningOut,
  signOutLabel = 'Sign out',
  onSignOut,
}: SidebarProps) {
  useEffect(() => {
    if (!isMobileOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  const handleSelect = (page: NavPage) => {
    onNavigate(page);
    onCloseMobile();
  };

  const navItems = NAV_ITEMS.map((item) =>
    item.id === 'tickets' && !canViewAllTickets
      ? { ...item, label: 'My Tickets' }
      : item
  );

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0B1426] text-slate-200">
      <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-5">
        <a
          href="#dashboard"
          onClick={(e) => {
            e.preventDefault();
            handleSelect('dashboard');
          }}
          aria-label="SupportDesk Lite home"
          className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <BrandLogo variant="full" theme="dark" size="md" />
        </a>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Main navigation" className="flex-1 space-y-1 px-3 py-5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full min-h-[44px] items-center justify-between rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                isActive
                  ? 'bg-blue-600/20 text-white'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4.5 w-4.5 shrink-0 ${
                    isActive ? 'text-blue-400' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </span>
              {item.id === 'tickets' && (
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  {ticketCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="space-y-3 border-t border-slate-800/80 px-5 py-4">
        {user && (
          <div className="space-y-1">
            <p className="truncate text-xs font-medium text-white">
              {user.displayName?.trim() || user.email}
            </p>
            <p className="truncate text-[11px] text-slate-400">
              {roleLabel} · {user.email}
            </p>
          </div>
        )}
        <p className="text-xs leading-relaxed text-slate-400">
          {canViewAllTickets
            ? 'Showing all workspace support tickets.'
            : 'Showing only your submitted support tickets.'}
        </p>
        {user && (
          <button
            type="button"
            disabled={isSigningOut}
            onClick={() => void onSignOut()}
            className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-60 lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isSigningOut ? 'Signing out...' : signOutLabel}</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 lg:border-r lg:border-slate-800">
        {sidebarContent}
      </aside>

      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-full w-72 max-w-[85vw] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
