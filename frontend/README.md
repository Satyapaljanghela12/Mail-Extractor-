# Foundryy recruitment dashboard

This Next.js package has its own dependencies and builds without Prisma, database credentials or the backend source. Use Node.js 22.21 or newer. Run these commands inside this folder.

```sh
npm ci
npm run dev
```

Open [the dashboard](http://127.0.0.1:3000). Login, profiles and live updates require a running Foundryy intake API. Next.js proxies `/api/` to `http://127.0.0.1:4310` by default.

To target a different API, set `API_ORIGIN` in `.env.local` before starting development or building. Use the API origin without a path. Set the backend's `APP_ORIGIN` to the browser origin. Keep admin, database, mailbox and AWS credentials out of the frontend.

Run `npm run lint` to check the dashboard. For the optimized build run `npm run build` followed by `npm start`.
