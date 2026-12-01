import 'dotenv/config';
import fs from 'node:fs';
import {
  createServer as createHttpServer,
  type Server as HttpServer,
} from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { runMigrations } from './server/migrate.ts';
import {
  createGroupRateLimiter,
  createHelmetMiddleware,
  type RateLimitOverrides,
} from './server/middleware/security.ts';
import { authRouter } from './server/routes/auth.ts';
import { meRouter } from './server/routes/me.ts';
import { ticketsRouter } from './server/routes/tickets.ts';

const HOST = '0.0.0.0';
const DEFAULT_PORT = 3000;

export function resolvePort(
  rawPort: string | undefined = process.env.PORT
): number {
  if (rawPort === undefined || rawPort.trim() === '') {
    return DEFAULT_PORT;
  }

  const trimmed = rawPort.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(
      `Invalid PORT environment variable ("${trimmed}"). Expected an integer between 1 and 65535.`
    );
  }

  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(
      `Invalid PORT environment variable ("${trimmed}"). Expected an integer between 1 and 65535.`
    );
  }

  return parsed;
}

export interface CreateServerAppOptions {
  isProduction?: boolean;
  httpServer?: HttpServer;
  distDir?: string;
  enableHsts?: boolean;
  rateLimits?: RateLimitOverrides;
}

export async function createServerApp(
  options?: CreateServerAppOptions
): Promise<{
  app: Express;
  httpServer: HttpServer;
  isProduction: boolean;
  close: () => Promise<void>;
}> {
  const isProduction =
    options?.isProduction ?? process.env.NODE_ENV === 'production';
  const app = express();
  const httpServer = options?.httpServer ?? createHttpServer(app);

  app.disable('x-powered-by');
  app.set('trust proxy', false);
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

  if (isProduction) {
    const distDir = options?.distDir ?? path.resolve(process.cwd(), 'dist');
    const distIndexPath = path.join(distDir, 'index.html');

    if (!fs.existsSync(distIndexPath)) {
      throw new Error(
        `Production frontend build not found at ${distIndexPath}. Run "npm run build" first.`
      );
    }

    app.use(express.static(distDir, { index: false }));

    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) {
        next();
        return;
      }

      if (req.path.startsWith('/assets/')) {
        res.status(404).json({ error: 'Asset not found.' });
        return;
      }

      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(distIndexPath);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(process.env.DISABLE_HMR !== 'true'
          ? { hmr: { server: httpServer } }
          : {}),
      },
      appType: 'spa',
    });

    app.use(vite.middlewares);

    return {
      app,
      httpServer,
      isProduction,
      close: async () => {
        await vite.close();
        if (httpServer.listening) {
          await new Promise<void>((resolve, reject) => {
            httpServer.close((err) => {
              if (err) reject(err);
              else resolve();
            });
          });
        }
      },
    };
  }

  return {
    app,
    httpServer,
    isProduction,
    close: async () => {
      if (httpServer.listening) {
        await new Promise<void>((resolve, reject) => {
          httpServer.close((err) => {
            if (err) reject(err);
            else resolve();
          });
        });
      }
    },
  };
}

export function shouldRunMigrationsOnStartup(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.SKIP_MIGRATIONS?.trim().toLowerCase() !== 'true';
}

export async function startServer(): Promise<HttpServer> {
  const port = resolvePort(process.env.PORT);
  if (shouldRunMigrationsOnStartup()) {
    const migrationSummary = await runMigrations();
    console.log(
      `Database migrations verified (applied=${migrationSummary.applied.length}, skipped=${migrationSummary.skipped.length})`
    );
  } else {
    console.log(
      'Database startup migrations skipped (SKIP_MIGRATIONS=true). Run "npm run migrate:prod" before starting.'
    );
  }

  const { httpServer, isProduction } = await createServerApp();

  await new Promise<void>((resolve) => {
    httpServer.listen(port, HOST, () => {
      console.log(
        `SupportDesk Lite ${isProduction ? 'production' : 'dev'} server listening on http://${HOST}:${port}`
      );
      resolve();
    });
  });

  return httpServer;
}

const isEntryPoint = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(path.resolve(entry)).href;
})();

if (isEntryPoint) {
  startServer().catch((error: unknown) => {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : 'UNKNOWN';
    const isSafeStartupMessage =
      error instanceof Error &&
      (error.message.startsWith('Invalid PORT environment variable') ||
        error.message.startsWith('Production frontend build not found'));
    console.error(
      isSafeStartupMessage
        ? `Failed to start Express server: ${error.message}`
        : `Failed to start Express server (code=${code})`
    );
    process.exit(1);
  });
}
