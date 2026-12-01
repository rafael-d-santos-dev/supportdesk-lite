import type {
  AuthErrorInfo,
  AuthStatus,
  AuthenticatedUserProfile,
  UserRole,
} from '../types/auth';

export interface SyncableFirebaseUser {
  uid: string;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<Response>;

export type ProfileSyncOutcome =
  | {
      status: 'authenticated';
      user: AuthenticatedUserProfile;
      error: null;
    }
  | {
      status: 'unauthenticated';
      user: null;
      error: AuthErrorInfo;
    }
  | {
      status: 'blocked';
      user: null;
      error: AuthErrorInfo;
    };

const VALID_ROLES = new Set<UserRole>(['admin', 'agent', 'requester']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isValidUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && VALID_ROLES.has(value as UserRole);
}

export function parseMeSuccessPayload(
  payload: unknown,
  expectedFirebaseUid: string
):
  | { ok: true; user: AuthenticatedUserProfile }
  | { ok: false; error: AuthErrorInfo } {
  if (!isPlainObject(payload) || !isPlainObject(payload.user)) {
    return {
      ok: false,
      error: {
        message: 'Received an invalid response while validating your account profile.',
        code: 'INVALID_PROFILE_RESPONSE',
        httpStatus: 200,
        canRetrySync: true,
      },
    };
  }

  const raw = payload.user;

  if (
    typeof raw.id !== 'number' ||
    !Number.isInteger(raw.id) ||
    raw.id <= 0 ||
    typeof raw.firebaseUid !== 'string' ||
    typeof raw.email !== 'string' ||
    !raw.email.trim() ||
    !isValidUserRole(raw.role)
  ) {
    return {
      ok: false,
      error: {
        message:
          'The account profile returned by the server is missing required fields.',
        code: 'INVALID_PROFILE_SHAPE',
        httpStatus: 200,
        canRetrySync: true,
      },
    };
  }

  if (raw.firebaseUid !== expectedFirebaseUid) {
    return {
      ok: false,
      error: {
        message:
          'The server profile does not match the signed-in Firebase session.',
        code: 'UID_MISMATCH',
        httpStatus: 200,
        canRetrySync: true,
      },
    };
  }

  if (raw.isActive !== true) {
    return {
      ok: false,
      error: {
        message:
          'Your account is disabled. Please contact an administrator.',
        code: 'ACCOUNT_DISABLED',
        httpStatus: 200,
        canRetrySync: false,
      },
    };
  }

  return {
    ok: true,
    user: {
      id: raw.id,
      firebaseUid: raw.firebaseUid,
      email: raw.email,
      displayName: typeof raw.displayName === 'string' ? raw.displayName : null,
      role: raw.role,
      isActive: raw.isActive,
      lastLoginAt: typeof raw.lastLoginAt === 'string' ? raw.lastLoginAt : null,
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    },
  };
}

function mapHttpErrorOutcome(
  httpStatus: number,
  body: Record<string, unknown> | null
): ProfileSyncOutcome {
  const backendCode =
    body && typeof body.code === 'string' && body.code.trim()
      ? body.code.trim()
      : null;
  const backendMessage =
    body && typeof body.error === 'string' && body.error.trim()
      ? body.error.trim()
      : null;

  if (httpStatus === 401) {
    return {
      status: 'unauthenticated',
      user: null,
      error: {
        message:
          'Your session is unauthorized or has expired. Please sign in again with Google.',
        code: backendCode ?? 'UNAUTHORIZED',
        httpStatus: 401,
        canRetrySync: false,
      },
    };
  }

  if (httpStatus === 403) {
    let message =
      backendMessage ?? 'Access is denied for this SupportDesk Lite account.';
    if (backendCode === 'ACCOUNT_DISABLED') {
      message =
        'Your account is disabled. Please contact an administrator to restore access.';
    } else if (backendCode === 'EMAIL_NOT_VERIFIED') {
      message =
        'Your Google account email address must be verified before signing in.';
    } else if (backendCode === 'EMAIL_REQUIRED') {
      message =
        'Your account must provide a valid email address to access SupportDesk Lite.';
    } else if (backendCode === 'INVALID_EMAIL' || backendCode === 'INVALID_UID') {
      message =
        'Your authenticated account identifier is invalid for access.';
    }

    return {
      status: 'blocked',
      user: null,
      error: {
        message,
        code: backendCode ?? 'FORBIDDEN',
        httpStatus: 403,
        canRetrySync: false,
      },
    };
  }

  if (httpStatus === 409) {
    return {
      status: 'blocked',
      user: null,
      error: {
        message:
          'Account conflict: this email address is already associated with another user.',
        code: backendCode ?? 'EMAIL_CONFLICT',
        httpStatus: 409,
        canRetrySync: false,
      },
    };
  }

  return {
    status: 'blocked',
    user: null,
    error: {
      message:
        "We couldn't synchronize your account profile right now. Please try again.",
      code: backendCode ?? 'SYNC_SERVER_ERROR',
      httpStatus,
      canRetrySync: true,
    },
  };
}

export async function syncProfileWithMeEndpoint(params: {
  firebaseUser: SyncableFirebaseUser;
  fetchImpl?: FetchLike;
  isCurrentRequest?: () => boolean;
}): Promise<ProfileSyncOutcome | null> {
  const { firebaseUser } = params;
  const fetchImpl = params.fetchImpl ?? fetch;
  const isCurrentRequest = params.isCurrentRequest ?? (() => true);

  let idToken: string;
  try {
    idToken = await firebaseUser.getIdToken();
  } catch {
    if (!isCurrentRequest()) return null;
    return {
      status: 'blocked',
      user: null,
      error: {
        message:
          'Unable to retrieve an active session token. Please try again.',
        code: 'TOKEN_RETRIEVAL_FAILED',
        httpStatus: null,
        canRetrySync: true,
      },
    };
  }

  if (!isCurrentRequest()) {
    return null;
  }

  if (typeof idToken !== 'string' || !idToken.trim()) {
    return {
      status: 'unauthenticated',
      user: null,
      error: {
        message:
          'Invalid session: unable to verify your sign-in credentials.',
        code: 'EMPTY_ID_TOKEN',
        httpStatus: null,
        canRetrySync: false,
      },
    };
  }

  let response: Response;
  try {
    response = await fetchImpl('/api/me', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
  } catch {
    if (!isCurrentRequest()) return null;
    return {
      status: 'blocked',
      user: null,
      error: {
        message:
          "We couldn't connect to the authentication service. Please check your network and try again.",
        code: 'NETWORK_ERROR',
        httpStatus: null,
        canRetrySync: true,
      },
    };
  }

  if (!isCurrentRequest()) {
    return null;
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!isCurrentRequest()) {
    return null;
  }

  if (!response.ok) {
    return mapHttpErrorOutcome(
      response.status,
      isPlainObject(body) ? body : null
    );
  }

  const parsed = parseMeSuccessPayload(body, firebaseUser.uid);
  if (!parsed.ok) {
    return {
      status: 'blocked',
      user: null,
      error: parsed.error,
    };
  }

  return {
    status: 'authenticated',
    user: parsed.user,
    error: null,
  };
}

export function isAuthBlockingStatus(status: AuthStatus): boolean {
  return status !== 'authenticated';
}
