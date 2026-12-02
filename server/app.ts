import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import {
  createGroupRateLimiter,
  createHelmetMiddleware,
  type RateLimitOverrides,
} from './middleware/security.ts';
import { authRouter } from './routes/auth.ts';
import { meRouter } from './routes/me.ts';
import { ticketsRouter } from './routes/tickets.ts';

export type TrustProxySetting = false | 1;

export interface CreateApiAppOptions {
  isProduction?: boolean;
  enableHsts?: boolean;
  rateLimits?: RateLimitOverrides;
  trustProxy?: TrustProxySetting;
}

export function resolveTrustProxy(
  explicitTrustProxy?: TrustProxySetting,
  env: Record<string, string | undefined> = process.env
): TrustProxySetting {
  if (explicitTrustProxy !== undefined) {
    if (explicitTrustProxy !== false && explicitTrustProxy !== 1) {
      throw new Error(
        'Invalid trustProxy setting. Only false or 1 is permitted.'
      );
    }
    return explicitTrustProxy;
  }

  return env.VERCEL === '1' ? 1 : false;
}

export function createApiApp(options?: CreateApiAppOptions): Express {
  const isProduction =
    options?.isProduction ?? process.env.NODE_ENV === 'production';
  const trustProxy = resolveTrustProxy(options?.trustProxy);
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  app.use(
    createHelmetMiddleware({
      isProduction,
      enableHsts: options?.enableHsts,
    })
  );

  app.use(express.json({ limit: '64kb' }));
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(400).json({ error: 'Invalid JSON payload.' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      service: 'supportdesk-lite',
      timestamp: new Date().toISOString(),
    });
  });

  app.use(
    '/api/auth/verify',
    createGroupRateLimiter('authVerify', options?.rateLimits?.authVerify)
  );
  app.use('/api/auth', authRouter);
  app.use(
    '/api/me',
    createGroupRateLimiter('meSync', options?.rateLimits?.meSync),
    meRouter
  );
  app.use(
    '/api/tickets',
    createGroupRateLimiter('tickets', options?.rateLimits?.tickets),
    ticketsRouter
  );

  app.use('/api', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'API route not found' });
  });

  return app;
}
