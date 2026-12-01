import type { NextFunction, Request, Response } from 'express';
import {
  type VerifiedFirebaseUser,
  verifyFirebaseIdToken,
} from '../lib/firebaseAdmin.ts';

export interface AuthenticatedRequest extends Request {
  user?: VerifiedFirebaseUser;
}

const MAX_BEARER_TOKEN_LENGTH = 16_384;

function extractBearerToken(authorizationHeader: unknown): string | null {
  if (typeof authorizationHeader !== 'string') {
    return null;
  }

  const trimmed = authorizationHeader.trim();
  if (!trimmed) {
    return null;
  }

  const parts = trimmed.split(/\s+/);
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return null;
  }

  const token = parts[1];
  if (!token || token.length > MAX_BEARER_TOKEN_LENGTH) {
    return null;
  }

  return token;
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

function isTokenValidationFailure(code: string | null): boolean {
  if (!code) {
    return false;
  }
  return code.startsWith('auth/') && code !== 'auth/internal-error';
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res
      .status(401)
      .json({ error: 'Unauthorized: Missing or malformed Bearer token.' });
    return;
  }

  try {
    const verifiedUser = await verifyFirebaseIdToken(token);
    req.user = verifiedUser;
    next();
  } catch (error) {
    const code = getFirebaseErrorCode(error);
    if (isTokenValidationFailure(code)) {
      res.status(401).json({ error: 'Unauthorized: Invalid or expired token.' });
      return;
    }

    console.error(
      `Firebase ID token verification failed unexpectedly (code=${code ?? 'UNKNOWN'})`
    );
    res.status(500).json({ error: 'Authentication service error.' });
  }
}
