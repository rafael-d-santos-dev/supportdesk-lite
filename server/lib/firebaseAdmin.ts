import { type App, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { type Auth, type DecodedIdToken, getAuth } from 'firebase-admin/auth';

const DEFAULT_FIREBASE_PROJECT_ID = 'supportdesk-lite-fa2b3';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
}

declare global {
  var _supportDeskFirebaseAdminApp: App | undefined;
}

export function getFirebaseProjectId(): string {
  const configured = process.env.FIREBASE_PROJECT_ID?.trim();
  return configured || DEFAULT_FIREBASE_PROJECT_ID;
}

export function getFirebaseAdminApp(): App {
  if (globalThis._supportDeskFirebaseAdminApp) {
    return globalThis._supportDeskFirebaseAdminApp;
  }

  const projectId = getFirebaseProjectId();
  const app = getApps().length > 0 ? getApp() : initializeApp({ projectId });
  globalThis._supportDeskFirebaseAdminApp = app;
  return app;
}

export function getFirebaseAdminAuth(): Auth {
  return getAuth(getFirebaseAdminApp());
}

export async function verifyFirebaseIdToken(
  token: string
): Promise<VerifiedFirebaseUser> {
  const decoded: DecodedIdToken =
    await getFirebaseAdminAuth().verifyIdToken(token);

  const rawDisplayName =
    typeof decoded.name === 'string' ? decoded.name.trim() : '';

  return {
    uid: decoded.uid,
    email: typeof decoded.email === 'string' ? decoded.email : null,
    emailVerified: decoded.email_verified === true,
    displayName: rawDisplayName ? rawDisplayName.slice(0, 160) : null,
  };
}
