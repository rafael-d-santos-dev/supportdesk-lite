import fs from 'node:fs/promises';
import path from 'node:path';
import { type PoolClient } from 'pg';
import { getPool } from './db.ts';

export interface MigrationRunSummary {
  applied: string[];
  skipped: string[];
}

export async function runMigrations(): Promise<MigrationRunSummary> {
  const pool = getPool();
  const migrationsDir = path.resolve(process.cwd(), 'server', 'migrations');
  const entries = await fs.readdir(migrationsDir);
  const sqlFiles = entries.filter((name) => name.endsWith('.sql')).sort();

  const applied: string[] = [];
  const skipped: string[] = [];

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(120) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const existingResult = await client.query<{ version: string }>(
      'SELECT version FROM schema_migrations'
    );
    const appliedSet = new Set(existingResult.rows.map((row) => row.version));

    for (const fileName of sqlFiles) {
      if (appliedSet.has(fileName)) {
        skipped.push(fileName);
        continue;
      }

      const filePath = path.resolve(migrationsDir, fileName);
      if (!filePath.startsWith(migrationsDir + path.sep)) {
        throw new Error(`Invalid migration path: ${fileName}`);
      }

      const sql = await fs.readFile(filePath, 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING',
          [fileName]
        );
        await client.query('COMMIT');
        applied.push(fileName);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    return { applied, skipped };
  } finally {
    if (client) {
      client.release();
    }
  }
}
