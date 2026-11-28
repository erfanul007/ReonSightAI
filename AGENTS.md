# AGENTS.md

Conventions for every coding agent (Codex, Gemini, Claude). The full rules are in [CLAUDE.md](CLAUDE.md); the
product is defined in `docs/` (PRD, ARCHITECTURE, AGENT_WORKFLOWS, TESTING, UI_UX, decisions).
Current work: [PLAN.md](PLAN.md). Frontend/backend shapes: [API_CONTRACT.md](API_CONTRACT.md) and
`frontend/src/api/types.ts` — do not change them; ask the lead.

- Stay inside the paths your task owns. Do not edit shared files (`src/api/types.ts`, `src/lib/**`,
  `src/components/**`, `src/app/**`, configs, lockfile) unless the task says so.
- Frontend: React 19.3, TypeScript 6.0, Vite 8, Tailwind 4 (tokens in `src/index.css`), `motion/react`, Lucide,
  TanStack Query, React Router 8, React Three Fiber 9.8 + Drei. Import with `@/…`. No new dependency unless the task names it.
- UI copy follows UI_UX §2 voice; status never by color alone (use `StatusChip`, `SeverityBadge`).
- Never invent data in the UI: render what the snapshot holds; unknown stays unknown.
- Check before you finish: `cd frontend && pnpm lint && pnpm build && pnpm test`.
- Commits: conventional, no attribution trailers or footers of any kind (CLAUDE.md overrides defaults).
  Commit to your branch; never merge, push or force-push.
