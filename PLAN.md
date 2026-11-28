# PLAN — V1 visible frontend (mock data)

Goal: a clickable first version of the ReonSight workspace that shows the full demo journey on mock data
(PRD §13, UI_UX §9), so the team can see and judge it before the backend exists. Backend work starts after.

Deadline: Sunday 2026-11-29 14:00 CET · cut checkpoints 08:00 / 11:00 · freeze 13:00 (D18).

## Acceptance (V1)

- `cd frontend && pnpm lint && pnpm build && pnpm test` green.
- `/` lists the demo site; `/sites/site-demo` shows the three-zone workspace (UI_UX §4) at 1280×720 and 1440×900.
- Property view: schematic 3D house with hotspots + component list toggle; selecting a hotspot opens the inspector.
- Checklist renders all 5 blocks / 76 items of `checklist.example.en.json` with status chips, confidence labels, image slots.
- Review queue shows the asbestos risk, meter-cabinet conflict and missing heat-pump photo; conflict spotlight split view.
- Inspector opens photo, video at the cited second (keyframe if no clip), transcript segment with speaker/time.
- Accept / correct / reject an answer updates the snapshot; "Run analysis" replays real-shaped events (mock).
- `/invite/demo-invite` mobile homeowner page uploads the missing photo; the workspace updates.
- Handover shows blockers and exports JSON.

## Tasks

| ID | Owner | Branch | Scope (owned paths) | Status |
| --- | --- | --- | --- | --- |
| F0 | Claude (lead) | `feat/frontend-v1` | scaffold, `src/api/types.ts`, `src/lib`, `src/components`, `src/app`, contract | done |
| S1 | Codex · GPT-6.2 Sol | `feat/fe-mock-data` | `src/api/mock/**`, `src/api/hooks.ts` (additive) | merged |
| H1 | Gemini 4 Hydrogen (finished by lead after quota stop) | `feat/fe-shell` | `features/{workspace,sites,evidence,inspector}` | merged |
| H2 | Gemini 4 Hydrogen (finished by lead after quota stop) | `feat/fe-checklist-review` | `features/{checklist,review,handover}` | merged |
| H3 | Gemini 4 Hydrogen (finished by lead after quota stop) | `feat/fe-property-3d` | `features/{property,homeowner}` | merged |
| R1 | Codex · GPT-6.2 Sol | — | cross-provider review of `features/**` (read-only findings) | done, 18 findings |
| E1 | Claude Sonnet 5.5 | `feat/fe-e2e-polish` | Playwright demo-journey e2e, 3D hotspot spacing, inspector conflict layout | merged, 13/13 e2e |
| A1 | Codex · GPT-6.2 Sol | `feat/fe-http-adapter` | `src/api/http*`, `features/auth`, `/login` (superseded by D27), `VITE_API_MODE` switch, Vite `/api` proxy | merged, live smoke passed |
| F1a | Claude Sonnet 5.5 | `feat/fe-fixes-ui` | R1 fixes: workspace, inspector, tray, homeowner, 3D labels | merged |
| F1b | Codex · GPT-6.2 Sol | `feat/fe-fixes-state` | R1 fixes: checklist, review, handover, hooks, URL state, mock run | merged |
| L1 | Claude (lead) | `feat/frontend-v1` | live test against `feat/backend-p0` (`d6b4319`): 12 bugs fixed, served SPA verified | done |

Next after V1: backend phase 1 (ARCHITECTURE §14) behind the same `Api` interface.

## Decisions for V1

- Mock-first frontend behind one `Api` interface; swap to HTTP without touching features.
- Dataset served via symlink `frontend/public/dataset → data/data_reonic_big_hack` (no copied photos).
- Gemini Hydrogen hit its individual quota mid-task (resets after the deadline); its uncommitted work was
  salvaged, fixed (1 test, 1 lint rule) and merged. Further UI work goes to Claude Sonnet.
- Local Node is 24 (repo pins 26); Vite 8 runs on both. pnpm 11.24 via corepack.

## Redesign — guided flow (spec: `docs/spec/2026-11-28-frontend-flow.md`)

| ID | Owner | Branch | Scope | Status |
| --- | --- | --- | --- | --- |
| S0 | Claude (lead) | `feat/fe-flow` | spec, flow shell (layout, stepper, steps, routes), Button | done |
| D1 | Claude Sonnet 5.5 | `feat/fe-flow-collect` | steps 1 Collect + 2 Analyse | merged |
| D2 | Claude Sonnet 5.5 | `feat/fe-flow-review` | step 3 Review (one finding at a time) + evidence drawer | merged |
| D3 | Codex · GPT-6.2 Sol | `feat/fe-flow-checklist` | steps 4 Checklist + 5 Handover, Sites page | merged |
| E2 | Claude Sonnet 5.5 | `feat/fe-flow-polish` | polish (one primary per screen, quiet 3D, fewer links), e2e, remove old dashboard | merged |
| R2 | Codex · GPT-6.2 Sol | — | cross-provider review | running |

## Redesign 2 — assistant-led Daylight Energy (spec: `docs/spec/2026-11-29-ui-redesign.md`)

Design decided board by board in `ui-ux/` (D34, D35); spec approved 2026-11-29. Supersedes the guided flow above.

| ID | Delivers | Status |
| --- | --- | --- |
| T0 | Foundation: tokens, fonts, routes, UI primitives, old features removed | todo |
| T1 | Api additions + backend zone/house/answered clarifications | todo |
| T2 | D35 house generator | todo |
| T3 | Assistant core and templates | todo |
| T4 | Home (S1) + site shell (J3) | todo |
| T5 | E2 evidence flow + Why trail | todo |
| T6 | Q3 question stage | todo |
| T7 | RF report + export | todo |
| T8 | C3 copilot brief | todo |
| T9 | F1+F2 SMS follow-up | todo |
| T10 | H3 homeowner page | todo |
| T11 | P2 phone pocket | todo |
| T12 | X1 failures + M3 motion | todo |
| T13 | e2e journey, live smoke, D36 | todo |
