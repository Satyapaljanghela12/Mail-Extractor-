# Foundryy applicant intake backend

This folder runs independently. It includes the Fastify API, mailbox listener, extraction worker, Prisma schema, migrations, fixtures and tests. Use Node.js 22.21 or newer and npm. Run all commands from this folder.

## First local run

In one terminal, install the locked dependencies, create private settings and start PostgreSQL.

```sh
npm ci
npm run setup
npm run db
```

Keep the database terminal open. When it reports ready, run the following in a second terminal.

```sh
npm run build
npm run migrate
npm run seed
npm start
```

Skip seeding if the database already has your applications. For later runs start the database, then run `npm start`. The default database address is `127.0.0.1:55439`. If you supply your own PostgreSQL connection through `DATABASE_URL`, skip the embedded database command.

The backend listens at `http://127.0.0.1:4310/api/v1`. The URL serves API routes. The dashboard runs separately. To verify the API without the dashboard, use an HTTP client with cookies enabled.

1. Send a POST request to `/api/v1/login` with JSON fields `email` and `password` from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the generated `.env`. Retain the session cookie.
2. Request `/api/v1/overview`, `/api/v1/applications` or `/api/v1/docs/json` using that cookie. An unauthenticated request returns HTTP 401.

## Services

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the API, listener and worker from TypeScript |
| `npm run api`, `npm run listener`, `npm run worker` | Run one service at a time from TypeScript |
| `npm run build` | Generate Prisma Client and compile the services and document parser into `dist/` |
| `npm start` | Run all three compiled services |
| `npm run lint` | Run ESLint and TypeScript checks |
| `npm test` | Use the running local PostgreSQL instance to create a disposable test database |

The local listener reads numbered email files from `.local/inbox/`. The local storage adapter keeps messages and attachments under `.local/objects/`. Keep `.env` and `.local/` private. Keep the same database password when restarting. The setup script preserves an existing `.env`.

For a separate frontend, set `APP_ORIGIN` to the exact browser origin and proxy `/api/` to this API. The default browser origin is `http://127.0.0.1:3000`. Only backend processes need database, mailbox or AWS credentials.

## AI extraction

Use the same backend settings for development and production. Confirm provider approval before processing applicant data. Use synthetic messages during tests. Keep keys in the server environment and out of the frontend, logs and source control.

For GroqCloud set `AI_PROVIDER=groq`, `GROQ_API_KEY` and `GROQ_MODEL=openai/gpt-oss-120b`. The worker requests [strict structured output](https://console.groq.com/docs/structured-outputs) from the Groq chat API. It sends up to 16,000 characters of combined subject, body and extracted document text to limit usage. This is a character budget, so actual token usage can vary. Longer inputs trigger review. Local rules still process the parsed text independently. When Groq returns HTTP 429, the worker honors the retry delay up to 24 hours within the configured attempt limit. Authentication failures trigger review without automatic retries.

For xAI Grok set `AI_PROVIDER=grok` with `XAI_API_KEY` and `GROK_MODEL`. The worker sends up to 50,000 characters to the [xAI Responses API](https://docs.x.ai/developers/rest-api-reference/inference/chat) with `store: false`.

Switch to `AI_PROVIDER=bedrock` with a Converse-compatible `BEDROCK_MODEL` and appropriate AWS permissions when ready. Use `AI_PROVIDER=off` for rules alone. Restart processes after changing settings. The worker calls one provider per eligible message, checks suggestions against the source and flags model additions for review. Failures retain rule-based fields and use the existing retry policy. No provider automatically hands documents to another provider.

Set `ROLE_SKILLS_JSON` to a JSON object mapping position titles to comma-separated required skills. The default is empty. Unconfigured positions use newest first. Skills from the email and attachments share a single list. The API accepts manual corrections as a comma-separated string.

## Recruitment screening

The listener checks sender, subject, body and attachment names in memory before saving an email or queuing extraction. A skipped UID advances the mailbox cursor. No S3 upload or model call is made for skipped messages. Oversized mail still has a processing error entry. The worker also checks previously queued messages before extraction. These rules can miss unconventional applications. For reliable testing use a subject like `Application for Cloud Engineer` or a filename like `Jane-CV.pdf`. To retry a skipped message, resend it with a clearer subject so it receives a new UID.

For earlier imports stop the listener and worker, build the backend, and run `node dist/server/screen.js --preview` from `backend/`. Use `--apply` to hide unrelated messages in the configured mailbox or `--restore` to undo exclusions there. Screening preserves edited applications and applications past the New stage. Stored originals, S3 objects and previously extracted data remain in place.
