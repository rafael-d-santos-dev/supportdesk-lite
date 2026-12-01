import { Pool, type PoolClient } from 'pg';

declare global {
  var _supportDeskPgPool: Pool | undefined;
}

export function getPool(): Pool {
  if (globalThis._supportDeskPgPool) {
    return globalThis._supportDeskPgPool;
  }

  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is not configured.');
  }

  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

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
