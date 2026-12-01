import { Router, type Response } from 'express';
import {
  type AuthenticatedRequest,
  requireAuth,
} from '../middleware/requireAuth.ts';
import {
  UserSyncError,
  syncAuthenticatedUser,
} from '../services/userSync.ts';

export const meRouter = Router();

meRouter.get(
  '/',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');

    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    try {
      const user = await syncAuthenticatedUser(req.user);
      res.status(200).json({ user });
    } catch (error) {
      if (error instanceof UserSyncError) {
        res.status(error.status).json({
          error: error.message,
          code: error.code,
        });
        return;
      }

      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : 'UNKNOWN';
      console.error(`GET /api/me failed (code=${code})`);
      res.status(500).json({ error: 'Failed to load user profile.' });
    }
  }
);
