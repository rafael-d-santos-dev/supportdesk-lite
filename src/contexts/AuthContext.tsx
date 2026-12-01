import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  User,
  onAuthStateChanged,
  signOut as firebaseSignOut,
  signInWithPopup,
} from 'firebase/auth';
import { syncProfileWithMeEndpoint } from '../lib/authSync';
import { registerAuthFailureHandler } from '../lib/authenticatedFetch';
import {
  FirebaseAuthInitState,
  formatFirebaseAuthError,
  initializeFirebaseAuth,
} from '../lib/firebase';
import type {
  AuthContextValue,
  AuthErrorInfo,
  AuthStatus,
  AuthenticatedUserProfile,
} from '../types/auth';

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

function getFirebaseErrorCode(error: unknown): string | null {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code;
  }
  return null;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [initState] = useState<FirebaseAuthInitState>(() =>
    initializeFirebaseAuth()
  );

  const [status, setStatus] = useState<AuthStatus>(() =>
    initState.isReady && initState.auth && initState.googleProvider
      ? 'initializing'
      : 'config_error'
  );
  const [user, setUser] = useState<AuthenticatedUserProfile | null>(null);
  const [error, setError] = useState<AuthErrorInfo | null>(() =>
    initState.isReady && initState.auth && initState.googleProvider
      ? null
      : {
          message:
            initState.errorMessage ??
            'Firebase Authentication configuration is unavailable.',
          code: initState.errorCode ?? 'firebase/config-error',
          httpStatus: null,
          canRetrySync: false,
        }
  );
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const isMountedRef = useRef(true);
  const syncSeqRef = useRef(0);
  const activeFirebaseUidRef = useRef<string | null>(null);
  const activeFirebaseUserRef = useRef<User | null>(null);

  const runProfileSync = useCallback(
    async (firebaseUser: User, requestSeq: number) => {
      const isCurrentRequest = () =>
        isMountedRef.current &&
        syncSeqRef.current === requestSeq &&
        activeFirebaseUidRef.current === firebaseUser.uid;

      if (!isCurrentRequest()) return;

      setStatus('syncing_profile');
      setUser(null);
      setError(null);

      const outcome = await syncProfileWithMeEndpoint({
        firebaseUser,
        isCurrentRequest,
      });

      if (!outcome || !isCurrentRequest()) {
        return;
      }

      if (outcome.status === 'authenticated') {
        setUser(outcome.user);
        setError(null);
        setStatus('authenticated');
        return;
      }

      setUser(null);
      setError(outcome.error);
      setStatus(outcome.status);
    },
    []
  );

  useEffect(() => {
    isMountedRef.current = true;

    if (!initState.isReady || !initState.auth || !initState.googleProvider) {
      setStatus('config_error');
      return () => {
        isMountedRef.current = false;
        syncSeqRef.current += 1;
      };
    }

    const authInstance = initState.auth;

    const unregisterAuthFailure = registerAuthFailureHandler(() => {
      if (!isMountedRef.current) return;
      syncSeqRef.current += 1;
      activeFirebaseUserRef.current = null;
      activeFirebaseUidRef.current = null;
      setUser(null);
      setStatus('unauthenticated');
      setError({
        message:
          'Your session has expired or is no longer authorized. Please sign in again with Google.',
        code: 'SESSION_EXPIRED',
        httpStatus: 401,
        canRetrySync: false,
      });
      void firebaseSignOut(authInstance).catch(() => {});
    });

    const unsubscribe = onAuthStateChanged(
      authInstance,
      (nextUser) => {
        if (!isMountedRef.current) return;

        syncSeqRef.current += 1;
        const requestSeq = syncSeqRef.current;

        activeFirebaseUserRef.current = nextUser;
        activeFirebaseUidRef.current = nextUser?.uid ?? null;

        if (!nextUser) {
          setUser(null);
          setError(null);
          setStatus('unauthenticated');
          return;
        }

        void runProfileSync(nextUser, requestSeq);
      },
      (listenerError) => {
        if (!isMountedRef.current) return;

        syncSeqRef.current += 1;
        activeFirebaseUserRef.current = null;
        activeFirebaseUidRef.current = null;
        setUser(null);
        setStatus('unauthenticated');
        setError({
          message: formatFirebaseAuthError(listenerError),
          code: getFirebaseErrorCode(listenerError) ?? 'auth/listener-error',
          httpStatus: null,
          canRetrySync: false,
        });
      }
    );

    return () => {
      isMountedRef.current = false;
      syncSeqRef.current += 1;
      unregisterAuthFailure();
      unsubscribe();
    };
  }, [initState, runProfileSync]);

  const signInWithGoogle = useCallback(async () => {
    if (!initState.isReady || !initState.auth || !initState.googleProvider) {
      setStatus('config_error');
      return;
    }
    if (isSigningIn || isSigningOut) return;

    setIsSigningIn(true);
    setError(null);
    const seqBeforeSignIn = syncSeqRef.current;

    try {
      const credential = await signInWithPopup(
        initState.auth,
        initState.googleProvider
      );

      if (!isMountedRef.current) return;

      // In case Firebase reuses the same UID without firing a new onAuthStateChanged
      if (syncSeqRef.current === seqBeforeSignIn) {
        syncSeqRef.current += 1;
        const nextSeq = syncSeqRef.current;
        activeFirebaseUserRef.current = credential.user;
        activeFirebaseUidRef.current = credential.user.uid;
        await runProfileSync(credential.user, nextSeq);
      }
    } catch (authError) {
      if (!isMountedRef.current) return;
      setUser(null);
      setStatus('unauthenticated');
      setError({
        message: formatFirebaseAuthError(authError),
        code: getFirebaseErrorCode(authError) ?? 'auth/popup-error',
        httpStatus: null,
        canRetrySync: false,
      });
    } finally {
      if (isMountedRef.current) {
        setIsSigningIn(false);
      }
    }
  }, [initState, isSigningIn, isSigningOut, runProfileSync]);

  const signOut = useCallback(async () => {
    if (!initState.auth || isSigningOut) return;

    setIsSigningOut(true);
    syncSeqRef.current += 1;
    activeFirebaseUserRef.current = null;
    activeFirebaseUidRef.current = null;

    try {
      await firebaseSignOut(initState.auth);
      if (!isMountedRef.current) return;
      setUser(null);
      setError(null);
      setStatus('unauthenticated');
    } catch (signOutError) {
      if (!isMountedRef.current) return;
      setError({
        message: formatFirebaseAuthError(signOutError),
        code: getFirebaseErrorCode(signOutError) ?? 'auth/signout-error',
        httpStatus: null,
        canRetrySync: false,
      });
    } finally {
      if (isMountedRef.current) {
        setIsSigningOut(false);
      }
    }
  }, [initState.auth, isSigningOut]);

  const retryProfileSync = useCallback(async () => {
    const currentFirebaseUser =
      activeFirebaseUserRef.current ?? initState.auth?.currentUser ?? null;

    if (!currentFirebaseUser || status === 'syncing_profile') {
      return;
    }

    syncSeqRef.current += 1;
    const requestSeq = syncSeqRef.current;
    activeFirebaseUserRef.current = currentFirebaseUser;
    activeFirebaseUidRef.current = currentFirebaseUser.uid;
    await runProfileSync(currentFirebaseUser, requestSeq);
  }, [initState.auth, runProfileSync, status]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      error,
      isSigningIn,
      isSigningOut,
      signInWithGoogle,
      signOut,
      retryProfileSync,
    }),
    [
      status,
      user,
      error,
      isSigningIn,
      isSigningOut,
      signInWithGoogle,
      signOut,
      retryProfileSync,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return ctx;
}
