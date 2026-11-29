# ReonSight frontend

React + TypeScript + Vite. A guided five-step flow per site: Collect → Analyse → Review → Checklist → Handover,
plus the invite-scoped homeowner page (`/invite/:token`).

## One data source

The app always talks to the FastAPI backend at `/api/v1`: in every build, on the dev server and behind a tunnel.
There is no demo mode to switch on by accident.

The automated journey test (`pnpm e2e`) is the one exception. It starts its own dev server with
`VITE_API_MODE=mock`, which swaps in an in-browser stand-in so the test needs no backend or model.

There is no login: the backend serves one seeded installer (`make seed`), shown in the header.

## Run with the backend

From the repo root, with Postgres up and `.env` filled in (see the root README):

```bash
make migrate seed
(cd frontend && pnpm install --frozen-lockfile && pnpm build)
make dev                      # app + API on http://localhost:8000
```

For hot reload, keep `make dev` running and start Vite in live mode. Vite proxies `/api` to port 8000, so no
CORS setup is needed:

```bash
cd frontend && pnpm dev   # http://localhost:5173, proxies /api to the backend
```

## Checks

```bash
pnpm lint && pnpm test && pnpm build   # part of `make gate`
pnpm e2e                               # Playwright journey, mock mode
```
