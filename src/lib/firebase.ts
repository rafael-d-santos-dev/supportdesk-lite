import {
  FirebaseApp,
  FirebaseError,
  getApp,
  getApps,
  initializeApp,
} from 'firebase/app';
import { Auth, GoogleAuthProvider, getAuth } from 'firebase/auth';

export interface FirebasePublicConfig {
  projectId: string;
  authDomain: string;
  apiKey?: string;
  appId?: string;
}

export interface FirebaseAuthInitState {
  app: FirebaseApp | null;
  auth: Auth | null;
  googleProvider: GoogleAuthProvider | null;
  isReady: boolean;
  missingFields: string[];
  errorCode: string | null;
  errorMessage: string | null;
}

const env = (import.meta as { env?: Record<string, unknown> }).env;

const envApiKey =
  typeof env?.VITE_FIREBASE_API_KEY === 'string'
    ? env.VITE_FIREBASE_API_KEY.trim()
    : '';

const envAppId =
  typeof env?.VITE_FIREBASE_APP_ID === 'string'
    ? env.VITE_FIREBASE_APP_ID.trim()
    : '';

export const FIREBASE_PUBLIC_CONFIG: FirebasePublicConfig = {
  projectId: 'supportdesk-lite-fa2b3',
  authDomain: 'supportdesk-lite-fa2b3.firebaseapp.com',
  ...(envApiKey ? { apiKey: envApiKey } : {}),
  ...(envAppId ? { appId: envAppId } : {}),
};

let cachedInitState: FirebaseAuthInitState | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (getApps().length > 0) {
    return getApp();
  }
  return initializeApp(FIREBASE_PUBLIC_CONFIG);
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    error instanceof FirebaseError
      ? error.code
      : typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : null;

  switch (code) {
    case 'auth/popup-blocked':
      return 'Google sign-in was blocked by your browser. Please allow pop-ups and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was canceled because the pop-up window was closed before completing sign-in.';
    case 'auth/cancelled-popup-request':
      return 'A previous sign-in request was canceled by a newer attempt.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in the Firebase Console (Authentication > Settings > Authorized domains).';
    case 'auth/invalid-api-key':
      return 'Missing or invalid public Web API key (apiKey). The Firebase Web SDK requires a valid public apiKey to initialize Authentication.';
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is not enabled in the Firebase Console for this project.';
    case 'auth/configuration-not-found':
      return 'Firebase Authentication configuration was not found for this Web application.';
    case 'auth/app-deleted':
      return 'The Firebase application instance was removed before the operation completed.';
    case 'auth/network-request-failed':
      return "We couldn't connect to the authentication service. Please check your connection and try again.";
    default:
      if (code) {
        return `Authentication failed (${code}). Please verify your project configuration and try again.`;
      }
      return 'Unable to complete authentication. Please try again.';
  }
}

export function initializeFirebaseAuth(): FirebaseAuthInitState {
  if (cachedInitState) {
    return cachedInitState;
  }

  const missingFields: string[] = [];
  if (!FIREBASE_PUBLIC_CONFIG.apiKey) {
    missingFields.push('apiKey');
  }

  let app: FirebaseApp | null = null;
  try {
    app = getFirebaseApp();
    const auth = getAuth(app);
    const googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: 'select_account' });

    cachedInitState = {
      app,
      auth,
      googleProvider,
      isReady: true,
      missingFields,
      errorCode: null,
      errorMessage: null,
    };
    return cachedInitState;
  } catch (error) {
    const code =
      error instanceof FirebaseError ? error.code : 'firebase/init-error';
    cachedInitState = {
      app,
      auth: null,
      googleProvider: null,
      isReady: false,
      missingFields,
      errorCode: code,
      errorMessage: formatFirebaseAuthError(error),
    };
    return cachedInitState;
  }
}
