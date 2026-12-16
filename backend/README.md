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
