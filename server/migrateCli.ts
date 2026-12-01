import 'dotenv/config';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getPool } from './db.ts';
import { runMigrations } from './migrate.ts';

function formatSafeMigrationError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : 'UNKNOWN';

  const isMissingDatabaseUrl =
    error instanceof Error &&
    error.message.includes('DATABASE_URL environment variable is not configured');

  return isMissingDatabaseUrl
    ? 'Failed to run database migrations: DATABASE_URL environment variable is not configured.'
    : `Failed to run database migrations (code=${code})`;
}

async function closePoolSafely(): Promise<void> {
  try {
    await getPool().end();
  } catch {
    // Pool was not initialized (e.g., DATABASE_URL missing) or already closed.
  }
}

export async function runMigrationCli(): Promise<number> {
  try {
    const summary = await runMigrations();
    console.log(
      `Database migrations completed (applied=${summary.applied.length}, skipped=${summary.skipped.length})`
    );
    await closePoolSafely();
    return 0;
  } catch (error: unknown) {
    console.error(formatSafeMigrationError(error));
    await closePoolSafely();
    return 1;
  }
}

const isEntryPoint = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(path.resolve(entry)).href;
})();

if (isEntryPoint) {
  runMigrationCli().then((exitCode) => {
    process.exit(exitCode);
  });
}
