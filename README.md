# Mail-Extractor-

The **Foundryy applicant inbox** lets Super Admins read application emails, preserve original files, review structured profiles, track hiring stages and retry extractions.

[Backend](backend/README.md) · [Frontend](frontend/README.md) · [Architecture](docs/architecture.md) · [REST and events](docs/api.md) · [Staging](docs/staging.md) · [Examples](backend/samples)

![Applications from a synthetic mailbox](docs/dashboard.png)

## Run locally

The API, listener, worker, database migrations and sample files live in `backend/`. The Next.js dashboard lives in `frontend/`. Each directory has an independent package manifest, lockfile and `node_modules/`. The root package provides shortcuts and has no dependencies. Either folder can be copied and built separately.

If upgrading an existing checkout, stop the old processes first. Move the previous `.env` into `backend/`. For the local demo, move the stopped database directory, stored objects and inbox from `.local/` to `backend/.local/` before starting the services. Preserve the database credentials and skip seeding an existing database.

Use Node.js 22.21 or a compatible newer LTS, npm, and a regular user account. The development server uses ports 3000 and 4310. Embedded PostgreSQL 17 listens on 127.0.0.1 port 55439. Docker and cloud accounts are optional. Run commands from the repository root.

1. Install packages, generate local credentials and start the persistent development database in one terminal.

   ```sh
   npm run install:all
   npm run setup
   npm run generate
   npm run db
   ```

2. Wait for the local PostgreSQL ready message. In a second terminal, run the migrations and generate 24 applications through the listener's capture function and the real extraction worker.

   ```sh
   npm run migrate
   npm run seed
   npm run dev
   ```

3. Open [the dashboard](http://127.0.0.1:3000) using the exact host shown here. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `backend/.env`. Setup leaves an existing file untouched. The frontend only needs the API origin, which defaults to `http://127.0.0.1:4310`.

4. Open Aarav Mehta for the PDF preview or Priya Sharma for DOCX. Review Kabir Rao's missing number or Meera Iyer's unsupported attachment. Use the profile drawer to inspect the original, edit fields or mark a review complete. A candidate edit applies across that person's roles.

5. For a live demo, leave the dashboard open and run `npm run browser -- --delivery` with Chrome installed. Each run adds a synthetic message. Alternatively, place a new RFC 822 message in `backend/.local/inbox` using the next unused integer filename, such as `101.eml` on a fresh database. Use a higher number than every prior UID. Finish writing the file before renaming it into the inbox. Exact copies are skipped. The development listener checks for additions about every five seconds.

Stop the foreground processes with Ctrl+C. Start the database again with `npm run db` and use `npm run dev` to resume. The database, objects, generated test certificates and inbox live in `backend/.local/`. The Windows helper logs and browser screenshots live in `.local/`.

### Windows built demo

After setup, migration and seeding, stop the foreground processes. Run `npm run build`, then `./scripts/demo.ps1 start`. Stop this background demo with `./scripts/demo.ps1 stop` before rebuilding or reinstalling. The helper starts an initialized database if needed and tracks only the processes it launches. It uses process IDs and start times. After a machine restart, run the stop command to clear stale demo state. If PostgreSQL was started separately, close it separately.

## Verification

| Command | What it checks |
|---|---|
| `npm run lint` | ESLint and TypeScript for each package |
| `npm test` | Creates a uniquely named disposable local database, deploys all migrations, runs integration tests and drops only that database |
| `npm run build` | Generates Prisma Client, compiles the backend, and builds Next.js |
| `npm run browser` | Uses installed Chrome against the running seeded demo to check login, events, search, preview, email, editing controls, navigation and responsive rendering |
| `npm audit` inside each package | Checks its resolved dependency tree |

Run the database before tests. The TLS protocol test requires OpenSSL on PATH or Git for Windows with its bundled OpenSSL. It uses a loopback IMAP fixture with a temporary local trust root scoped to the listener child process. It checks IDLE, EXAMINE, BODY.PEEK, disconnect recovery and the transition to polling. The remaining tests cover parsing, accurate nulls, invalid model output, duplicate sources, multiple roles, concurrent claims and retries, manual corrections, file authorization and commit-only events.

## Runtime map

### Hiring status and pass-out year

Choose **New**, **Reviewing**, **Shortlisted**, **Interview**, **Hired** or **Rejected** from the Status dropdown in each application row. Changes save immediately and appear in the profile’s admin history. The status filter and CSV reflect the hiring stage. Email processing and review flags remain separate. Migration 006 initializes existing applications to New. A resume retry keeps the hiring stage.

Click **Pass-out year** to sort by graduation year. A dash indicates a missing year. On mobile, a graduation cap beside the position shows the year when available.

### Resume storage and position filters

The primary file store for AWS deployments is a private S3 bucket. The local demo uses the same keys in `backend/.local/objects/`. See [how resume storage works](docs/architecture.md#resume-storage).

Run `npm run migrate`, regenerate Prisma Client and run `npm run backfill` once on existing installations. The backfill reads stored email text and parsed documents. It keeps manual corrections. A missing pass-out year stays blank. Skills combine email and resume entries in source order. Repeated names are deduplicated case-insensitively.

Set `ROLE_SKILLS_JSON` to a JSON object mapping each job title to a comma-separated list of up to 30 required skills. Selecting that position sorts by distinct exact matches ignoring case. Positions without requirements and ties use newest first. The application list shows up to two skills and a count of any others. Open a candidate profile to see the college, pass-out year and complete skills list. The filter excludes education, graduation year and personal attributes from matching. The keyword counts are a reading aid. Review the original documents before making a decision.

| Process | Source | Responsibility |
|---|---|---|
| Next.js | `frontend/app/`, `frontend/components/` | Tailwind, shadcn-style Radix controls and TanStack Table. Same-origin API requests and EventSource. |
| Fastify | `backend/server/api.ts` | Signed admin sessions, Zod validation, API documentation, streaming updates and downloads |
| Listener | `backend/server/listener.ts`, `backend/server/intake.ts` | Read-only mailbox connection, reconnect, recovery sync and capture |
| Worker | `backend/server/worker.ts`, `backend/server/extract.ts`, `backend/server/document.mjs` | PostgreSQL queue, MailParser, PDF and DOCX extraction, optional Groq, Grok or Bedrock extraction and profile matching |
| Storage | `backend/server/storage.ts` | Local private files or S3 with server-side encryption |
| Persistence | `backend/prisma/` | Relational schema, constraints, queue timestamps and notification triggers |

### Matching and review rules

* Applications are grouped by lowercased email and normalized role. A follow-up with the same role keeps its own source and resume versions. Unclear roles stay separate for review. A sender is a fallback only for direct submissions. The system does not authenticate the applicant's identity.
* Missing name, reliable email, phone, education, skills or position triggers review. Other absent fields stay null. Dates are shown in UTC for application reporting. The mailbox clock uses the browser's local time.
* Source text takes precedence over model output. The worker allows only schema-valid quoted values found in the source. It flags model additions for review and never uses a model-only email to merge records. Quote matching cannot establish that a statement is true. A human must resolve conflicts.
* Application review and message extraction are separate. A reviewed application can still have a partial source job. Retrying rechecks the original, preserves admin-edited fields, and may reopen review.
* Filters and CSV export operate on the matching application list. Downloads and CSV exports contain personal information when using a real mailbox. Handle them as confidential.

## Limits and operations

Only use synthetic data until production access is approved. Defaults keep the mailbox and storage local and disable AI. The standalone app supports one configured administrator. Integrating the existing Super Admin identity and per-user audit attribution is a separate deployment step.

The listener reads all existing messages in the selected folder on the first sync. Emails larger than 25 MiB stay in the mailbox and produce a failed log entry without a downloadable source. Up to 30 files are stored separately. The first ten attachments are eligible for parsing up to 10 MiB each. Further attachments remain in the original EML. PDF previews are extracted text, with a 40-page limit. DOCX parsing checks ZIP expansion and entry count. Scanned PDFs need OCR outside this implementation. Unsupported and unreadable files remain available as downloads. The parser runs with a time and heap limit. It is not an antivirus service or a complete operating system sandbox.

If a job fails, click the **Failed extractions** card to inspect the last issue. Fix the underlying access or document problem before retrying. A repeated delivery cannot replace a captured object with different content. The worker uses bounded attempts and recovers expired leases. Monitor offline mailboxes, high queue depth, failed jobs and storage growth. Set retention, backups, malware screening and operational alerts in the test infrastructure before considering real data.
