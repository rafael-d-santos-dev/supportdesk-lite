import { Pool, type PoolClient } from 'pg';

declare global {
  var _supportDeskPgPool: Pool | undefined;
}

export const DEFAULT_STANDALONE_POOL_MAX = 10;
export const DEFAULT_VERCEL_POOL_MAX = 3;
export const MIN_PG_POOL_MAX = 1;
export const MAX_PG_POOL_MAX = 20;

export function isVercelRuntime(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.VERCEL === '1';
}

export function resolvePgPoolMax(
  env: Record<string, string | undefined> = process.env
): number {
  const rawMax = env.PG_POOL_MAX;
  if (rawMax === undefined || rawMax.trim() === '') {
    return isVercelRuntime(env)
      ? DEFAULT_VERCEL_POOL_MAX
      : DEFAULT_STANDALONE_POOL_MAX;
  }

  const trimmed = rawMax.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(
      `Invalid PG_POOL_MAX environment variable ("${trimmed}"). Expected an integer between ${MIN_PG_POOL_MAX} and ${MAX_PG_POOL_MAX}.`
    );
  }

  const parsed = Number.parseInt(trimmed, 10);
  if (
    !Number.isSafeInteger(parsed) ||
    parsed < MIN_PG_POOL_MAX ||
    parsed > MAX_PG_POOL_MAX
  ) {
    throw new Error(
      `Invalid PG_POOL_MAX environment variable ("${trimmed}"). Expected an integer between ${MIN_PG_POOL_MAX} and ${MAX_PG_POOL_MAX}.`
    );
  }

  return parsed;
}

export function resolvePoolConfig(
  env: Record<string, string | undefined> = process.env
) {
  const connectionString = env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is not configured.');
  }

  return {
    connectionString,
    max: resolvePgPoolMax(env),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  };
}

export function getPool(): Pool {
  if (globalThis._supportDeskPgPool) {
    return globalThis._supportDeskPgPool;
  }

  const pool = new Pool(resolvePoolConfig(process.env));

  pool.on('error', (error: unknown) => {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : 'UNKNOWN';
    console.error(`PostgreSQL idle pool error (code=${code})`);
  });

  globalThis._supportDeskPgPool = pool;
  return pool;
}

export async function testDatabaseConnection(): Promise<boolean> {
  const pool = getPool();
  let client: PoolClient | undefined;

  try {
    client = await pool.connect();
    const result = await client.query<{ connection_test: number }>(
      'SELECT 1 AS connection_test'
    );
    return result.rows[0]?.connection_test === 1;
  } finally {
    if (client) {
      client.release();
    }
  }
}
