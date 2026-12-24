/**
 * Copies the current PostgreSQL database into a PostgreSQL-compatible TiDB Cloud
 * Starter instance (pgwire v3) using only the PostgreSQL wire protocol.
 *
 * Why not `prisma migrate deploy` on TiDB Cloud? Prisma's PostgreSQL migration
 * engine takes a pg_advisory_lock, which TiDB Cloud Starter does not implement.
 * Instead we generate the baseline DDL from the Prisma schema with
 * `prisma migrate diff` and apply it to the empty TiDB database before copying
 * rows, which matches TiDB's documented "schema first, data second" migration
 * requirement.
 *
 * Usage:
 *   PG_DATABASE_URL='postgresql://...' TIDB_DATABASE_URL='postgresql://...?sslmode=require' \
 *     node scripts/migrate-postgres-to-tidb.mjs
 *
 * Stop application writes to the source before the final copy (TiDB Cloud
 * Starter in public preview does not offer logical replication/CDC).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_URL = process.env.PG_DATABASE_URL;
const TARGET_URL = process.env.TIDB_DATABASE_URL;

// Child tables before parent tables (the order used to clear data in tests).
const DELETE_ORDER = [
  'notification_attempts',
  'notifications',
  'reminder_occurrences',
  'jobs',
  'escalation_events',
  'student_feedback',
  'ticket_history',
  'ticket_attachments',
  'ticket_messages',
  'tickets',
  'academic_periods',
  'visits',
  'visitors',
  'department_holidays',
  'department_business_hours',
  'department_service_targets',
  'categories',
  'department_memberships',
  'audit_logs',
  'system_settings',
  'sessions',
  'password_reset_tokens',
  'email_verification_tokens',
  'user_roles',
  'role_permissions',
  'permissions',
  'roles',
  'users',
  'departments',
  'counters',
];

// Parents before children so every foreign key resolves during the copy.
const TABLES = [...DELETE_ORDER].reverse();
const BATCH_SIZE = 200;

if (!SOURCE_URL || !TARGET_URL) {
  process.stderr.write(
    'Set PG_DATABASE_URL (source) and TIDB_DATABASE_URL (target) before running.\n',
  );
  process.exit(1);
}

function clientFor(url) {
  const parsed = new URL(url);
  const sslmode = parsed.searchParams.get('sslmode') ?? process.env.PGSSLMODE;
  const ssl = sslmode
    ? {
        rejectUnauthorized: sslmode === 'verify-full' || sslmode === 'verify-ca',
        ca: process.env.PGSSLROOTCERT ? readFileSync(process.env.PGSSLROOTCERT, 'utf8') : undefined,
      }
    : undefined;
  return new pg.Client({ connectionString: url, ssl });
}

/** Formats values the same way for both PostgreSQL and TiDB's pgwire layer. */
function formatValue(value, columnType) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    // TIMESTAMP(3) columns are stored in UTC without a zone suffix.
    if (columnType === 'date') return value.toISOString().slice(0, 10);
    return value.toISOString().replace('T', ' ').replace('Z', '');
  }
  if (columnType === 'json' || columnType === 'jsonb' || typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

/** Reads UNIQUE INDEX and FOREIGN KEY definitions from Prisma-generated DDL. */
function parseSchemaConstraints(sql) {
  const unique = [];
  const foreignKeys = [];
  for (const line of sql.split('\n')) {
    const uq = line.match(/^CREATE UNIQUE INDEX "[^"]+" ON "([^"]+)"\("([^"]+)"\);$/);
    if (uq) unique.push({ table: uq[1], column: uq[2] });
    const fk = line.match(
      /^ALTER TABLE "([^"]+)" ADD CONSTRAINT "[^"]+" FOREIGN KEY \("([^"]+)"\) REFERENCES "([^"]+)"\("([^"]+)"\)/,
    );
    if (fk) {
      foreignKeys.push({ table: fk[1], column: fk[2], parentTable: fk[3], parentColumn: fk[4] });
    }
  }
  return { unique, foreignKeys };
}

async function main() {
  const source = clientFor(SOURCE_URL);
  const target = clientFor(TARGET_URL);
  await source.connect();
  await target.connect();

  try {
    const schemaSql = execFileSync(
      'npx',
      [
        'prisma',
        'migrate',
        'diff',
        '--from-empty',
        '--to-schema-datamodel',
        'apps/api/prisma/schema.prisma',
        '--script',
      ],
      { cwd: ROOT, env: { ...process.env, DATABASE_URL: TARGET_URL }, encoding: 'utf8' },
    );

    process.stdout.write('==> 1/3 Applying Prisma baseline schema to TiDB Cloud\n');
    const existing = await target.query(
      `SELECT count(*)::int AS count FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'counters'`,
    );
    if (existing.rows[0].count > 0) {
      throw new Error(
        'Target already contains application tables. Use an empty database; ' +
          'applying constraints before data is loaded is required on TiDB Cloud.',
      );
    }
    await target.query(schemaSql);

    const { unique, foreignKeys } = parseSchemaConstraints(schemaSql);
    const foreignKeysByTable = new Map();
    for (const fk of foreignKeys) {
      if (!foreignKeysByTable.has(fk.table)) foreignKeysByTable.set(fk.table, []);
      foreignKeysByTable.get(fk.table).push(fk);
    }

    // The source PostgreSQL database may lack unique indexes that the Prisma
    // schema declares (e.g. categories.name). Merge any duplicate rows into the
    // oldest one and rewrite referencing foreign keys so the copy stays lossless.
    const remaps = new Map();
    const skipped = new Map();
    for (const { table, column } of unique) {
      const dupes = await source.query(
        `SELECT "${column}" AS val,
                (array_agg("id" ORDER BY "id"))[1] AS canonical,
                (array_agg("id" ORDER BY "id"))[2:] AS duplicates
           FROM "${table}" GROUP BY "${column}" HAVING count(*) > 1`,
      );
      for (const row of dupes.rows) {
        if (row.val === null || row.val === undefined) continue;
        if (!remaps.has(table)) remaps.set(table, new Map());
        if (!remaps.get(table).has(column)) remaps.get(table).set(column, new Map());
        if (!skipped.has(table)) skipped.set(table, new Set());
        for (const dupId of row.duplicates) {
          remaps.get(table).get(column).set(dupId, row.canonical);
          skipped.get(table).add(dupId);
        }
        process.stdout.write(
          `    deduped ${table}.${column}: merged ${row.duplicates.length} row(s) into ${row.canonical}\n`,
        );
      }
    }

    process.stdout.write('==> 2/3 Copying rows\n');
    for (const table of TABLES) {
      const columns = await source.query(
        `SELECT column_name, data_type FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
        [table],
      );
      if (columns.rowCount === 0) {
        throw new Error(`Table "${table}" is missing from the source database`);
      }
      const names = columns.rows.map((row) => row.column_name);
      const types = new Map(columns.rows.map((row) => [row.column_name, row.data_type]));
      const rows = await source.query(`SELECT * FROM "${table}"`);
      const prepared = rows.rows
        .filter((row) => !skipped.get(table)?.has(row.id))
        .map((row) => {
          for (const fk of foreignKeysByTable.get(table) ?? []) {
            const map = remaps.get(fk.parentTable)?.get(fk.parentColumn);
            if (map && row[fk.column] != null && map.has(String(row[fk.column]))) {
              row[fk.column] = map.get(String(row[fk.column]));
            }
          }
          return row;
        });
      let copied = 0;
      for (let offset = 0; offset < prepared.length; offset += BATCH_SIZE) {
        const slice = prepared.slice(offset, offset + BATCH_SIZE);
        const placeholders = [];
        const values = [];
        for (const row of slice) {
          const rowPlaceholders = names.map((name) => {
            values.push(formatValue(row[name], types.get(name)));
            return `$${values.length}`;
          });
          placeholders.push(`(${rowPlaceholders.join(', ')})`);
        }
        const columnList = names.map((name) => `"${name}"`).join(', ');
        await target.query(
          `INSERT INTO "${table}" (${columnList}) VALUES ${placeholders.join(', ')}`,
          values,
        );
        copied += slice.length;
      }
      process.stdout.write(`    ${table}: ${copied}\n`);
    }

    process.stdout.write('==> 3/3 Verifying row counts\n');
    let mismatches = 0;
    for (const table of TABLES) {
      const src = await source.query(`SELECT count(*)::bigint AS count FROM "${table}"`);
      const dst = await target.query(`SELECT count(*)::bigint AS count FROM "${table}"`);
      const expected = String(Number(src.rows[0].count) - (skipped.get(table)?.size ?? 0));
      const dstCount = String(dst.rows[0].count);
      if (expected !== dstCount) {
        process.stderr.write(`MISMATCH ${table}: expected=${expected} target=${dstCount}\n`);
        mismatches += 1;
      }
    }
    if (mismatches > 0) {
      throw new Error(`${mismatches} table(s) had different row counts`);
    }
    process.stdout.write('Migration complete. Point DATABASE_URL at TiDB Cloud and restart the app.\n');
  } finally {
    await source.end();
    await target.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack ?? error.message}\n`);
  process.exitCode = 1;
});
