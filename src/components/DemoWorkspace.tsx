import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import { useDemo } from '../contexts/DemoContext';
import {
  DEMO_REQUESTER_NAME,
  DEMO_ROLE_OPTIONS,
  getDemoDisplayProfile,
  getDemoPermissions,
} from '../demo/demoTickets';
import {
  buildCreateTicketPayload,
  buildUpdateTicketPayload,
  getRoleDisplayLabel,
} from '../lib/permissions';
import type { UserRole } from '../types/auth';
import {
  NavPage,
  PriorityFilter,
  StatusFilter,
  Ticket,
  TicketFormValues,
  TicketStatus,
  ToastMessage,
} from '../types/ticket';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { Header } from './Header';
import { SettingsPlaceholder } from './SettingsPlaceholder';
import { Sidebar } from './Sidebar';
import { SummaryCards } from './SummaryCards';
import { TicketFilters } from './TicketFilters';
import { TicketModal } from './TicketModal';
import { TicketTable } from './TicketTable';
import { Toast } from './Toast';

export function DemoWorkspace() {
  const {
    selectedRole,
    tickets,
    switchRole,
    exitDemo,
    createDemoTicket,
    updateDemoTicket,
    deleteDemoTicket,
  } = useDemo();

  const permissions = useMemo(
    () => getDemoPermissions(selectedRole),
    [selectedRole]
  );
  const roleLabel = getRoleDisplayLabel(selectedRole);
  const demoProfile = useMemo(
    () => getDemoDisplayProfile(selectedRole),
    [selectedRole]
  );
  const defaultRequesterName =
    selectedRole === 'requester' ? DEMO_REQUESTER_NAME : '';

  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('All');

  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<Ticket | null>(null);
  const [ticketModalError, setTicketModalError] = useState<string | null>(null);

  const [ticketPendingDelete, setTicketPendingDelete] = useState<Ticket | null>(
    null
  );

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'success') => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), text, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 3600);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!permissions.canDeleteTicket) {
      setTicketPendingDelete(null);
    }
  }, [permissions.canDeleteTicket]);

  const handleSwitchRole = useCallback(
    (role: UserRole) => {
      if (role === selectedRole) return;
      setIsTicketModalOpen(false);
      setEditingTicket(null);
      setTicketModalError(null);
      setTicketPendingDelete(null);
      switchRole(role);
      showToast(
        `Switched simulated role to ${getRoleDisplayLabel(role)}.`,
        'info'
      );
    },
    [selectedRole, switchRole, showToast]
  );

  const summary = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let resolved = 0;

    for (const ticket of tickets) {
      if (ticket.status === TicketStatus.Open) open += 1;
      else if (ticket.status === TicketStatus.InProgress) inProgress += 1;
      else if (ticket.status === TicketStatus.Resolved) resolved += 1;
    }

    return {
      total: tickets.length,
      open,
      inProgress,
      resolved,
    };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return tickets.filter((ticket) => {
      if (statusFilter !== 'All' && ticket.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== 'All' && ticket.priority !== priorityFilter) {
        return false;
      }
      if (normalizedQuery) {
        const matchesTitle = ticket.title
          .toLowerCase()
          .includes(normalizedQuery);
        const matchesRequester = ticket.requester
          .toLowerCase()
          .includes(normalizedQuery);
        return matchesTitle || matchesRequester;
      }
      return true;
    });
  }, [tickets, searchQuery, statusFilter, priorityFilter]);

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchQuery(value);
      if (activePage === 'settings' && value.trim() !== '') {
        setActivePage('tickets');
      }
    },
    [activePage]
  );

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setStatusFilter('All');
    setPriorityFilter('All');
  }, []);

  const handleOpenNewTicket = useCallback(() => {
    if (!permissions.canCreateTicket) return;
    setEditingTicket(null);
    setTicketModalError(null);
    setIsTicketModalOpen(true);
  }, [permissions.canCreateTicket]);

  const handleOpenEditTicket = useCallback(
    (ticket: Ticket) => {
      if (!permissions.canEditTicket) return;
      setEditingTicket(ticket);
      setTicketModalError(null);
      setIsTicketModalOpen(true);
    },
    [permissions.canEditTicket]
  );

  const handleCloseTicketModal = useCallback(() => {
    setIsTicketModalOpen(false);
    setEditingTicket(null);
    setTicketModalError(null);
  }, []);

  const handleSubmitTicket = useCallback(
    (values: TicketFormValues) => {
      if (editingTicket && !permissions.canEditTicket) return;
      if (!editingTicket && !permissions.canCreateTicket) return;

      try {
        if (editingTicket) {
          const payload = buildUpdateTicketPayload(selectedRole, values);
          const updated = updateDemoTicket(editingTicket.id, payload);
          setIsTicketModalOpen(false);
          setEditingTicket(null);
          showToast(`Demo ticket ${updated.id} updated in memory.`, 'success');
        } else {
          const payload = buildCreateTicketPayload(selectedRole, values);
          const created = createDemoTicket({
            title: payload.title,
            description: payload.description,
            priority: payload.priority,
            requester: payload.requester ?? defaultRequesterName,
            status: payload.status ?? TicketStatus.Open,
          });
          setIsTicketModalOpen(false);
          setEditingTicket(null);
          showToast(`Demo ticket ${created.id} created in memory.`, 'success');
        }
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to update demo ticket.';
        setTicketModalError(message);
        showToast(message, 'danger');
      }
    },
    [
      createDemoTicket,
      defaultRequesterName,
      editingTicket,
      permissions.canCreateTicket,
      permissions.canEditTicket,
      selectedRole,
      showToast,
      updateDemoTicket,
    ]
  );

  const handleRequestDeleteTicket = useCallback(
    (ticket: Ticket) => {
      if (!permissions.canDeleteTicket) return;
      setTicketPendingDelete(ticket);
    },
    [permissions.canDeleteTicket]
  );

  const handleCancelDelete = useCallback(() => {
    setTicketPendingDelete(null);
  }, []);

  const handleConfirmDelete = useCallback(
    (ticket: Ticket) => {
      if (!permissions.canDeleteTicket) return;
      try {
        deleteDemoTicket(ticket.id);
        setTicketPendingDelete(null);
        showToast(`Demo ticket ${ticket.id} deleted from memory.`, 'danger');
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to delete demo ticket.';
        showToast(message, 'danger');
      }
    },
    [deleteDemoTicket, permissions.canDeleteTicket, showToast]
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        ticketCount={tickets.length}
        user={demoProfile}
        roleLabel={`Simulated ${roleLabel}`}
        canViewAllTickets={permissions.canViewAllTickets}
        isSigningOut={false}
        signOutLabel="Exit Demo"
        onSignOut={exitDemo}
      />

      <div className="flex min-h-screen flex-col lg:pl-64">
        <Header
          activePage={activePage}
          pageTitle={
            activePage === 'tickets' && !permissions.canViewAllTickets
              ? 'My Tickets'
              : undefined
          }
          searchQuery={searchQuery}
          searchPlaceholder={
            permissions.canViewAllTickets
              ? 'Search title or requester...'
              : 'Search my tickets...'
          }
          onSearchChange={handleSearchChange}
          onOpenNewTicket={handleOpenNewTicket}
          onOpenMobileMenu={() => setIsMobileSidebarOpen(true)}
          user={demoProfile}
          roleLabel={`Simulated ${roleLabel}`}
          isSigningOut={false}
          signOutLabel="Exit Demo"
          onSignOut={exitDemo}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
          <section
            aria-label="Live Demo controls"
            className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-slate-900"
          >
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-semibold tracking-wide text-blue-700">
                    LIVE DEMO
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-medium text-slate-800">
                    Simulated Role: {roleLabel}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600">
                  All records are fictional and stored in browser memory only.
                  Changes are temporary and will be reset when the demo session
                  ends or the page reloads.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div
                  role="group"
                  aria-label="Switch simulated role"
                  className="inline-flex rounded-lg border border-blue-200 bg-white p-1"
                >
                  {DEMO_ROLE_OPTIONS.map((option) => {
                    const isActive = selectedRole === option.role;
                    return (
                      <button
                        key={option.role}
                        type="button"
                        onClick={() => handleSwitchRole(option.role)}
                        aria-pressed={isActive}
                        className={`min-h-[36px] rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap sm:px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        {option.title}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={exitDemo}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Exit Demo</span>
                </button>
              </div>
            </div>
          </section>

          {activePage === 'settings' ? (
            <SettingsPlaceholder
              isDemoMode
              onBackToDashboard={() => setActivePage('dashboard')}
            />
          ) : (
            <>
              {activePage === 'dashboard' && (
                <SummaryCards
                  total={summary.total}
                  open={summary.open}
                  inProgress={summary.inProgress}
                  resolved={summary.resolved}
                  activeStatusFilter={statusFilter}
                  onSelectStatusFilter={setStatusFilter}
                  totalLabel={
                    permissions.canViewAllTickets
                      ? 'Total Tickets'
                      : 'My Tickets'
                  }
                  ariaLabel={
                    permissions.canViewAllTickets
                      ? 'Ticket summary statistics'
                      : 'My ticket summary statistics'
                  }
                />
              )}

              <section
                aria-labelledby="demo-tickets-section-heading"
                className="space-y-4"
              >
                <h2
                  id="demo-tickets-section-heading"
                  className="font-display text-base font-semibold text-slate-900 sm:text-lg"
                >
                  {activePage === 'dashboard'
                    ? permissions.canViewAllTickets
                      ? 'Recent Tickets'
                      : 'My Recent Tickets'
                    : permissions.canViewAllTickets
                      ? 'All Tickets'
                      : 'My Tickets'}
                </h2>

                <TicketFilters
                  searchQuery={searchQuery}
                  searchPlaceholder={
                    permissions.canViewAllTickets
                      ? 'Search by title or requester...'
                      : 'Search my tickets...'
                  }
                  onSearchChange={setSearchQuery}
                  statusFilter={statusFilter}
                  onStatusFilterChange={setStatusFilter}
                  priorityFilter={priorityFilter}
                  onPriorityFilterChange={setPriorityFilter}
                  filteredCount={filteredTickets.length}
                  totalCount={tickets.length}
                  onResetFilters={handleResetFilters}
                />

                <TicketTable
                  tickets={filteredTickets}
                  totalTicketCount={tickets.length}
                  isLoading={false}
                  loadError={null}
                  canDeleteTickets={permissions.canDeleteTicket}
                  onEditTicket={handleOpenEditTicket}
                  onDeleteTicket={handleRequestDeleteTicket}
                  onResetFilters={handleResetFilters}
                  onOpenNewTicket={handleOpenNewTicket}
                />
              </section>
            </>
          )}
        </main>
      </div>

      <TicketModal
        isOpen={isTicketModalOpen}
        editingTicket={editingTicket}
        isSubmitting={false}
        submitError={ticketModalError}
        canEditRequester={permissions.canEditRequester}
        canEditStatus={permissions.canEditStatus}
        defaultRequesterName={defaultRequesterName}
        onClose={handleCloseTicketModal}
        onSubmit={handleSubmitTicket}
      />

      {permissions.canDeleteTicket && (
        <ConfirmDeleteModal
          ticket={ticketPendingDelete}
          isDeleting={false}
          deleteError={null}
          onCancel={handleCancelDelete}
          onConfirm={handleConfirmDelete}
        />
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
