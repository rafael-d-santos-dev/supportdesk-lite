import { Router, type Response } from 'express';
import {
  type AuthenticatedRequest,
  requireAuth,
} from '../middleware/requireAuth.ts';

export const authRouter = Router();

authRouter.post(
  '/verify',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');

    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    res.status(200).json({
      authenticated: true,
      uid: req.user.uid,
      email: req.user.email,
      emailVerified: req.user.emailVerified,
    });
  }
);
