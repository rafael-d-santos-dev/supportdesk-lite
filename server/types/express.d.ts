import type { VerifiedFirebaseUser } from '../lib/firebaseAdmin.ts';
import type { UserRole } from '../services/userSync.ts';

export interface ActiveUserProfile {
  id: number;
  firebaseUid: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  isActive: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: VerifiedFirebaseUser;
      currentUser?: ActiveUserProfile;
    }
  }
}
