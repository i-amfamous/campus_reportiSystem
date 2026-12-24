/**
 * Applies the Prisma migration SQL files without Prisma's PostgreSQL advisory
 * lock, which PostgreSQL-compatible TiDB Cloud Starter does not implement.
 *
 * Usage:
 *   DATABASE_URL='postgresql://...?sslmode=require' node scripts/apply-migrations.mjs
 *
 * Each migration runs in its own transaction and is recorded in
 * `campus_resolve_migrations` (name + SHA-256 checksum) so reruns are safe.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS_DIR = path.join(ROOT, 'apps/api/prisma/migrations');
const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  process.stderr.write('Set DATABASE_URL before running.\n');
  process.exit(1);
}

const parsed = new URL(DATABASE_URL);
const sslmode = parsed.searchParams.get('sslmode') ?? process.env.PGSSLMODE;
const ssl = sslmode ? { rejectUnauthorized: sslmode === 'verify-full' || sslmode === 'verify-ca' } : undefined;

const client = new pg.Client({ connectionString: DATABASE_URL, ssl });

async function main() {
  await client.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS "campus_resolve_migrations" (
        "name" VARCHAR(255) NOT NULL PRIMARY KEY,
        "checksum" VARCHAR(64) NOT NULL,
        "applied_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
    const applied = new Map(
      (await client.query('SELECT "name", "checksum" FROM "campus_resolve_migrations"')).rows.map(
        (row) => [row.name, row.checksum],
      ),
    );

    const directories = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();

    // A database seeded by scripts/migrate-postgres-to-tidb.mjs already has the
    // baseline schema but no migration ledger; record the baseline as applied.
    if (applied.size === 0) {
      const existing = await client.query(
        `SELECT count(*)::int AS count FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'counters'`,
      );
      if (existing.rows[0].count > 0) {
        for (const name of directories) {
          const sql = readFileSync(path.join(MIGRATIONS_DIR, name, 'migration.sql'), 'utf8');
          const checksum = createHash('sha256').update(sql).digest('hex');
          await client.query(
            'INSERT INTO "campus_resolve_migrations" ("name", "checksum") VALUES ($1, $2)',
            [name, checksum],
          );
          applied.set(name, checksum);
          process.stdout.write(`    mark ${name} (schema already present)\n`);
        }
      }
    }

    for (const name of directories) {
      const file = path.join(MIGRATIONS_DIR, name, 'migration.sql');
      const sql = readFileSync(file, 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      if (applied.has(name)) {
        if (applied.get(name) !== checksum) {
          throw new Error(`Migration ${name} changed after it was applied`);
        }
        process.stdout.write(`    skip ${name} (already applied)\n`);
        continue;
      }
      process.stdout.write(`    apply ${name}\n`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO "campus_resolve_migrations" ("name", "checksum") VALUES ($1, $2)',
          [name, checksum],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
    process.stdout.write('Migrations up to date.\n');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack ?? error.message}\n`);
  process.exitCode = 1;
});
