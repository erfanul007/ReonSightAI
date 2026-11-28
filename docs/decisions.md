# Decisions

Append-only. A change adds a new entry naming the one it supersedes.

### D1 — P0 scope stays as written in the PRD
2026-11-28. P0 includes access (professional login, homeowner invite), the homeowner contribution page and the
component explorer, on top of the challenge minimum. Rejected: cutting P0 to the challenge minimum (less to build,
weaker collaboration story). Risk accepted: the clock; mitigated by building the vertical slice first.

### D2 — Lighter backend stack
2026-11-28. PostgreSQL in Docker Compose is the only infrastructure. Analysis runs as an in-process background task
with a per-site lock; LangGraph without a checkpointer. Interrupted runs are re-run from cached extractions.
Rejected: Procrastinate + LangGraph Postgres checkpointer + separate worker (3–4 h setup, crash-resume not P0);
SQLite (weaker concurrency and revision semantics).

### D3 — Seeded professional accounts and homeowner invite links
2026-11-28. Seeded professional users with password login (Argon2, JWT in HttpOnly cookie). Homeowners use a hashed,
expiring, single-use invite link bound to one site; no homeowner account. Rejected: full sign-up (no demo value);
role switcher (cosmetic authorization).

### D4 — One Gemini model for every stage
2026-11-28. `google-genai` SDK, model ID from `AI_DEFAULT_MODEL`, confirmed by an image + structured-output smoke test
before the first slice. Gemini 4 Neon preferred if accessible, else the newest accessible Gemini. Rejected: a Claude
verifier (second key and adapter); Claude for everything (loses the partner fit).

### D5 — Asbestos roof recorded as `Other` + `needs_human` + flag
2026-11-28. The example Tile type has no fibre-cement option. The copilot answers `Other`, status `needs_human`, raises
a high flag "possible asbestos-containing fibre cement" and adds a note to "More information about the building".
Rejected: empty value (loses information); adding a template option (breaks template preservation). Open: confirm with
a Reonic expert.

### D6 — `checklist.types.ts` is the checklist contract
2026-11-28. Pydantic models mirror it; answers keyed by item ID, image answers by part ID; `partFilled` show/hide
conditions implemented and tested on a synthetic checklist; Signature and installation-only display items never
filled. Rejected: supporting only the example's item types (fails on other templates).

### D7 — Test visits composed from the provided data
2026-11-28. Label the 48 provided photos once; compose three coherent visits (clear, high-risk, conflicts and gaps)
with transcripts adapted from the provided ones; ground truth written before the first run; neutral filenames.
Rejected: generating new photos (time, credits, uncertain detail); five visits (3–4 h of labelling).

### D8 — Dataset stays in the private repo; judges invited
2026-11-28. `data/` is committed; the repository stays private and judges get collaborator access. Open: confirm the
submission form accepts a private repository; otherwise remove `data/` from git before publishing.

### D9 — Four docs, one owner per topic
2026-11-28. PRD (what, why, semantics, acceptance), ARCHITECTURE (system, formats, gate), AGENT_WORKFLOWS (pipeline,
trust policy, prompts, routing), TESTING (tests, visits, metrics, gates); others link instead of repeating.
Rejected: merging into two docs; fixing without trimming.

### D10 — Agent named Scope Planner
2026-11-28. Roles: Scope Planner, Investigator, Checklist & Risk Analyst, Skeptic, Site Copilot. "Planner" alone always
means the installer's person. Rejected: keeping "Site Planner" (ambiguous with the persona).

### D11 — Video is P0 evidence
2026-11-28. Photos and short videos (MP4/MOV/WebM, ≤ 2 min, ≤ 200 MB) are accepted wherever photos are, including
the homeowner page. The checklist contract already allows `Video`/`All` image slots. Rejected: P1 (less demo impact);
P2 or none (contradicts the D6 any-checklist contract). Risk: P0 scope grows; covered by D18.

### D12 — Gemini reads video natively; ffmpeg extracts keyframes
2026-11-28. One Gemini call per clip (Files API) returns timestamped observations; ffmpeg extracts a still at each
cited timestamp (≤ 12 per clip) as derived photo evidence linked to `{video_id, t_seconds}`. Keyframes fill
`Image` slots; clips fill `Video`/`All` slots. The Skeptic verifies against the keyframe or the clip segment.
Rejected: native only (no stills for Image-only slots, costly verification); keyframes only (loses motion and audio).

### D13 — Video narration becomes reported transcript evidence
2026-11-28. The same Gemini video call returns speech as timestamped segments linked to the clip; spoken and visible
claims stay separate assertions. Rejected: ignoring audio; Gradium in P0 (second provider).

### D14 — Test videos generated with a video model
2026-11-28. 20–60 s clips per test visit generated with Veo or similar; ground truth written from each generated clip
before any run; provenance disclosed in the README. Rejected: recording real clips; photo slideshows.

### D15 — Property explorer in P0 is a component list plus a schematic 3D house
2026-11-28. Supersedes the explorer part of D1's P0 (list/2D graph). React Three Fiber + Drei house with hotspots,
"Schematic · not to scale", unplaced components listed; the list is always available and is the WebGL fallback. The
2D Connections graph moves to P1. Rejected: list only in P0; list + 2D graph in P0.

### D16 — Confidence shown as a label, number on demand
2026-11-28. Checklist rows show High / Medium / Low (config thresholds, default ≥ 0.8 / ≥ 0.5); the number appears in
the evidence inspector and the export. Rejected: numbers everywhere (false precision); export only (invisible).

### D17 — Homeowner demo through the real invite link in a second window
2026-11-28. The invite link opens in a private, phone-sized browser window with its own homeowner session; no role
switch (consistent with D3). Rejected: a tunnel to a real phone (venue Wi-Fi, outward exposure); role switch.

### D18 — Time-boxed cut rule
2026-11-28. Sunday 08:00: if V1 is not green end to end (photos + video + transcript → checklist → correction), video
falls back to keyframes only and the 3D house to the component list. Sunday 11:00: anything not demo-ready takes its
documented fallback. 13:00 feature freeze. Scope stays P0 on paper; the clock decides what ships.

### D19 — UI_UX joins as the fifth doc
2026-11-28. Supersedes D9's doc list. UI_UX owns the visual system, voice, screen map, signature interactions, motion
and the demo storyboard; frontend stack and layout stay in ARCHITECTURE, UI tests in TESTING, trust rules in
AGENT_WORKFLOWS. Event names come only from ARCHITECTURE §8 (`site.updated` dropped).

### D20 — Newest stable versions that are compatible and not risky
2026-11-28. Versions were chosen by resolving the real dependency set, not by the newest number alone:

| Component | Version | Why not newer |
| --- | --- | --- |
| Python | 3.14 (3.14.10) | 3.15: `zstandard` has no 3.15 wheel, so LangSmith, and with it LangGraph 1.x, cannot install; the resolver falls back to LangGraph 0.5.4. |
| Node | 26 LTS (26.13.1) | 25 is not LTS. |
| PostgreSQL | 18.7 (`postgres:18.7`) | 19.0 was released 2026-11-19 with no patch release yet. |
| TypeScript | 6.0.3 | 7.0: `typescript-eslint` 8.74 supports `<6.1.0`. |
| React | 19.3 | `@react-three/fiber` 9.8 supports React `>=19 <19.4`. |
| Others | newest | Vite 8, Tailwind 4, Motion 14, TanStack Query 5, React Router 8, Zod 4, Vitest 5, Playwright 1.65, ESLint 10, ffmpeg 9.1, pnpm 12, `gemini-4-neon`; peer ranges checked. |

Re-check on each new dependency; lift a pin once its blocker ships (zstandard 3.15 wheel, typescript-eslint TS 7
support, R3F for React 19.4). Rejected: Python 3.15 (old LangGraph), PostgreSQL 19 (nine days old), TypeScript 7
(lint breaks).
