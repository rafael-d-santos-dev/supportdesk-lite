import { Router, type Request, type RequestHandler, type Response } from 'express';
import type { QueryResult, QueryResultRow } from 'pg';
import { getPool } from '../db.ts';
import { requireActiveUser } from '../middleware/requireActiveUser.ts';
import { requireAuth } from '../middleware/requireAuth.ts';
import { requireRole } from '../middleware/requireRole.ts';
import type { ActiveUserProfile } from '../types/express.d.ts';
import {
  ALLOWED_PRIORITIES,
  ALLOWED_STATUSES,
  validateCreateTicketPayload,
  validateUpdateTicketPayload,
} from '../validation/ticketValidation.ts';

interface TicketDbRow extends QueryResultRow {
  id: number;
  ticket_code: string;
  title: string;
  description: string;
  requester: string;
  priority: string;
  status: string;
  created_date: string;
  updated_at: Date;
}

interface DeletedTicketRow extends QueryResultRow {
  ticket_code: string;
}

export interface ApiTicket {
  id: string;
  title: string;
  requester: string;
  description: string;
  priority: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface TicketsQueryable {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[]
  ): Promise<QueryResult<T>>;
}

export interface TicketsRouterDeps {
  getDbPool?: () => TicketsQueryable;
  authMiddleware?: RequestHandler;
  activeUserMiddleware?: RequestHandler;
}

const SELECT_COLUMNS = `
  id,
  ticket_code,
  title,
  description,
  requester,
  priority,
  status,
  TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS created_date,
  updated_at
`;

function mapRowToApiTicket(row: TicketDbRow): ApiTicket {
  return {
    id: row.ticket_code,
    title: row.title,
    requester: row.requester,
    description: row.description,
    priority: row.priority,
    status: row.status,
    createdAt: row.created_date,
    updatedAt: row.updated_at.toISOString(),
  };
}

function buildLookupClause(
  rawId: string,
  paramIndex: number
): { clause: string; value: string | number } | null {
  const trimmed = rawId.trim();
  if (!trimmed || trimmed.length > 32) {
    return null;
  }

  if (/^\d+$/.test(trimmed)) {
    const numericId = Number.parseInt(trimmed, 10);
    if (
      !Number.isSafeInteger(numericId) ||
      numericId < 1 ||
      numericId > 2_147_483_647
    ) {
      return null;
    }
    return { clause: `id = $${paramIndex}`, value: numericId };
  }

  return {
    clause: `ticket_code = $${paramIndex}`,
    value: trimmed.toUpperCase(),
  };
}

function logDbError(context: string, error: unknown): void {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : 'UNKNOWN';
  console.error(`${context} (code=${code})`);
}

function deriveTrustedRequesterName(currentUser: ActiveUserProfile): string {
  const displayName = currentUser.displayName?.trim() ?? '';
  if (displayName.length >= 2) {
    return displayName.slice(0, 120);
  }

  const emailLocalPart = currentUser.email.split('@')[0]?.trim() ?? '';
  if (emailLocalPart.length >= 2) {
    return emailLocalPart.slice(0, 120);
  }

  return `User #${currentUser.id}`;
}

function isPlainObjectBody(body: unknown): body is Record<string, unknown> {
  return typeof body === 'object' && body !== null && !Array.isArray(body);
}

function getValidatedCurrentUser(
  req: Request,
  res: Response
): ActiveUserProfile | null {
  if (!req.currentUser || req.currentUser.isActive !== true) {
    res.status(403).json({
      error: 'Forbidden: Active user context is required.',
      code: 'FORBIDDEN',
    });
    return null;
  }
  return req.currentUser;
}

export function createTicketsRouter(deps?: TicketsRouterDeps): Router {
  const resolvePool = deps?.getDbPool ?? (() => getPool());
  const authMiddleware = deps?.authMiddleware ?? requireAuth;
  const activeUserMiddleware = deps?.activeUserMiddleware ?? requireActiveUser;

  const router = Router();
  router.use(authMiddleware, activeUserMiddleware);

  router.get(
    '/',
    requireRole('admin', 'agent', 'requester'),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const currentUser = getValidatedCurrentUser(req, res);
      if (!currentUser) return;

      try {
        const conditions: string[] = [];
        const values: unknown[] = [];

        if (currentUser.role === 'requester') {
          values.push(currentUser.id);
          conditions.push(`created_by_user_id = $${values.length}`);
        }

        const rawStatus = req.query.status;
        if (rawStatus !== undefined) {
          if (typeof rawStatus !== 'string') {
            res.status(400).json({ error: 'Invalid status filter.' });
            return;
          }
          if (rawStatus !== 'All' && rawStatus.trim() !== '') {
            if (!(ALLOWED_STATUSES as readonly string[]).includes(rawStatus)) {
              res.status(400).json({ error: 'Invalid status filter.' });
              return;
            }
            values.push(rawStatus);
            conditions.push(`status = $${values.length}`);
          }
        }

        const rawPriority = req.query.priority;
        if (rawPriority !== undefined) {
          if (typeof rawPriority !== 'string') {
            res.status(400).json({ error: 'Invalid priority filter.' });
            return;
          }
          if (rawPriority !== 'All' && rawPriority.trim() !== '') {
            if (
              !(ALLOWED_PRIORITIES as readonly string[]).includes(rawPriority)
            ) {
              res.status(400).json({ error: 'Invalid priority filter.' });
              return;
            }
            values.push(rawPriority);
            conditions.push(`priority = $${values.length}`);
          }
        }

        const rawSearch = req.query.search;
        if (rawSearch !== undefined) {
          if (typeof rawSearch !== 'string') {
            res.status(400).json({ error: 'Invalid search filter.' });
            return;
          }
          if (rawSearch.trim() !== '') {
            const escaped = rawSearch
              .trim()
              .slice(0, 120)
              .replace(/[\\%_]/g, '\\$&');
            values.push(`%${escaped}%`);
            const idx = values.length;
            conditions.push(
              `(title ILIKE $${idx} ESCAPE '\\' OR requester ILIKE $${idx} ESCAPE '\\')`
            );
          }
        }

        const whereClause =
          conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

        const pool = resolvePool();
        const result = await pool.query<TicketDbRow>(
          `SELECT ${SELECT_COLUMNS}
           FROM tickets
           ${whereClause}
           ORDER BY created_at DESC, id DESC`,
          values
        );

        const tickets = result.rows.map(mapRowToApiTicket);
        res.status(200).json({ tickets, total: tickets.length });
      } catch (error) {
        logDbError('GET /api/tickets failed', error);
        res.status(500).json({ error: 'Failed to retrieve tickets.' });
      }
    }
  );

  router.get(
    '/:id',
    requireRole('admin', 'agent', 'requester'),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const currentUser = getValidatedCurrentUser(req, res);
      if (!currentUser) return;

      const lookup = buildLookupClause(req.params.id, 1);
      if (!lookup) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }

      try {
        const pool = resolvePool();
        const values: unknown[] = [lookup.value];
        let ownershipClause = '';

        if (currentUser.role === 'requester') {
          values.push(currentUser.id);
          ownershipClause = ` AND created_by_user_id = $${values.length}`;
        }

        const result = await pool.query<TicketDbRow>(
          `SELECT ${SELECT_COLUMNS}
           FROM tickets
           WHERE ${lookup.clause}${ownershipClause}
           LIMIT 1`,
          values
        );

        if (result.rows.length === 0) {
          res.status(404).json({ error: 'Ticket not found.' });
          return;
        }

        res.status(200).json({ ticket: mapRowToApiTicket(result.rows[0]) });
      } catch (error) {
        logDbError('GET /api/tickets/:id failed', error);
        res.status(500).json({ error: 'Failed to retrieve ticket.' });
      }
    }
  );

  router.post(
    '/',
    requireRole('admin', 'agent', 'requester'),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const currentUser = getValidatedCurrentUser(req, res);
      if (!currentUser) return;

      const isRequesterRole = currentUser.role === 'requester';
      const validation = validateCreateTicketPayload(req.body, {
        requireRequesterField: !isRequesterRole,
      });
      if (!validation.ok) {
        res.status(400).json({
          error: 'Validation failed.',
          details: validation.errors,
        });
        return;
      }

      const { title, description, priority } = validation.data;
      const effectiveRequester = isRequesterRole
        ? deriveTrustedRequesterName(currentUser)
        : validation.data.requester;
      const effectiveStatus = isRequesterRole ? 'Open' : validation.data.status;
      const ownerUserId = currentUser.id;

      try {
        const pool = resolvePool();
        const result = await pool.query<TicketDbRow>(
          `INSERT INTO tickets (
             title,
             requester,
             description,
             priority,
             status,
             created_by_user_id
           )
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING ${SELECT_COLUMNS}`,
          [
            title,
            effectiveRequester,
            description,
            priority,
            effectiveStatus,
            ownerUserId,
          ]
        );

        res.status(201).json({ ticket: mapRowToApiTicket(result.rows[0]) });
      } catch (error) {
        logDbError('POST /api/tickets failed', error);
        res.status(500).json({ error: 'Failed to create ticket.' });
      }
    }
  );

  router.patch(
    '/:id',
    requireRole('admin', 'agent', 'requester'),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const currentUser = getValidatedCurrentUser(req, res);
      if (!currentUser) return;

      if (
        currentUser.role === 'requester' &&
        isPlainObjectBody(req.body) &&
        (req.body.status !== undefined || req.body.requester !== undefined)
      ) {
        res.status(403).json({
          error:
            'Forbidden: Requesters cannot modify ticket status or requester.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const validation = validateUpdateTicketPayload(req.body);
      if (!validation.ok) {
        res.status(400).json({
          error: 'Validation failed.',
          details: validation.errors,
        });
        return;
      }

      const setClauses: string[] = [];
      const values: unknown[] = [];

      if (validation.data.title !== undefined) {
        values.push(validation.data.title);
        setClauses.push(`title = $${values.length}`);
      }
      if (validation.data.description !== undefined) {
        values.push(validation.data.description);
        setClauses.push(`description = $${values.length}`);
      }
      if (validation.data.priority !== undefined) {
        values.push(validation.data.priority);
        setClauses.push(`priority = $${values.length}`);
      }

      if (currentUser.role !== 'requester') {
        if (validation.data.requester !== undefined) {
          values.push(validation.data.requester);
          setClauses.push(`requester = $${values.length}`);
        }
        if (validation.data.status !== undefined) {
          values.push(validation.data.status);
          setClauses.push(`status = $${values.length}`);
        }
      }

      if (setClauses.length === 0) {
        res.status(400).json({
          error: 'Validation failed.',
          details: { body: 'At least one editable field must be provided.' },
        });
        return;
      }

      setClauses.push('updated_at = NOW()');

      const lookup = buildLookupClause(req.params.id, values.length + 1);
      if (!lookup) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }
      values.push(lookup.value);

      let ownershipClause = '';
      if (currentUser.role === 'requester') {
        values.push(currentUser.id);
        ownershipClause = ` AND created_by_user_id = $${values.length}`;
      }

      try {
        const pool = resolvePool();
        const result = await pool.query<TicketDbRow>(
          `UPDATE tickets
           SET ${setClauses.join(', ')}
           WHERE ${lookup.clause}${ownershipClause}
           RETURNING ${SELECT_COLUMNS}`,
          values
        );

        if (result.rows.length === 0) {
          res.status(404).json({ error: 'Ticket not found.' });
          return;
        }

        res.status(200).json({ ticket: mapRowToApiTicket(result.rows[0]) });
      } catch (error) {
        logDbError('PATCH /api/tickets/:id failed', error);
        res.status(500).json({ error: 'Failed to update ticket.' });
      }
    }
  );

  router.delete(
    '/:id',
    requireRole('admin'),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const currentUser = getValidatedCurrentUser(req, res);
      if (!currentUser) return;

      const lookup = buildLookupClause(req.params.id, 1);
      if (!lookup) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }

      try {
        const pool = resolvePool();
        const result = await pool.query<DeletedTicketRow>(
          `DELETE FROM tickets
           WHERE ${lookup.clause}
           RETURNING ticket_code`,
          [lookup.value]
        );

        if (result.rows.length === 0) {
          res.status(404).json({ error: 'Ticket not found.' });
          return;
        }

        res.status(200).json({
          deleted: true,
          id: result.rows[0].ticket_code,
        });
      } catch (error) {
        logDbError('DELETE /api/tickets/:id failed', error);
        res.status(500).json({ error: 'Failed to delete ticket.' });
      }
    }
  );

  return router;
}

export const ticketsRouter: Router = createTicketsRouter();
