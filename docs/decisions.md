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
