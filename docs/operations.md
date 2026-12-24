# Campus Resolve — operations and deployment runbook

This runbook covers running Campus Resolve locally, deploying it, and the
day-to-day operations that keep the service trustworthy. It assumes the
architecture described in [`architecture.md`](./architecture.md) and the
endpoints described in [`api-reference.md`](./api-reference.md).

---

## 1. Local development

### 1.1 Prerequisites

| Requirement                                   | Version                                          |
| --------------------------------------------- | ------------------------------------------------ |
| Node.js                                       | ≥ 20.11.0                                        |
| npm                                           | ≥ 10                                             |
| PostgreSQL-compatible TiDB Cloud Starter      | connection string with `?sslmode=require`        |
| PostgreSQL (offline stand-in for local tests) | 15+ (a bundled copy is provided for development) |

Campus Resolve uses PostgreSQL-compatible TiDB Cloud Starter over pgwire v3 on
port 5432. For offline development and tests, no system-wide PostgreSQL
installation is needed: the `embedded-postgres` package ships the official
PostgreSQL binaries and `scripts/local-postgres.mjs` manages a local stand-in
cluster.

### 1.2 First run

```bash
npm install
cp .env.example .env                     # set DATABASE_URL (TiDB Cloud), SESSION_SECRET, BOOTSTRAP_ADMIN_*
node scripts/local-postgres.mjs start     # local stand-in on port 5433 for tests
npm run prisma:generate
npm run db:apply-migrations               # applies the migration SQL to DATABASE_URL
npm run seed                              # roles, departments, categories, super admin
```

The bootstrap super-administrator credentials come from `BOOTSTRAP_ADMIN_EMAIL`
and `BOOTSTRAP_ADMIN_PASSWORD` in `.env`; the seed does not print secrets. Change
`BOOTSTRAP_ADMIN_PASSWORD` before seeding anything you intend to keep.

### 1.3 Running the three processes

```bash
npm run dev:api      # Express API on http://localhost:4000
npm run dev:web      # Vite dev server on http://localhost:5173
npm run dev:worker   # background worker for reminders, escalation and email
```

The web development server proxies `/api` to `http://localhost:4000`, so the
browser only ever talks to one origin during development.

> The worker is not optional. Without it, no reminder is sent, no ticket is
> escalated and no email is delivered. Ticket creation and staff actions still
> work, but students would never hear about progress.

### 1.4 Local PostgreSQL stand-in (offline development & tests)

```bash
node scripts/local-postgres.mjs status
node scripts/local-postgres.mjs start
node scripts/local-postgres.mjs stop
node scripts/local-postgres.mjs url
```

The cluster stores its data in `.local-postgres/data` and listens on port
`5433`. Two databases are used: `campus_resolve` for development and
`campus_resolve_test` for the automated test suite.

### 1.5 Tests

```bash
npm run test:api     # Vitest against campus_resolve_test
npm run test:web     # Vitest + Testing Library
npm run verify       # lint + typecheck + API tests + production build
```

The API suite deletes every table before each test (single-table `TRUNCATE` and
`CASCADE` are not supported on TiDB Cloud Starter), so never point
`TEST_DATABASE_URL` at a database that holds real data.

---

## 2. Configuration

Every setting is read from the environment. `apps/api/.env` is used when it
exists, otherwise the root `.env` is used. See
[`.env.example`](../.env.example) for the full list with defaults.

### 2.1 Settings that must be changed before any real deployment

| Variable                            | Why it matters                                                                                                                                                                                                 |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SESSION_SECRET`                    | Derives the session and CSRF token hashes. A shared or default value lets an attacker forge sessions. Use at least 32 random characters.                                                                       |
| `DATABASE_URL`                      | Must point at the managed database, with TLS enabled.                                                                                                                                                          |
| `APP_URL`                           | The public web URL. Every email link is built from it.                                                                                                                                                         |
| `CORS_ORIGINS`                      | The exact public origin of the web app. Never use `*`.                                                                                                                                                         |
| `INSTITUTION_EMAIL_DOMAINS`         | The domains a student may register with.                                                                                                                                                                       |
| `EMAIL_PROVIDER` / `RESEND_API_KEY` | `console` never sends real email.                                                                                                                                                                              |
| `STORAGE_DIR`                       | The private attachment directory. It must not be web-accessible.                                                                                                                                               |
| `TRUST_PROXY`                       | Set to `true` only when the API really is behind a proxy.                                                                                                                                                      |
| `COOKIE_SECURE`                     | The `Secure` flag on the session cookies. Leave it on for any HTTPS deployment. Set it to `false` only for a plain-HTTP installation, because a browser refuses a `Secure` cookie that arrives over `http://`. |

### 2.2 Environment-specific defaults

| Setting          | Development             | Staging        | Production        |
| ---------------- | ----------------------- | -------------- | ----------------- |
| `NODE_ENV`       | `development`           | `staging`      | `production`      |
| `EMAIL_PROVIDER` | `console`               | `resend`       | `resend`          |
| `TRUST_PROXY`    | `false`                 | `true`         | `true`            |
| `LOG_LEVEL`      | `debug`                 | `info`         | `info`            |
| `CORS_ORIGINS`   | `http://localhost:5173` | staging origin | production origin |

In production the session cookie is marked `Secure`, so the API must be served
over HTTPS. The bundled `docker-compose.yml` serves the site on plain HTTP at
`http://localhost:8080` and therefore sets `COOKIE_SECURE=false`; turn it back
on as soon as the site is reachable over HTTPS.

---

## 3. Deployment

### 3.1 Docker Compose (single host)

`docker-compose.yml` in the repository root starts the API, the worker and the
web application against TiDB Cloud Starter:

```bash
cp .env.example .env      # set DATABASE_URL (TiDB Cloud), SESSION_SECRET, BOOTSTRAP_ADMIN_*
docker compose up -d --build
docker compose exec api node scripts/apply-migrations.mjs
docker compose exec api npm run seed:prod
docker compose ps
```

The compose file publishes the web app on `http://localhost:8080` and uses
`COMPOSE_APP_URL`, `COMPOSE_API_URL` and `COMPOSE_CORS_ORIGINS` for that origin,
so local-development values in `.env` do not leak into the containerised demo.
Set them explicitly when serving the site on a different host or port.
Attachments and backups are named volumes so that they survive a container
rebuild.

`npm run seed:prod` runs the compiled seed (`dist/seed.js`). In a checkout
without a build, `npm run seed` runs the same seed through `tsx`.

### 3.2 Managed database

```bash
npm run prisma:deploy     # applies every pending migration
npm run seed              # idempotent: safe to run on every deploy
```

`prisma migrate deploy` never drops data. Migrations are forward-only; a
rollback is a new migration.

In a container, the Prisma CLI and the compiled seed are both part of the
runtime image:

```bash
docker compose exec api npx prisma migrate deploy
docker compose exec api npm run seed:prod
```

### 3.3 Release order

1. Apply the database migration (`prisma migrate deploy`).
2. Deploy the API. It is backwards compatible with the previous web build.
3. Deploy the web application.
4. Restart the worker so it picks up the new job handlers.
5. Verify `GET /readyz` and `GET /api/v1/admin/system/health`.

### 3.4 Reverse proxy

Terminate TLS at the proxy and forward to the API. The API trusts one proxy
hop when `TRUST_PROXY=true`, which is what the per-IP rate limiters rely on.

```
example.com/         → web container (static build)
example.com/api/     → api container :4000
```

If the web application and the API share an origin, the browser sends the
session cookie for every request and no CORS configuration is required. If
they are on different origins, `CORS_ORIGINS` must list the web origin
exactly.

### 3.5 Render (free-tier demo)

The demo deployment lives in the Render workspace **Famous Tech**, project
**Campus Resolve**, environment **Production** (`evm-dcg61tu1egvs73fg2io0`).
The services were created with the Render CLI (`render services create`) and are
mirrored by [`render.yaml`](../render.yaml). The database is
**PostgreSQL-compatible TiDB Cloud Starter**
(`<prefix>.gateway01.us-east-1.prod.aws.pg.tidbcloud.com:5432`), reached over
pgwire v3 with TLS (`?sslmode=require`). Set `DATABASE_URL` to that connection
string on both `campus-resolve-api` and any worker service; the old Render
Postgres instance `campus-resolve-db` is decommissioned after the data copy.

| Resource              | Type                | Plan | URL / address                                   |
| --------------------- | ------------------- | ---- | ----------------------------------------------- |
| `campus-resolve-web`  | web service (Docker) | free | https://campus-resolve-web.onrender.com          |
| `campus-resolve-api`  | web service (Node)   | free | https://campus-resolve-api-62pj.onrender.com     |
| Database              | TiDB Cloud Starter   | free | `...pg.tidbcloud.com:5432` (PostgreSQL-compatible) |

**One origin.** The browser only talks to `campus-resolve-web`. Its nginx
image serves the Vite build and proxies `/api/` to the API with
`API_PROXY_URL`, so the session and CSRF cookies stay on one origin. The nginx
config is a template (`apps/web/nginx.conf`): the image defaults
`API_PROXY_URL` to `http://api:4000` for Docker Compose, and Render overrides
it with the API's public origin because free instances cannot receive private
network traffic. Both services run in Frankfurt, next to the database.

**Migrations and seed.** Free plans cannot use a pre-deploy command, so the
API start command runs, in order:

```bash
node scripts/apply-migrations.mjs
node apps/api/dist/seed.js
WORKER_INLINE=true node apps/api/dist/server.js
```

`prisma migrate deploy` is not used against TiDB Cloud Starter because Prisma's
PostgreSQL migration engine acquires a `pg_advisory_lock`, which TiDB Cloud
Starter does not implement. `scripts/apply-migrations.mjs` applies the same
`migration.sql` files directly over pgwire and tracks them in
`campus_resolve_migrations`.

The seed is idempotent and never resets an existing administrator password, so
running it at every boot is safe.

**Operating it.**

```bash
render deploys create srv-dcg9k8ec6qcc73e5rs20    # API
render deploys create srv-dcg9khi9lscs73c2b370    # web
render logs -r srv-dcg9k8ec6qcc73e5rs20
```

Environment variables can be changed in the dashboard, or with the Render API
(`PUT /v1/services/{id}/env-vars`); `render services update` does not expose
them. Pushes to `main` auto-deploy both services.

**Free-tier limitations.**

- The background worker is not deployed, so reminders, SLA escalation and
  email delivery do not run. `EMAIL_PROVIDER=console` records messages instead
  of sending them.
- No persistent disk: uploaded attachments and backup archives live on the
  ephemeral filesystem and disappear on redeploy or restart.
- Both services sleep after 15 minutes of inactivity; the first request
  afterwards takes up to a minute.
- PostgreSQL-compatible TiDB Cloud Starter is in public preview and is intended
  for development and evaluation, not production workloads.

To make it production-grade, add the `campus-resolve-worker` service and a
1 GB disk mounted at `/var/lib/campus-resolve/attachments` (see the commented
block in `render.yaml`), set `STORAGE_DIR` to that mount path, move off public
preview when TiDB Cloud announces GA / a production tier, and switch
`EMAIL_PROVIDER` to `resend` or `brevo` with a verified sending domain.

### 3.6 Copying existing PostgreSQL data into TiDB Cloud

TiDB Cloud Starter in public preview has no logical replication, so the final
copy requires a short maintenance window with source writes stopped. The schema
is applied first while all tables are empty (TiDB Cloud may not be able to add
a primary key to a non-empty table), then rows are copied in
parent-before-child order.

```bash
PG_DATABASE_URL='postgresql://campus_resolve:campus_resolve@localhost:5433/campus_resolve' \
TIDB_DATABASE_URL='postgresql://<user>.postgres:<PASSWORD>@<prefix>.gateway01.us-east-1.prod.aws.pg.tidbcloud.com:5432/<DB>?sslmode=require' \
  npm run db:copy-to-tidb
```

The script (`scripts/migrate-postgres-to-tidb.mjs`):

1. Generates the baseline DDL from `apps/api/prisma/schema.prisma` with
   `prisma migrate diff` and applies it to the empty TiDB database. It refuses
   to run if target tables already exist.
2. Merges duplicate rows that violate unique indexes declared by the Prisma
   schema (the existing local database had three duplicate `categories.name`
   values) and rewrites referencing foreign keys to the canonical row.
3. Copies every table in batches, then compares row counts.

Afterwards, point `DATABASE_URL` at TiDB Cloud for local development and in
Render, run `npm run seed` (idempotent), restart the API and worker, and verify
tickets, messages, users and jobs in the app.

---

## 4. The background worker

The worker is a separate process from the API and can be scaled horizontally.
It claims jobs with a compare-and-swap `UPDATE … WHERE status = 'PENDING'`,
which is atomic on TiDB Cloud Starter (unlike PostgreSQL's
`FOR UPDATE SKIP LOCKED`), so two workers never process the same job.

```bash
npm run dev:worker          # development
npm run start:worker --workspace @campus-resolve/api   # production
```

| Environment variable      | Meaning                                                    |
| ------------------------- | ---------------------------------------------------------- |
| `WORKER_POLL_INTERVAL_MS` | How long the worker sleeps between ticks. Default `30000`. |
| `WORKER_BATCH_SIZE`       | Jobs claimed per tick. Default `25`.                       |
| `WORKER_MAX_ATTEMPTS`     | Attempts before a job is marked `FAILED`. Default `5`.     |
| `WORKER_ID`               | Instance name used in the logs. Auto-generated when blank. |

### 4.1 Stale job recovery

A worker that is killed mid-job leaves the job in `RUNNING`. On its next tick
every worker calls `recoverStaleJobs()`, which returns jobs that have been
`RUNNING` for longer than twice the poll interval back to `PENDING`. No
operator action is required after a crash or a deploy.

### 4.2 What the worker does

| Job                     | Effect                                                         |
| ----------------------- | -------------------------------------------------------------- |
| `NOTIFICATION_DELIVERY` | Sends an email and records the attempt.                        |
| `TICKET_REMINDER`       | Sends the staff reminder and schedules the next one.           |
| `SLA_FIRST_RESPONSE`    | Flags an unanswered report as overdue and escalates it.        |
| `SLA_RESOLUTION`        | Flags an unresolved report as overdue and escalates it.        |
| `ESCALATION`            | Notifies the department head and records the escalation event. |
| `TICKET_AUTO_CLOSE`     | Closes a resolved report after the auto-close window.          |

---

## 5. Routine operations

### 5.1 Daily checks

1. `GET /api/v1/admin/system/health` — `jobs.failed` and `notifications.failed`
   should be zero.
2. The operations dashboard (`/admin/dashboard`) — look for a rising
   `unassigned` or `overdue` count.
3. The audit trail (`/admin/audit`) — review role changes and account
   suspensions.

### 5.2 Failed notifications

Notifications are only marked `SENT` when the provider confirmed delivery. A
provider outage therefore shows up as `notifications.failed > 0` and the
related report is unaffected.

To retry them:

```bash
curl -X POST https://example.com/api/v1/admin/system/retry-failed-notifications \
  -H 'Cookie: campus_session=…' -H 'X-CSRF-Token: …'
```

The endpoint re-queues up to 200 failed notifications with fresh dedupe keys.
The UI exposes the same action on the operations dashboard.

### 5.3 Failed jobs

A job that exhausts `WORKER_MAX_ATTEMPTS` is marked `FAILED` and stops being
retried automatically. Investigate the error, fix the cause, then requeue the
job by setting its status back to `PENDING`:

```sql
UPDATE jobs SET status = 'PENDING', run_at = now() WHERE id = '<job id>';
```

### 5.4 Re-running the seed

`npm run seed` is idempotent. It upserts roles, permissions, departments,
categories and service targets, and creates the bootstrap super administrator
only when no super administrator exists. It never deletes data.

### 5.5 Backups

Back up two things:

- the database (`pg_dump`), and
- `STORAGE_DIR`, the attachment directory.

Both must be restored together: an attachment row without its file is a broken
document, and a file without its row is unreachable.

A typical nightly job (TiDB Cloud Starter also provides console backups):

```bash
pg_dump --no-owner --no-privileges "$DATABASE_URL" | gzip > "backup-$(date +%F).sql.gz"
tar czf "attachments-$(date +%F).tar.gz" "$STORAGE_DIR"
```

When restoring a full dump into an empty TiDB Cloud Starter database, import the
schema first (`pg_dump --schema-only --no-owner --no-privileges | psql`), then
the data (`pg_dump --data-only --no-owner --no-privileges | psql`), because
TiDB Cloud Starter may not be able to add a primary key to a non-empty table.

---

## 6. Incident playbooks

### 6.1 A student says their report disappeared

1. Search for the reference number in the database and in the audit trail.
2. If the row exists, check `status`. `WITHDRAWN` means the student withdrew
   it; the history records the reason.
3. If the row is missing, check the application logs for the request id the
   student has. The `tickets` table is never hard-deleted, so a missing row
   means the request never reached the insert.

### 6.2 Reminders are not being sent

1. Confirm the worker is running (`docker compose ps` or the process list).
2. `GET /api/v1/admin/system/health` — look at `jobs.pending`. A growing
   `pending` count with no delivery means the worker is not ticking.
3. Check the system settings: `remindersPaused` suspends every reminder.
4. Check `reminderIntervalMinutes` on the department's service target.

### 6.3 Emails are not arriving

1. `GET /api/v1/admin/system/health` — `emailProvider` shows the active
   provider and `notifications.failed` shows the failures.
2. `SELECT last_error FROM notifications WHERE status = 'FAILED'` shows the
   provider response.
3. With `EMAIL_PROVIDER=console` the rendered message is stored on the
   notification record in the `rendered` field of its payload. This is the
   fastest way to confirm the template is correct.
4. With `EMAIL_PROVIDER=resend`, confirm `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS`
   and that the domain is verified with the provider.

### 6.4 A staff member cannot see a report

1. Confirm the ticket's department matches the officer's active membership.
2. `SELECT * FROM department_memberships WHERE "userId" = '<id>'` — check
   `is_active`.
3. Confirm the account status is `ACTIVE`; a suspended account has its
   sessions revoked.
4. The work queue is scoped server-side. A report that is genuinely missing
   from the queue is a scoping bug, not a permission bug.

---

## 7. Security checklist

Before a production launch:

- [ ] `SESSION_SECRET` is a unique random string of at least 32 characters and
      is not the example value.
- [ ] `NODE_ENV=production`, so the session cookie is `Secure` and `HttpOnly`.
- [ ] The API is only reachable over HTTPS, directly or through a trusted proxy.
- [ ] `CORS_ORIGINS` lists the exact web origin and nothing else.
- [ ] `EMAIL_PROVIDER=resend` with a valid key, or a deliberate decision to
      stay on `console`.
- [ ] `STORAGE_DIR` is outside every web root and is not served by the web
      server.
- [ ] `TRUST_PROXY=true` only when a proxy is really in front of the API.
- [ ] The bootstrap super-administrator password has been changed.
- [ ] `DATABASE_URL` uses TLS and a least-privilege application role.
- [ ] Backups of the database and the attachment directory are scheduled and
      have been restored at least once.
- [ ] `npm run verify` passes on the release commit.

---

## 8. Troubleshooting

| Symptom                                           | Likely cause                                              | Action                                                                               |
| ------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `500` on every request                            | Database unreachable                                      | Check `GET /readyz` and `DATABASE_URL`.                                              |
| `403 CSRF_FAILED`                                 | The web app is on an origin that is not in `CORS_ORIGINS` | Add the exact origin, including the scheme.                                          |
| `403 EMAIL_NOT_VERIFIED`                          | The account never used its verification link              | Resend the verification email; admins can re-send it.                                |
| `423 ACCOUNT_LOCKED`                              | Too many failed sign-ins                                  | Wait for the lock to expire, or unlock the account in the database.                  |
| Attachments download as `404`                     | The storage directory moved or was wiped                  | Restore `STORAGE_DIR` from the backup.                                               |
| The web app loads but every call fails with `401` | The session cookie is not being sent                      | Check `SameSite`, the `Secure` flag and whether the API and web app share an origin. |
| The worker is idle and jobs stay `PENDING`        | The worker is not running                                 | Start it; check `WORKER_POLL_INTERVAL_MS` and the worker logs.                       |
