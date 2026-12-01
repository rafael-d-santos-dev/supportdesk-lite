export type UserRole = 'admin' | 'agent' | 'requester';

export interface AuthenticatedUserProfile {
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

export type AuthStatus =
  | 'initializing'
  | 'unauthenticated'
  | 'syncing_profile'
  | 'authenticated'
  | 'blocked'
  | 'config_error';

export interface AuthErrorInfo {
  message: string;
  code: string | null;
  httpStatus: number | null;
  canRetrySync: boolean;
}

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthenticatedUserProfile | null;
  error: AuthErrorInfo | null;
  isSigningIn: boolean;
  isSigningOut: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  retryProfileSync: () => Promise<void>;
}
