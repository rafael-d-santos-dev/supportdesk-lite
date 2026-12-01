import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { QueryResult, QueryResultRow } from 'pg';
import { getPool } from '../db.ts';
import type { UserRole } from '../services/userSync.ts';
import type { ActiveUserProfile } from '../types/express.d.ts';

export type { ActiveUserProfile };

interface ActiveUserDbRow extends QueryResultRow {
  id: number;
  firebase_uid: string;
  email: string;
  display_name: string | null;
  role: UserRole;
  is_active: boolean;
}

export interface ReadOnlyUserQueryable {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[]
  ): Promise<QueryResult<T>>;
}

export interface RequireActiveUserDeps {
  getDbPool?: () => ReadOnlyUserQueryable;
}

export const SELECT_ACTIVE_USER_BY_UID_SQL = `
  SELECT
    id,
    firebase_uid,
    email,
    display_name,
    role,
    is_active
  FROM users
  WHERE firebase_uid = $1
  LIMIT 1
`;

const ALLOWED_ROLES = new Set<UserRole>(['admin', 'agent', 'requester']);

function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && ALLOWED_ROLES.has(value as UserRole);
}

export function createRequireActiveUserMiddleware(
  deps?: RequireActiveUserDeps
): RequestHandler {
  const resolvePool = deps?.getDbPool ?? (() => getPool());

  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    res.setHeader('Cache-Control', 'no-store');

    const rawUid = typeof req.user?.uid === 'string' ? req.user.uid.trim() : '';
    if (!rawUid || rawUid.length > 128) {
      res.status(401).json({
        error: 'Unauthorized.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    try {
      const db = resolvePool();
      const result = await db.query<ActiveUserDbRow>(
        SELECT_ACTIVE_USER_BY_UID_SQL,
        [rawUid]
      );

      if (result.rows.length === 0) {
        res.status(403).json({
          error: 'Authenticated user is not synchronized.',
          code: 'USER_NOT_SYNCED',
        });
        return;
      }

      const row = result.rows[0];
      if (row.is_active !== true) {
        res.status(403).json({
          error: 'This user account has been disabled.',
          code: 'ACCOUNT_DISABLED',
        });
        return;
      }

      if (
        typeof row.id !== 'number' ||
        !Number.isInteger(row.id) ||
        row.id <= 0 ||
        typeof row.firebase_uid !== 'string' ||
        typeof row.email !== 'string' ||
        !isValidRole(row.role)
      ) {
        console.error('requireActiveUser encountered invalid user record shape');
        res.status(500).json({
          error: 'Failed to verify user account.',
        });
        return;
      }

      const currentUser: ActiveUserProfile = {
        id: row.id,
        firebaseUid: row.firebase_uid,
        email: row.email,
        displayName: typeof row.display_name === 'string' ? row.display_name : null,
        role: row.role,
        isActive: row.is_active,
      };

      req.currentUser = currentUser;
      next();
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : 'UNKNOWN';
      console.error(`requireActiveUser failed (code=${code})`);
      res.status(500).json({
        error: 'Failed to verify user account.',
      });
    }
  };
}

export const requireActiveUser: RequestHandler =
  createRequireActiveUserMiddleware();
