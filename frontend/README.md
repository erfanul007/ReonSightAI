# ReonSight frontend

React + TypeScript + Vite. A guided five-step flow per site: Collect → Analyse → Review → Checklist → Handover,
plus the invite-scoped homeowner page (`/invite/:token`).

## Two data modes

`VITE_API_MODE` picks the data source:

| Mode | Set in | Data |
| --- | --- | --- |
| `http` | `.env.production` (every `pnpm build`) | The FastAPI backend at `/api/v1`, same origin |
| `mock` | `.env.example` (copy to `.env.local` for UI work) | A labelled demo replay in the browser, no backend |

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
cd frontend && VITE_API_MODE=http pnpm dev   # http://localhost:5173
```

## Checks

```bash
pnpm lint && pnpm test && pnpm build   # part of `make gate`
pnpm e2e                               # Playwright journey, mock mode
```
