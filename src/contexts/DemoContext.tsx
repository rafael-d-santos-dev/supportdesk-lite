import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  createDemoTicketStore,
  isValidDemoRole,
} from '../demo/demoTickets';
import type { UserRole } from '../types/auth';
import type { Ticket, TicketFormValues } from '../types/ticket';

export type DemoModeState = 'inactive' | 'selecting_role' | 'active';

export interface DemoContextValue {
  mode: DemoModeState;
  selectedRole: UserRole | null;
  sessionId: number;
  tickets: Ticket[];
  openRoleSelector: () => void;
  startDemo: (role: UserRole) => void;
  switchRole: (role: UserRole) => void;
  exitDemo: () => void;
  createDemoTicket: (values: TicketFormValues) => Ticket;
  updateDemoTicket: (id: string, values: Partial<TicketFormValues>) => Ticket;
  deleteDemoTicket: (id: string) => { deleted: true; id: string };
}

const DemoContext = createContext<DemoContextValue | null>(null);

interface DemoProviderProps {
  children: ReactNode;
}

export function DemoProvider({ children }: DemoProviderProps) {
  const storeRef = useRef(createDemoTicketStore());
  const [mode, setMode] = useState<DemoModeState>('inactive');
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);
  const [sessionId, setSessionId] = useState(0);
  const [tickets, setTickets] = useState<Ticket[]>([]);

  const openRoleSelector = useCallback(() => {
    storeRef.current.reset();
    setSelectedRole(null);
    setTickets([]);
    setMode('selecting_role');
  }, []);

  const startDemo = useCallback((role: UserRole) => {
    if (!isValidDemoRole(role)) {
      storeRef.current.reset();
      setSelectedRole(null);
      setTickets([]);
      setMode('inactive');
      return;
    }

    storeRef.current.reset();
    setSelectedRole(role);
    setSessionId((prev) => prev + 1);
    setTickets(storeRef.current.listTickets(role));
    setMode('active');
  }, []);

  const switchRole = useCallback((role: UserRole) => {
    if (!isValidDemoRole(role)) {
      return;
    }
    setSelectedRole(role);
    setTickets(storeRef.current.listTickets(role));
  }, []);

  const exitDemo = useCallback(() => {
    storeRef.current.reset();
    setMode('inactive');
    setSelectedRole(null);
    setTickets([]);
  }, []);

  const createDemoTicket = useCallback(
    (values: TicketFormValues): Ticket => {
      const created = storeRef.current.createTicket(selectedRole, values);
      if (isValidDemoRole(selectedRole)) {
        setTickets(storeRef.current.listTickets(selectedRole));
      }
      return created;
    },
    [selectedRole]
  );

  const updateDemoTicket = useCallback(
    (id: string, values: Partial<TicketFormValues>): Ticket => {
      const updated = storeRef.current.updateTicket(selectedRole, id, values);
      if (isValidDemoRole(selectedRole)) {
        setTickets(storeRef.current.listTickets(selectedRole));
      }
      return updated;
    },
    [selectedRole]
  );

  const deleteDemoTicket = useCallback(
    (id: string): { deleted: true; id: string } => {
      const result = storeRef.current.deleteTicket(selectedRole, id);
      if (isValidDemoRole(selectedRole)) {
        setTickets(storeRef.current.listTickets(selectedRole));
      }
      return result;
    },
    [selectedRole]
  );

  const value = useMemo<DemoContextValue>(
    () => ({
      mode,
      selectedRole,
      sessionId,
      tickets,
      openRoleSelector,
      startDemo,
      switchRole,
      exitDemo,
      createDemoTicket,
      updateDemoTicket,
      deleteDemoTicket,
    }),
    [
      mode,
      selectedRole,
      sessionId,
      tickets,
      openRoleSelector,
      startDemo,
      switchRole,
      exitDemo,
      createDemoTicket,
      updateDemoTicket,
      deleteDemoTicket,
    ]
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoContextValue {
  const ctx = useContext(DemoContext);
  if (!ctx) {
    throw new Error('useDemo must be used inside a DemoProvider.');
  }
  return ctx;
}
