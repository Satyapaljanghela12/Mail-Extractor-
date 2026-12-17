# Lightsail test deployment

Use a separate staging instance, DNS name, mailbox, database, S3 bucket or prefix, and approved model. These templates make no infrastructure changes. Keep all secrets out of source control. No live resources are implied by the example region or hostname.

## Provisioning and configuration

1. Use a dedicated non-root service account with Node 22.21+, npm, PM2 and Nginx. Expose HTTPS through Nginx. Limit administrative network access. Keep the internal app and database ports private. Set a test Route 53 record and provision its TLS certificate.
2. Create an empty Lightsail PostgreSQL database. Use a migration role for DDL and a restricted runtime role for table access. Configure a direct PostgreSQL connection for LISTEN, with certificate verification and the provider's trusted CA. Verify both the Prisma connection and the separate pg listener when choosing TLS options. A transaction-only pool cannot hold LISTEN state.
3. Copy the repository excluding `.env`, `.local/`, `node_modules/` and `.next/`. Install both packages with `npm run install:all` at the root. Use the [backend example](../backend/.env.example) for `backend/.env`. The [frontend example](../frontend/.env.example) contains only the server-side proxy target. Configure that before building if the Fastify origin differs from its default. Generate independent secrets. Set `APP_ORIGIN` to the exact HTTPS origin without a trailing slash. Set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, a random `SESSION_SECRET` of at least 32 characters, and `DATABASE_URL`. Restrict the environment file to the service account.
4. Set `MAIL_MODE=imap` only for an authorized test inbox. Fill `IMAP_USER`, `IMAP_PASSWORD`, `IMAP_FOLDER`, `IMAP_HOST` and `IMAP_PORT`. The requested defaults are imap.secureserver.net, 993 and INBOX. Verify the provider endpoint and third-party access policy for the specific account. TLS verification stays enabled. Use a folder containing only synthetic applications. The first connection imports existing read and unread messages.
5. Set `STORAGE=s3`, `S3_BUCKET`, `INTAKE_PREFIX` and `AWS_REGION`. Block public access, require encrypted transport and keep objects private. Keys follow `prefix/mailboxHash/messageHash/original.eml` and `file-N`. The adapter requests SSE-S3 AES256. Separate test and production retention policies. Review orphan cleanup against database references.
6. [iam.json](../deploy/iam.json) contains three policy documents keyed by service profile. Extract each document before attaching it. Replace bucket, prefix, region and model identifiers. PM2 selects the matching AWS named profile. Use scoped short-lived credentials. Avoid shared AWS access keys in .env. For strict isolation run the processes under separate OS identities with their own secret stores and permissions. The shared host example assumes trusted service processes.
7. Set `AI_PROVIDER=groq`, `GROQ_API_KEY` and `GROQ_MODEL=openai/gpt-oss-120b` on the backend. Production PM2 processes use the same settings. Keep the key out of the frontend and source control. Review [provider settings and input limits](../backend/README.md#ai-extraction) before processing applicant data. For a future Bedrock cutover set `AI_PROVIDER=bedrock`, configure `BEDROCK_MODEL` and grant the worker permission to invoke that model in the AWS region. Restart the backend after a change. Use `AI_PROVIDER=off` for deterministic parsing.
8. Start conservatively with `WORKERS=2` and `MAX_TRIES=3`. One listener monitors one mailbox. Run the following in the staging checkout after checking the target database.

```sh
npm run generate
npm run migrate
npm run lint
npm run build
pm2 start deploy/ecosystem.config.cjs
pm2 status
```

9. Adapt [nginx.conf](../deploy/nginx.conf) to the test host. Check the effective Nginx configuration with `nginx -t` before reloading staging Nginx. SSE buffering and compression are disabled on the event route. Keep request parameters and applicant data out of access, error and model logs. Configure log rotation. Save the PM2 process list and enable the host startup service after verifying health.

## Acceptance checks

* Sign in and confirm the mailbox status reports IDLE or Polling. Send an authorized synthetic email with a new subject, body, PDF and DOCX. Confirm the inbox read state stays unchanged and that the dashboard updates without reloading. Compare the source, attachment versions and extracted values.
* Reconnect the test listener after a network interruption. Ensure missed UIDs arrive once. Confirm the ten-minute scan and the manual sync button work even if IDLE is unavailable.
* Verify unauthorized API, raw email and file requests get 401. Check the S3 object encryption, access restrictions and prefix. Check that a worker cannot access unrelated buckets or models.
* With the selected provider enabled, test absent and contradictory fields and an instruction embedded in a resume. Unsupported claims should remain empty or flagged. Exercise a temporary model failure. Confirm the saved deterministic fields and bounded retry.
* Check the EventSource through Nginx, refresh after a browser reconnect, retry a partial email after editing it, and restart the worker while a job is leased. Confirm one application and preserved edits. Back up the database before migrations and validate restoration in a disposable environment.

## Rollback

Stop the test listener before the worker to halt new captures. Let active leases finish if possible. Stop the remaining intake processes and restore the prior compatible release. For an incompatible migration restore the verified staging database backup and reconcile the intake prefix before resuming. Retain the mailbox checkpoint and original messages. Never point this test installation at a production database for rollback.
