/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { Header } from './components/Header';
import { SettingsPlaceholder } from './components/SettingsPlaceholder';
import { Sidebar } from './components/Sidebar';
import { SummaryCards } from './components/SummaryCards';
import { TicketFilters } from './components/TicketFilters';
import { TicketModal } from './components/TicketModal';
import { TicketTable } from './components/TicketTable';
import { Toast } from './components/Toast';
import { useAuth } from './contexts/AuthContext';
import {
  buildCreateTicketPayload,
  buildUpdateTicketPayload,
  deriveProfileRequesterLabel,
  getRoleDisplayLabel,
  getTicketPermissions,
} from './lib/permissions';
import {
  createTicket,
  deleteTicket,
  listTickets,
  TicketApiError,
  updateTicket,
} from './services/ticketService';
import {
  NavPage,
  PriorityFilter,
  StatusFilter,
  Ticket,
  TicketFormValues,
  TicketStatus,
  ToastMessage,
} from './types/ticket';

function formatApiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof TicketApiError) {
    if (error.details) {
      const firstDetail = Object.values(error.details)[0];
      if (firstDetail) return firstDetail;
    }
    return error.message;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export default function App() {
  const { user, error: authError, isSigningOut, signOut } = useAuth();
  const permissions = useMemo(
    () => getTicketPermissions(user?.role),
    [user?.role]
  );
  const roleLabel = getRoleDisplayLabel(user?.role);
  const defaultRequesterName = useMemo(
    () => deriveProfileRequesterLabel(user),
    [user]
  );

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [isLoadingTickets, setIsLoadingTickets] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('All');

  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<Ticket | null>(null);
  const [isSavingTicket, setIsSavingTicket] = useState(false);
  const [ticketModalError, setTicketModalError] = useState<string | null>(null);

  const [ticketPendingDelete, setTicketPendingDelete] = useState<Ticket | null>(
    null
  );
  const [isDeletingTicket, setIsDeletingTicket] = useState(false);
  const [deleteModalError, setDeleteModalError] = useState<string | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);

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
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (authError?.message) {
      showToast(authError.message, 'danger');
    }
  }, [authError, showToast]);

  useEffect(() => {
    if (!permissions.canDeleteTicket) {
      setTicketPendingDelete(null);
      setDeleteModalError(null);
    }
  }, [permissions.canDeleteTicket]);

  const loadTickets = useCallback(async () => {
    setIsLoadingTickets(true);
    setLoadError(null);
    try {
      const data = await listTickets();
      if (!isMountedRef.current) return;
      setTickets(data);
    } catch (error) {
      if (!isMountedRef.current) return;
      setLoadError(
        formatApiErrorMessage(
          error,
          'Unable to load tickets from the server. Please try again.'
        )
      );
    } finally {
      if (isMountedRef.current) {
        setIsLoadingTickets(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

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
    if (isSavingTicket) return;
    setIsTicketModalOpen(false);
    setEditingTicket(null);
    setTicketModalError(null);
  }, [isSavingTicket]);

  const handleSubmitTicket = useCallback(
    async (values: TicketFormValues) => {
      if (editingTicket && !permissions.canEditTicket) return;
      if (!editingTicket && !permissions.canCreateTicket) return;

      setIsSavingTicket(true);
      setTicketModalError(null);

      try {
        if (editingTicket) {
          const payload = buildUpdateTicketPayload(user?.role, values);
          const updated = await updateTicket(editingTicket.id, payload);
          if (!isMountedRef.current) return;
          setTickets((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
          setIsTicketModalOpen(false);
          setEditingTicket(null);
          showToast(`Ticket ${updated.id} updated.`, 'success');
        } else {
          const payload = buildCreateTicketPayload(user?.role, values);
          const created = await createTicket(payload);
          if (!isMountedRef.current) return;
          setTickets((prev) => [created, ...prev]);
          setIsTicketModalOpen(false);
          setEditingTicket(null);
          showToast(`Ticket ${created.id} created.`, 'success');
        }
      } catch (error) {
        if (!isMountedRef.current) return;
        const message = formatApiErrorMessage(
          error,
          editingTicket
            ? 'Failed to update ticket. Please try again.'
            : 'Failed to create ticket. Please try again.'
        );
        setTicketModalError(message);
        showToast(message, 'danger');
      } finally {
        if (isMountedRef.current) {
          setIsSavingTicket(false);
        }
      }
    },
    [
      editingTicket,
      permissions.canCreateTicket,
      permissions.canEditTicket,
      showToast,
      user?.role,
    ]
  );

  const handleRequestDeleteTicket = useCallback(
    (ticket: Ticket) => {
      if (!permissions.canDeleteTicket) return;
      setDeleteModalError(null);
      setTicketPendingDelete(ticket);
    },
    [permissions.canDeleteTicket]
  );

  const handleCancelDelete = useCallback(() => {
    if (isDeletingTicket) return;
    setTicketPendingDelete(null);
    setDeleteModalError(null);
  }, [isDeletingTicket]);

  const handleConfirmDelete = useCallback(
    async (ticket: Ticket) => {
      if (!permissions.canDeleteTicket) return;
      setIsDeletingTicket(true);
      setDeleteModalError(null);

      try {
        await deleteTicket(ticket.id);
        if (!isMountedRef.current) return;
        setTickets((prev) => prev.filter((item) => item.id !== ticket.id));
        setTicketPendingDelete(null);
        showToast(`Ticket ${ticket.id} deleted.`, 'danger');
      } catch (error) {
        if (!isMountedRef.current) return;
        const message = formatApiErrorMessage(
          error,
          'Failed to delete ticket. Please try again.'
        );
        setDeleteModalError(message);
        showToast(message, 'danger');
      } finally {
        if (isMountedRef.current) {
          setIsDeletingTicket(false);
        }
      }
    },
    [permissions.canDeleteTicket, showToast]
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        ticketCount={tickets.length}
        user={user}
        roleLabel={roleLabel}
        canViewAllTickets={permissions.canViewAllTickets}
        isSigningOut={isSigningOut}
        onSignOut={signOut}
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
          user={user}
          roleLabel={roleLabel}
          isSigningOut={isSigningOut}
          onSignOut={signOut}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">

          {activePage === 'settings' ? (
            <SettingsPlaceholder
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
                aria-labelledby="tickets-section-heading"
                className="space-y-4"
              >
                <h2
                  id="tickets-section-heading"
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
                  isLoading={isLoadingTickets}
                  loadError={loadError}
                  canDeleteTickets={permissions.canDeleteTicket}
                  onRetry={() => void loadTickets()}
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
        isSubmitting={isSavingTicket}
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
          isDeleting={isDeletingTicket}
          deleteError={deleteModalError}
          onCancel={handleCancelDelete}
          onConfirm={handleConfirmDelete}
        />
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
