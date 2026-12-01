import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { UserRole } from '../services/userSync.ts';

function normalizeAllowedRoles(
  rolesOrArray: ReadonlyArray<UserRole | readonly UserRole[]>
): Set<UserRole> {
  const normalized = new Set<UserRole>();
  for (const item of rolesOrArray) {
    if (Array.isArray(item)) {
      for (const nested of item) {
        normalized.add(nested);
      }
    } else {
      normalized.add(item as UserRole);
    }
  }
  return normalized;
}

export function requireRole(...allowedRoles: readonly UserRole[]): RequestHandler;
export function requireRole(allowedRoles: readonly UserRole[]): RequestHandler;
export function requireRole(
  ...allowedRoles: ReadonlyArray<UserRole | readonly UserRole[]>
): RequestHandler {
  const allowedSet = normalizeAllowedRoles(allowedRoles);

  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('Cache-Control', 'no-store');

    const currentUser = req.currentUser;
    if (
      !currentUser ||
      currentUser.isActive !== true ||
      allowedSet.size === 0 ||
      !allowedSet.has(currentUser.role)
    ) {
      res.status(403).json({
        error: 'Forbidden: You do not have permission to perform this action.',
        code: 'FORBIDDEN',
      });
      return;
    }

    next();
  };
}
