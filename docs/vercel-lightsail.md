# Vercel and Lightsail demo

The Vercel project contains only `frontend/`. Its Next.js rewrite proxies `/api/*` to the HTTPS API on Lightsail. Nginx forwards API calls and the event stream to Fastify on loopback. PM2 runs Fastify, the IMAP listener and the worker. The browser receives an HTTP-only session cookie on the dashboard origin. Database, IMAP, S3 and model credentials stay on the server.

## Infrastructure

The [Lightsail template](../deploy/lightsail.yaml) provisions an Ubuntu API server, a static IPv4 address and a private managed PostgreSQL database in the same region. Reuse the existing private S3 bucket. In Stockholm (`eu-north-1`), select the Linux bundle with public IPv4, a PostgreSQL blueprint and a standard database bundle. Supply an existing Lightsail key pair in that region and the administrator's public IPv4 with a /32 suffix. Use the template only for a new installation.

The $7 server and $15 database have a combined [list price](https://aws.amazon.com/lightsail/pricing/) of $22 per month before taxes, storage and other usage charges. Use synthetic data only because this database tier lacks encryption at rest. The template retains the database if the stack is removed. To stop billing after the demo, check for retained databases, snapshots and detached addresses and remove them once their data is no longer needed.

## Lightsail managed PostgreSQL

Keep public access off and automated backups on. Once the database is available, use its private endpoint on port 5432 from the Lightsail server. Use a dedicated runtime role on the `foundryy` database. Run migrations with the migration account, then grant the runtime role schema usage, table read/write access and sequence usage. Exclude `_prisma_migrations` from runtime privileges. The local demo keeps its own database.

Set `DATABASE_URL` in the private server environment. Percent-encode the credentials, require TLS with server certificate verification and limit Prisma to two connections per process. The API also opens a persistent PostgreSQL session for LISTEN. Verify both connections before starting the listener.

## Connect the two services

1. Point the API DNS record at the static IPv4. Obtain a valid TLS certificate for that hostname. A test without custom DNS can use a [short-lived IP certificate](https://letsencrypt.org/2026/03/11/shorter-certs-certbot) with automatic renewal and Nginx reloads.
2. On Lightsail install Node.js 22.21 or newer, npm, PM2 and Nginx. Copy the release's `backend/` and `deploy/` directories with the same relative paths into a dedicated service account's directory. The firewall should expose HTTP and HTTPS publicly and restrict SSH to the administrator. Fastify listens on loopback. Use [the API-only Nginx site](../deploy/lightsail-api.conf), substituting the certificate host for every `API_HOST`. Check the certificate paths and run `sudo nginx -t` before reload.
3. Create a separate Vercel project with root directory `frontend`. Use the Next.js preset and set the build environment variable `API_ORIGIN` to the public HTTPS origin with no path. Redeploy after changing it. Supply only this variable to Vercel. Without it, the hosted page shows a setup notice. Keep preview environments separate from any production API.
4. On Lightsail create a private `backend/.env` from the example. Set `APP_ORIGIN` to the API HTTPS origin during backend testing, then change it to the exact stable Vercel URL with scheme and no trailing slash. Set fresh admin credentials and a random session secret. Keep the migration password out of the running services.
5. Use the existing test bucket with `STORAGE=s3`, `AWS_REGION=eu-north-1` and the authorized prefix `foundryy-test/intake`. Configure AWS profiles `intake-api`, `intake-worker` and `intake-listener` for the service account with read, read/write and write access respectively. Scope the [policy examples](../deploy/iam.json) to the bucket and prefix. Omit Bedrock permissions when using Groq.
6. Set `AI_PROVIDER=groq` with a dedicated server key and `GROQ_MODEL=openai/gpt-oss-120b`. Choose `MAIL_MODE=imap`, `IMAP_FOLDER=Foundryy-Dev-Test` and the authorized test mailbox. Use synthetic documents only. A new database starts at the first UID. Stop the local test listener before starting the hosted one to prevent duplicate processing across databases. Keep the recruitment inbox disconnected during this demo.

Run the following on the server from the extracted release directory with the deployment database settings in place. Skip seeding.

```sh
cd backend
npm ci
npm run build
# Use a short-lived shell variable with the private migration URI for this step.
DATABASE_URL="${MIGRATION_URL:?missing migration URI}" npm run migrate
unset MIGRATION_URL
cd ..
pm2 start deploy/ecosystem.api.config.cjs --only intake-api
```

Check that `/api/v1/overview` returns 401 through both the API and dashboard before login. Verify the runtime credentials and the test mailbox folder before starting ingestion.

```sh
pm2 start deploy/ecosystem.api.config.cjs --only intake-worker
pm2 start deploy/ecosystem.api.config.cjs --only intake-listener
pm2 status
pm2 save
```

Configure PM2 startup for the service account. Verify recovery after restart. Confirm login and live updates through the stable Vercel URL. Use one synthetic message with skills in both the body and PDF. Check the merged list, file preview and status change. Confirm a refresh preserves the change. Test logout and confirm anonymous attachment access returns 401.

For rollback stop the new listener, let active jobs finish, stop the worker and API and restore the prior release. Preserve the database, mailbox checkpoint and original files. Re-enable the local test listener only after the hosted listener stops.
