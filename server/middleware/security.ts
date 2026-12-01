import type { RequestHandler } from 'express';
import {
  type Options as RateLimitOptions,
  rateLimit,
} from 'express-rate-limit';
import helmet from 'helmet';

export interface RateLimitPolicyConfig {
  readonly windowMs: number;
  readonly limit: number;
  readonly message: string;
}

export const GENERIC_RATE_LIMIT_MESSAGE =
  'Too many requests. Please try again later.';

/**
 * Centralized rate limiting policies using express-rate-limit's in-memory store.
 * Note: MemoryStore state is local to each Node.js process instance; horizontal
 * multi-instance deployments require a shared external store (e.g., Redis).
 */
export const RATE_LIMIT_POLICIES = {
  authVerify: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 30,
    message: GENERIC_RATE_LIMIT_MESSAGE,
  },
  meSync: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 60,
    message: GENERIC_RATE_LIMIT_MESSAGE,
  },
  tickets: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 120,
    message: GENERIC_RATE_LIMIT_MESSAGE,
  },
} as const satisfies Record<string, RateLimitPolicyConfig>;

export type RateLimitGroup = keyof typeof RATE_LIMIT_POLICIES;

export type RateLimitOverrides = Partial<
  Record<RateLimitGroup, Partial<RateLimitPolicyConfig>>
>;

export interface HelmetSecurityOptions {
  isProduction: boolean;
  enableHsts?: boolean;
}

/**
 * Configures Helmet HTTP security headers according to runtime environment:
 * - Content-Security-Policy is intentionally disabled until all external
 *   sources (Google Fonts, Firebase Auth popup/APIs, Vite HMR in dev) are audited
 *   under a dedicated allowlist policy.
 * - Cross-Origin-Opener-Policy uses 'same-origin-allow-popups' so Firebase
 *   Google Sign-In popups keep cross-window messaging working.
 * - Cross-Origin-Embedder-Policy remains disabled to avoid breaking third-party
 *   font/SDK fetches that do not emit Cross-Origin-Resource-Policy headers.
 * - HSTS is disabled in HTTP development and enabled in production (assuming
 *   HTTPS TLS termination; override with ENABLE_HSTS=false for local HTTP prod tests).
 * - X-Frame-Options is disabled in development to preserve iframe previews, and
 *   set to SAMEORIGIN in production.
 */
export function createHelmetMiddleware(
  options: HelmetSecurityOptions
): RequestHandler {
  const useHsts =
    options.isProduction &&
    (options.enableHsts ?? process.env.ENABLE_HSTS !== 'false');

  return helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    strictTransportSecurity: useHsts
      ? {
          maxAge: 15_552_000,
          includeSubDomains: true,
        }
      : false,
    xFrameOptions: options.isProduction ? { action: 'sameorigin' } : false,
  });
}

export function createGroupRateLimiter(
  group: RateLimitGroup,
  overrides?: Partial<RateLimitPolicyConfig>
): RequestHandler {
  const base = RATE_LIMIT_POLICIES[group];
  const policy: RateLimitPolicyConfig = {
    windowMs: overrides?.windowMs ?? base.windowMs,
    limit: overrides?.limit ?? base.limit,
    message: overrides?.message ?? base.message,
  };

  const options: Partial<RateLimitOptions> = {
    windowMs: policy.windowMs,
    limit: policy.limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Keep Express 'trust proxy' disabled by default so req.ip uses the direct
    // TCP socket address and cannot be spoofed via Forwarded / X-Forwarded-For.
    // Disable both forwarded-header validations to prevent ValidationError noise
    // when reverse proxies (e.g. Cloud Run) attach Forwarded / X-Forwarded-For
    // without an explicitly verified proxy hop topology.
    validate: {
      xForwardedForHeader: false,
      forwardedHeader: false,
    },
    handler: (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.status(429).json({
        error: policy.message,
        code: 'RATE_LIMIT_EXCEEDED',
      });
    },
  };

  return rateLimit(options);
}
