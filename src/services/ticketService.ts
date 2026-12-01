import {
  AuthenticatedRequestError,
  authenticatedFetch,
} from '../lib/authenticatedFetch';
import {
  CreateTicketRequestPayload,
  Ticket,
  TicketFormValues,
} from '../types/ticket';

export class TicketApiError extends Error {
  public readonly status: number;
  public readonly details?: Record<string, string>;
  public readonly code?: string;

  constructor(
    message: string,
    status: number,
    details?: Record<string, string>,
    code?: string
  ) {
    super(message);
    this.name = 'TicketApiError';
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

interface ErrorResponseBody {
  error?: unknown;
  details?: unknown;
  code?: unknown;
}

export type AuthenticatedHttpClient = (
  input: string,
  init?: RequestInit
) => Promise<Response>;

async function parseJsonResponse<T>(response: Response): Promise<T> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new TicketApiError(
        `Request failed with status ${response.status}.`,
        response.status
      );
    }
    throw new TicketApiError(
      'Invalid JSON response from server.',
      response.status
    );
  }

  if (!response.ok) {
    const body = (payload ?? {}) as ErrorResponseBody;
    const message =
      typeof body.error === 'string' && body.error.trim()
        ? body.error
        : `Request failed with status ${response.status}.`;
    const details =
      typeof body.details === 'object' &&
      body.details !== null &&
      !Array.isArray(body.details)
        ? (body.details as Record<string, string>)
        : undefined;
    const code =
      typeof body.code === 'string' && body.code.trim()
        ? body.code.trim()
        : undefined;
    throw new TicketApiError(message, response.status, details, code);
  }

  return payload as T;
}

async function performAuthenticatedRequest(
  httpClient: AuthenticatedHttpClient,
  input: string,
  init?: RequestInit
): Promise<Response> {
  try {
    return await httpClient(input, init);
  } catch (error) {
    if (error instanceof AuthenticatedRequestError) {
      throw new TicketApiError(error.message, error.status, undefined, error.code);
    }
    throw error;
  }
}

export function createTicketService(
  httpClient: AuthenticatedHttpClient = (input, init) =>
    authenticatedFetch(input, init)
) {
  async function listTickets(): Promise<Ticket[]> {
    const response = await performAuthenticatedRequest(
      httpClient,
      '/api/tickets',
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      }
    );
    const data = await parseJsonResponse<{ tickets: Ticket[] }>(response);
    return data.tickets;
  }

  async function getTicketById(id: string): Promise<Ticket> {
    const response = await performAuthenticatedRequest(
      httpClient,
      `/api/tickets/${encodeURIComponent(id)}`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      }
    );
    const data = await parseJsonResponse<{ ticket: Ticket }>(response);
    return data.ticket;
  }

  async function createTicket(
    values: CreateTicketRequestPayload
  ): Promise<Ticket> {
    const payload: CreateTicketRequestPayload = {
      title: values.title,
      description: values.description,
      priority: values.priority,
    };
    if (values.requester !== undefined) {
      payload.requester = values.requester;
    }
    if (values.status !== undefined) {
      payload.status = values.status;
    }

    const response = await performAuthenticatedRequest(
      httpClient,
      '/api/tickets',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );
    const data = await parseJsonResponse<{ ticket: Ticket }>(response);
    return data.ticket;
  }

  async function updateTicket(
    id: string,
    values: Partial<TicketFormValues>
  ): Promise<Ticket> {
    const payload: Partial<TicketFormValues> = {};
    if (values.title !== undefined) payload.title = values.title;
    if (values.requester !== undefined) payload.requester = values.requester;
    if (values.description !== undefined)
      payload.description = values.description;
    if (values.priority !== undefined) payload.priority = values.priority;
    if (values.status !== undefined) payload.status = values.status;

    const response = await performAuthenticatedRequest(
      httpClient,
      `/api/tickets/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );
    const data = await parseJsonResponse<{ ticket: Ticket }>(response);
    return data.ticket;
  }

  async function deleteTicket(
    id: string
  ): Promise<{ deleted: boolean; id: string }> {
    const response = await performAuthenticatedRequest(
      httpClient,
      `/api/tickets/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      }
    );
    return parseJsonResponse<{ deleted: boolean; id: string }>(response);
  }

  return {
    listTickets,
    getTicketById,
    createTicket,
    updateTicket,
    deleteTicket,
  };
}

const defaultTicketService = createTicketService();

export const listTickets = defaultTicketService.listTickets;
export const getTicketById = defaultTicketService.getTicketById;
export const createTicket = defaultTicketService.createTicket;
export const updateTicket = defaultTicketService.updateTicket;
export const deleteTicket = defaultTicketService.deleteTicket;
