# SimTrace Deployment — Canonical Runtime

## Web

Build the Vite SPA with Node.js 22:

```bash
npm ci
npm run type-check
npm run build
```

Set the browser-visible API endpoint as:

```text
VITE_API_URL=https://your-api.example
```

Optional browser-visible endpoints use `VITE_SOCKET_URL`, `VITE_STRIPE_PUBLISHABLE_KEY`, and other `VITE_*` variables. Never place private keys in `VITE_*` variables.

## Backend

```bash
cd backend
npm ci
npm run type-check
npm run build
npm start
```

Production requires:

- `NODE_ENV=production`
- `MONGO_URI` or `DATABASE_URL`
- a unique `JWT_SECRET` of at least 32 characters
- an appropriate `FRONTEND_URL`

The canonical backend entry point is `backend/server.ts`, which delegates to `backend/src/server.ts`.

## Demo

Demo seed data is not part of the production build. Use the explicit `npm run demo:seed` command only against an isolated development/staging database.

## Legacy

Historical deployment documentation and the previous backend generation are retained under `docs/archive/` and `backend/legacy/`. They are not production instructions.
