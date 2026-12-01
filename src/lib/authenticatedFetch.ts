import { initializeFirebaseAuth } from './firebase';

export interface AuthenticatedSessionUser {
  uid: string;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

export type FetchImpl = (
  input: string,
  init?: RequestInit
) => Promise<Response>;

export type AuthFailureReason =
  | 'UNAUTHORIZED_AFTER_REFRESH'
  | 'TOKEN_REFRESH_FAILED';

export type AuthFailureHandler = (info: {
  reason: AuthFailureReason;
  status: number | null;
}) => void;

export interface AuthenticatedFetchDeps {
  getCurrentUser?: () => AuthenticatedSessionUser | null;
  fetchImpl?: FetchImpl;
  onAuthFailure?: AuthFailureHandler;
}

export type AuthenticatedErrorCode =
  | 'AUTH_REQUIRED'
  | 'EMPTY_ID_TOKEN'
  | 'TOKEN_RETRIEVAL_FAILED'
  | 'TOKEN_REFRESH_FAILED'
  | 'SESSION_EXPIRED'
  | 'AUTH_IDENTITY_CHANGED';

export class AuthenticatedRequestError extends Error {
  public readonly status: number;
  public readonly code: AuthenticatedErrorCode;

  constructor(
    message: string,
    code: AuthenticatedErrorCode,
    status = 401
  ) {
    super(message);
    this.name = 'AuthenticatedRequestError';
    this.code = code;
    this.status = status;
  }
}

let registeredAuthFailureHandler: AuthFailureHandler | null = null;

export function registerAuthFailureHandler(
  handler: AuthFailureHandler
): () => void {
  registeredAuthFailureHandler = handler;
  return () => {
    if (registeredAuthFailureHandler === handler) {
      registeredAuthFailureHandler = null;
    }
  };
}

function getDefaultCurrentFirebaseUser(): AuthenticatedSessionUser | null {
  const initState = initializeFirebaseAuth();
  if (!initState.isReady || !initState.auth) {
    return null;
  }
  return initState.auth.currentUser;
}

function buildHeadersWithBearer(
  originalHeaders: HeadersInit | undefined,
  token: string
): Headers {
  const headers = new Headers(originalHeaders);
  headers.set('Authorization', `Bearer ${token}`);
  return headers;
}

export async function authenticatedFetch(
  input: string,
  init?: RequestInit,
  deps?: AuthenticatedFetchDeps
): Promise<Response> {
  const getCurrentUser = deps?.getCurrentUser ?? getDefaultCurrentFirebaseUser;
  const fetchImpl = deps?.fetchImpl ?? fetch;
  const notifyAuthFailure =
    deps?.onAuthFailure ?? registeredAuthFailureHandler;

  const initialUser = getCurrentUser();
  if (!initialUser || typeof initialUser.uid !== 'string' || !initialUser.uid) {
    throw new AuthenticatedRequestError(
      'Authentication required. Please sign in to continue.',
      'AUTH_REQUIRED',
      401
    );
  }

  const initialUid = initialUser.uid;

  let initialToken: string;
  try {
    initialToken = await initialUser.getIdToken(false);
  } catch {
    throw new AuthenticatedRequestError(
      'Unable to obtain an active authentication token.',
      'TOKEN_RETRIEVAL_FAILED',
      401
    );
  }

  if (typeof initialToken !== 'string' || !initialToken.trim()) {
    throw new AuthenticatedRequestError(
      'Authentication token is empty or unavailable.',
      'EMPTY_ID_TOKEN',
      401
    );
  }

  const userBeforeFirstRequest = getCurrentUser();
  if (!userBeforeFirstRequest || userBeforeFirstRequest.uid !== initialUid) {
    throw new AuthenticatedRequestError(
      'Authenticated account changed before the request was sent.',
      'AUTH_IDENTITY_CHANGED',
      401
    );
  }

  const firstResponse = await fetchImpl(input, {
    ...init,
    headers: buildHeadersWithBearer(init?.headers, initialToken),
  });

  const userAfterFirstRequest = getCurrentUser();
  if (!userAfterFirstRequest || userAfterFirstRequest.uid !== initialUid) {
    throw new AuthenticatedRequestError(
      'Authenticated account changed while the request was in progress.',
      'AUTH_IDENTITY_CHANGED',
      401
    );
  }

  if (firstResponse.status !== 401) {
    return firstResponse;
  }

  const userBeforeRefresh = getCurrentUser();
  if (!userBeforeRefresh || userBeforeRefresh.uid !== initialUid) {
    throw new AuthenticatedRequestError(
      'Authenticated account changed during token renewal.',
      'AUTH_IDENTITY_CHANGED',
      401
    );
  }

  let refreshedToken: string;
  try {
    refreshedToken = await userBeforeRefresh.getIdToken(true);
  } catch {
    const userAfterFailedRefresh = getCurrentUser();
    if (userAfterFailedRefresh && userAfterFailedRefresh.uid === initialUid) {
      notifyAuthFailure?.({ reason: 'TOKEN_REFRESH_FAILED', status: 401 });
    }
    throw new AuthenticatedRequestError(
      'Your session has expired. Please sign in again.',
      'TOKEN_REFRESH_FAILED',
      401
    );
  }

  if (typeof refreshedToken !== 'string' || !refreshedToken.trim()) {
    const userAfterEmptyRefresh = getCurrentUser();
    if (userAfterEmptyRefresh && userAfterEmptyRefresh.uid === initialUid) {
      notifyAuthFailure?.({ reason: 'TOKEN_REFRESH_FAILED', status: 401 });
    }
    throw new AuthenticatedRequestError(
      'Your session has expired. Please sign in again.',
      'TOKEN_REFRESH_FAILED',
      401
    );
  }

  const userBeforeRetry = getCurrentUser();
  if (!userBeforeRetry || userBeforeRetry.uid !== initialUid) {
    throw new AuthenticatedRequestError(
      'Authenticated account changed before retrying the request.',
      'AUTH_IDENTITY_CHANGED',
      401
    );
  }

  const retryResponse = await fetchImpl(input, {
    ...init,
    headers: buildHeadersWithBearer(init?.headers, refreshedToken),
  });

  const userAfterRetry = getCurrentUser();
  if (!userAfterRetry || userAfterRetry.uid !== initialUid) {
    throw new AuthenticatedRequestError(
      'Authenticated account changed while the request was in progress.',
      'AUTH_IDENTITY_CHANGED',
      401
    );
  }

  if (retryResponse.status === 401) {
    notifyAuthFailure?.({ reason: 'UNAUTHORIZED_AFTER_REFRESH', status: 401 });
    throw new AuthenticatedRequestError(
      'Your session is no longer authorized. Please sign in again.',
      'SESSION_EXPIRED',
      401
    );
  }

  return retryResponse;
}
