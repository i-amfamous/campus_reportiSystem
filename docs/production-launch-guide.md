# Campus Resolve: production launch guide

This app runs as four pieces: the Vite web app, an Express API, a
PostgreSQL-compatible TiDB Cloud Starter database, and a background worker. Email and reminders depend on the worker. The web
container already proxies `/api` to the API, so keeping the web app and API on
one domain preserves the secure session cookie behavior.

## A practical hosting choice

For a first real launch, use a small Linux VPS running the repository's Docker
Compose stack, PostgreSQL-compatible TiDB Cloud Starter, and Resend for
transactional email.
Keep the web app and API on the same domain. The existing compose file stores
attachments on a persistent Docker volume; keep that volume and include it in
your backups. This is usually the simplest low-cost path for this particular
codebase because it already has a Compose deployment and private local file
storage.

Free plans are useful for a preview, not for a campus production service:

- Render offers free web services, but they sleep after inactivity. Its docs
  explicitly say free instances are not for production.
  [Render free instance limits](https://render.com/docs/free)
- TiDB Cloud Starter's PostgreSQL-compatible tier is in public preview (no
  logical replication/CDC), so use it for development and evaluation and plan a
  production-ready database before launch.
  [TiDB Cloud PostgreSQL compatibility](https://docs.pingcap.com/tidbcloud/postgresql-compatibility/)
- Supabase Free gives a managed Postgres database, but projects pause after a
  week of inactivity and the plan has no automatic backups. Use it for
  development or a demo, not the only production copy of student reports.
  [Supabase pricing](https://supabase.com/pricing)
- Cloudflare Pages is a good free static frontend host, but this project still
  needs a persistent Node API, worker, the TiDB Cloud database and private attachment
  storage. It does not replace those services.

If you want a managed platform instead of maintaining a VPS, Render can host
the frontend, API and worker as separate paid services, with the TiDB Cloud
database. Give the API a persistent disk for attachments, keep one API
instance unless storage is moved to object storage, and set the web app's API
origin/proxy configuration carefully. Avoid its free instances for the actual
launch.

## Setup, step by step

### 1. Prepare the domain and server

1. Register a domain or subdomain, for example `reports.your-campus.edu.gh`.
2. Create a Linux VPS and point the domain's DNS `A` record at its public IP.
3. Install Docker Engine and the Docker Compose plugin on the server. Allow
   inbound HTTPS (443) and SSH only; do not expose database ports to the internet.
4. Clone this repository on the server and enter its root directory.

The web container currently listens on port 80 and the API container on 4000.
Put a TLS reverse proxy such as Caddy in front of the web container so it can
issue HTTPS certificates and renew them. Do not serve real sign-ins over plain
HTTP. The API should be reachable through the web app's `/api` proxy on the
same domain.

### 2. Create the production database

Create a PostgreSQL-compatible TiDB Cloud Starter instance and copy its
TLS-enabled pgwire connection string from **Connect → PostgreSQL CLI** into
`DATABASE_URL` (append `?sslmode=require`). Use a separate database or project
for staging; do not test migrations against production. To carry over data from
an existing PostgreSQL database, see `npm run db:copy-to-tidb` in
[`operations.md`](./operations.md) §3.6.

### 3. Set secrets and production URLs

On the server, create `.env` from the template and replace all example values.
Generate a session secret with `openssl rand -hex 32`. Set the bootstrap admin
email and a unique password in a password manager. Never commit `.env` or send
secrets in chat.

Set these values for a real HTTPS hostname:

```dotenv
NODE_ENV=production
SESSION_SECRET=<output of openssl rand -hex 32>
DATABASE_URL=postgresql://<user>.postgres:<PASSWORD>@<prefix>.gateway01.us-east-1.prod.aws.pg.tidbcloud.com:5432/<DB>?sslmode=require
COMPOSE_APP_URL=https://reports.your-campus.edu.gh
COMPOSE_API_URL=https://reports.your-campus.edu.gh
COMPOSE_CORS_ORIGINS=https://reports.your-campus.edu.gh
COOKIE_SECURE=true
TRUST_PROXY=true
EMAIL_PROVIDER=resend
RESEND_API_KEY=<Resend API key>
EMAIL_FROM_NAME=Campus Resolve
EMAIL_FROM_ADDRESS=no-reply@your-verified-domain.edu.gh
BOOTSTRAP_ADMIN_EMAIL=<your administrator email>
BOOTSTRAP_ADMIN_PASSWORD=<unique strong password>
```

To enable the **Continue with Google** button, create an OAuth 2.0 Client ID
of type **Web application** in Google Cloud Console. Add the authorized
origins (exact strings, no trailing slash) to its Authorized JavaScript
origins:

```dotenv
http://localhost:5173
http://localhost:8080
https://campus-resolve-web.onrender.com
```

Set that same client ID as both `GOOGLE_CLIENT_ID` for the API and
`VITE_GOOGLE_CLIENT_ID` for the web build. Rebuild/redeploy the web
image after changing the `VITE_` value. No client secret belongs in the browser.
Google sign-in does not grant roles. An email that has no Campus
Resolve account yet creates a student account, and the new user receives a
welcome email. Existing accounts are only signed into (and accounts with a
temporary password must change it first).

Verify the sending domain with Resend before relying on account verification,
password resets, invitations or ticket notifications. `EMAIL_PROVIDER=console`
is development-only and does not deliver messages.

### 4. Launch and initialize

```bash
docker compose up -d --build
docker compose exec api npx prisma migrate deploy
docker compose exec api npm run seed:prod
docker compose ps
```

The `seed:prod` command creates required roles and initial reference data and
creates the first super administrator when needed. Sign in, confirm the admin
account, then create staff invitations from the admin area. Do not seed demo
accounts or use demo credentials in production.

### 5. Check the launch

- Open the HTTPS domain and register a test student account.
- Confirm verification email arrives and sign-in succeeds.
- Submit a test report with an attachment and check that authorized staff can
  see it while an unrelated user cannot.
- Confirm the worker is running with `docker compose ps`; inspect its logs with
  `docker compose logs worker`.
- Check `/healthz`, `/readyz`, and the admin system health page.
- Verify backups exist for both the TiDB Cloud database and the attachment volume, and do a
  restore drill before real users depend on the system.

## Keep it healthy

- Run database migrations (`npm run db:apply-migrations`) as part of each
  release, before switching traffic to code that depends on them.
- Back up the database and attachment files together. A database row without
  its uploaded file is not a usable backup.
- Keep the API to one instance while attachments use its local volume. For
  horizontal scaling, first move attachment reads/writes to shared object
  storage and test restoring those files.
- Monitor API and worker logs, email failures, database storage, and backup
  age. Set billing alerts with each provider.
- Keep a staging environment and test new releases there before production.

The existing detailed runbook is in [`operations.md`](./operations.md),
including environment settings, release order, backups and troubleshooting.
