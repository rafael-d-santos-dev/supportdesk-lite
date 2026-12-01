import type { Pool, PoolClient } from 'pg';
import { getPool } from '../db.ts';
import type { VerifiedFirebaseUser } from '../lib/firebaseAdmin.ts';

export type UserRole = 'admin' | 'agent' | 'requester';

export interface InternalUserProfile {
  id: number;
  firebaseUid: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface UserDbRow {
  id: number;
  firebase_uid: string;
  email: string;
  display_name: string | null;
  role: UserRole;
  is_active: boolean;
  last_login_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export type UserSyncErrorCode =
  | 'EMAIL_REQUIRED'
  | 'EMAIL_NOT_VERIFIED'
  | 'INVALID_EMAIL'
  | 'INVALID_UID'
  | 'ACCOUNT_DISABLED'
  | 'EMAIL_CONFLICT';

export class UserSyncError extends Error {
  public readonly status: 403 | 409;
  public readonly code: UserSyncErrorCode;

  constructor(status: 403 | 409, code: UserSyncErrorCode, message: string) {
    super(message);
    this.name = 'UserSyncError';
    this.status = status;
    this.code = code;
  }
}

type Queryable = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;

function mapRowToUserProfile(row: UserDbRow): InternalUserProfile {
  return {
    id: row.id,
    firebaseUid: row.firebase_uid,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    isActive: row.is_active,
    lastLoginAt: row.last_login_at ? row.last_login_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function getPgErrorInfo(error: unknown): {
  code: string | null;
  constraint: string | null;
} {
  if (typeof error !== 'object' || error === null) {
    return { code: null, constraint: null };
  }
  const code =
    'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : null;
  const constraint =
    'constraint' in error &&
    typeof (error as { constraint?: unknown }).constraint === 'string'
      ? (error as { constraint: string }).constraint
      : null;
  return { code, constraint };
}

export const SYNC_USER_SQL = `
  INSERT INTO users (
    firebase_uid,
    email,
    display_name,
    role,
    is_active,
    last_login_at
  )
  VALUES ($1, $2, $3, 'requester', TRUE, clock_timestamp())
  ON CONFLICT (firebase_uid) DO UPDATE
  SET
    email = EXCLUDED.email,
    display_name = COALESCE(EXCLUDED.display_name, users.display_name),
    last_login_at = clock_timestamp(),
    updated_at = clock_timestamp()
  WHERE users.is_active = TRUE
  RETURNING
    id,
    firebase_uid,
    email,
    display_name,
    role,
    is_active,
    last_login_at,
    created_at,
    updated_at
`;

export async function syncAuthenticatedUser(
  claims: VerifiedFirebaseUser,
  dbClient?: Queryable
): Promise<InternalUserProfile> {
  const firebaseUid = typeof claims.uid === 'string' ? claims.uid.trim() : '';
  if (!firebaseUid || firebaseUid.length > 128) {
    throw new UserSyncError(
      403,
      'INVALID_UID',
      'Authenticated Firebase UID is invalid.'
    );
  }

  if (!claims.email) {
    throw new UserSyncError(
      403,
      'EMAIL_REQUIRED',
      'An email address is required on your account.'
    );
  }

  if (claims.emailVerified !== true) {
    throw new UserSyncError(
      403,
      'EMAIL_NOT_VERIFIED',
      'Your email address must be verified before accessing SupportDesk Lite.'
    );
  }

  const normalizedEmail = claims.email.trim().toLowerCase();
  const atIndex = normalizedEmail.indexOf('@');
  if (
    normalizedEmail.length < 3 ||
    normalizedEmail.length > 320 ||
    atIndex <= 0 ||
    atIndex === normalizedEmail.length - 1
  ) {
    throw new UserSyncError(
      403,
      'INVALID_EMAIL',
      'Authenticated email address is invalid.'
    );
  }

  const rawDisplayName =
    typeof claims.displayName === 'string' ? claims.displayName.trim() : '';
  const displayName = rawDisplayName ? rawDisplayName.slice(0, 160) : null;

  const db = dbClient ?? getPool();

  try {
    const result = await db.query<UserDbRow>(SYNC_USER_SQL, [
      firebaseUid,
      normalizedEmail,
      displayName,
    ]);

    if (result.rows.length > 0) {
      return mapRowToUserProfile(result.rows[0]);
    }

    const existingStatus = await db.query<{ is_active: boolean }>(
      'SELECT is_active FROM users WHERE firebase_uid = $1 LIMIT 1',
      [firebaseUid]
    );

    if (
      existingStatus.rows.length > 0 &&
      existingStatus.rows[0].is_active === false
    ) {
      throw new UserSyncError(
        403,
        'ACCOUNT_DISABLED',
        'This user account has been disabled.'
      );
    }

    throw new Error('User synchronization returned no row.');
  } catch (error) {
    if (error instanceof UserSyncError) {
      throw error;
    }

    const { code, constraint } = getPgErrorInfo(error);
    if (
      code === '23505' &&
      (constraint === 'idx_users_email_lower_unique' || !constraint)
    ) {
      throw new UserSyncError(
        409,
        'EMAIL_CONFLICT',
        'This email address is already associated with another account.'
      );
    }

    throw error;
  }
}
