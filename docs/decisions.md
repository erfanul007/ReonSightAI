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

### D21 — Backend P0 on one branch, API contract first
2026-11-28. All backend P0 tasks go on `feat/backend-p0`, pushed after each task and squash-merged once. The first
API task defines every P0 route and schema (501 stubs) as a route table; the committed `backend/openapi.json` is
the frontend teammate's contract and a gate test fails when it drifts. Rejected: one branch per phase (owner's
choice); growing the API as we go (frontend waits); teammate-side mocks (late integration).

### D22 — Dependency-tracked incremental analysis
2026-11-28. Each published answer stores `depends_on` (entity, assertion, source IDs). Touched IDs = changed sources
plus entities/assertions created or changed in the run. A segment re-runs only if an answer depends on a touched ID,
an unresolved item targets a touched entity's type, or a condition references a changed item; inside it only those
items republish. Rejected: re-run everything and diff (subtle, more calls); re-run and publish all (fails G5).

### D23 — Test clips from Veo via the Gemini key; owner-reviewed ground truth
2026-11-28. Refines D14. Clips are ~8 s Veo segments stitched with ffmpeg; the owner approves the exact call count
first. Ground truth is drafted with model help and reviewed by the owner before any scored run. Fallback: a
still-based ffmpeg clip with the limitation disclosed. Rejected: owner-supplied clips; photo slideshows.

### D24 — Status enums and readiness rule
2026-11-28. Extends PRD §8. `severity = high | medium | info`; `blocks_readiness` is set by code from the trigger
table (asbestos, meter cabinet replacement, unknown main fuse with heat pump), never by the model. `review_state`
adds `reopened` (new evidence contradicts a reviewed answer). `finding_state = open | accepted | dismissed`. Ready =
no open blocking finding and no shown required item `missing` or `conflict`.

### D25 — Test clips are pan-and-zoom clips from the dataset photos with synthetic narration
2026-11-28. Supersedes D23's Veo plan (and D14's video model). The Gemini key (28 models) offers no video generation
or text-to-speech. Each test clip is 20–60 s built by ffmpeg from the visit's own
photos with slow pan/zoom, narrated with macOS `say`; ground truth is written from the clip; provenance disclosed in
the README. Limitation: real handheld motion, blur and ambient sound are not tested. Rejected: owner-recorded clips
(owner time); waiting for a Veo-enabled key.

### D26 — Pipeline adjustments from the backend P0 build
2026-11-28. Promoted from the spec's Deviations, after live runs on gemini-4-neon:
- **Entity resolution.** It runs per house area (electrical, heating, building, requirements), in parallel. The
  model only groups observation IDs into entities; code builds every assertion from its observation. One call
  per visit exceeded 180 s and returned entities without attributes. No relationships are proposed across
  areas.
- **Model-facing schemas** stay flat: Gemini rejects bounds ("too many states"), so validators enforce the
  limits instead.
- **Transcripts** are extracted in parallel chunks of 50 segments. Each chunk takes ~60 s. The timeout is 180 s,
  and up to 10 calls run concurrently.
- **Review.**
  - The Skeptic has no separate repair call: a partially supported proposal is published as `needs_human`.
  - Video is checked through the keyframe (visual claims) or the narration within ± 3 s (spoken claims).
  - An accepted blocking finding still blocks the handover; only a dismissed one unblocks it.
  - A rejected value is stored and not proposed again.
  - Homeowner-only evidence never yields `filled`.

Rejected: one resolution call per visit (timeouts, empty attributes); trusting narrowed Skeptic values without a
recheck.

### D27 — Fixed installer for the demo

The server resolves Clara Consultant from the seed data. Installer actions retain her database ID. The navbar displays her profile. Homeowner invitations keep their site-scoped session. This supersedes professional login in D3.

### D28 — Copilot: one grounded call, typed UI actions

2026-11-28. The site copilot (FR-24) is one Gemini call over the published state: answers, open findings, graph
assertions, the evidence index and external references, shown with neutral IDs. It returns a cited answer, unknowns
and typed UI actions (`focus_item`, `open_evidence`, `highlight_entity`, `propose_correction`,
`propose_clarification`, `lookup_references`). Code drops every citation and action whose target does not exist, every
invalid correction and every unsafe homeowner question; an answer without valid citations or unknowns becomes "I
can't find evidence for that." Actions change nothing until a professional clicks them. Rejected: a tool-calling agent
loop (latency, failure modes) and model-authored UI JSON (unvalidatable).

### D29 — A2UI v0.9 for clarification controls only

2026-11-28. FR-25's "optionally A2UI" is met by rendering each clarification as A2UI v0.9 server-to-client messages,
built in code from the stored question, never by the model. Submitting uses the existing typed response route.
Renderers ship v0.9.1; v1.0 is not in renderers yet. Copilot replies stay typed actions (D28).

### D30 — External integrations are thin httpx adapters, off without keys

2026-11-28. Gradium (voice-note STT at upload, stored as a normal transcript), Tavily (on-demand equipment references,
query built only from read identifiers) and Vonage (SMS after explicit professional approval, template text, phone
stored as a 3-digit suffix) are each one `Protocol` plus one httpx class; the gate uses fakes. External references
are `external`, keyed by query rather than entity ID so they survive re-runs, and never enter analysis as evidence.
Rejected: provider SDKs (three dependencies for three POSTs).

### D31 — Demo persona switch

2026-11-28. Extends D27. `POST /demo/persona` serves the navbar dropdown: `professional` clears the session cookie,
`homeowner` creates and accepts a 24 h invite for a site of the demo installer and sets its cookie. Public by design;
the README states the app must never be exposed publicly.

### D32 — Failed segments are retried in the next run

2026-11-28. Refines D22. A run that ends `partial` records its failed checklist segments; the next incremental run
re-analyses them with all their unresolved items. The `checklist` timeout rises to 300 s. Rejected: splitting a
timed-out segment (more code, prompt changes).

### D33 — Open: duplicate blocking findings and unverified A2UI variants

2026-11-29. Open. (1) One issue can surface as several blocking findings with different wording, because the finding
fingerprint digests item IDs and each checklist segment cites different items (V2: 10–11 blocking findings for 3
issues; `docs/evaluation.md`). Readiness stays correct, but the review list is noisy. Candidate fix: a trigger-only
fingerprint for findings that carry a domain trigger. (2) The A2UI v0.9 `TextField` variants `number`/`longText` and the
`ChoicePicker` variant `multipleSelection` were not checked against the basic catalog, which was unreachable. They are
marked `shortcut:` in `collaboration/a2ui.py`.

### D34 — UI redesign: assistant-led Daylight Energy

2026-11-29. Supersedes the guided five-step flow (`docs/spec/2026-11-28-frontend-flow.md`) and UI_UX v1.1 §2–§9
(visual system, workspace layout, signature interactions, motion). Owner-picked one board at a time in `ui-ux/`:
D Daylight Energy look; J3 conversation first (the chat starts as the stage, the canvas slides in, questions take the
stage, the report goes full width); E2 evidence flow explains the agents; Q3 evidence-first A2UI questions; RF report
(house as the hero with verdict, attention by who acts, checklist bars, provenance; PDF export as a document); H3
homeowner tasks as markers on their house; M3 showtime motion, still event-driven; S1 ask-first home; C3 answer brief
for copilot replies; F1 SMS draft in chat with a phone preview; P2 assistant pocket on the phone; X1 the assistant
explains failures. Trust, readiness and safety rules are unchanged. Rejected: keeping the guided flow (owner: not
alive, assistant not leading); the dark digital-twin look (closest to the "AI look").

### D35 — The house is a 2.5D zone map generated per site

2026-11-29. Supersedes D15's R3F 3D house. The data has zones, not geometry (`knowledge/ontology.py`), so the house is
an isometric SVG built per site from its entities: one block per building, a roof per roof surface (shape only when
stated), storeys and basement only when stated, components as markers in their zone ("+n" over 3), everything else in
an unplaced tray, always "Schematic · not to scale". One generator serves desktop, report, homeowner and mobile; no
WebGL failure path. PRD FR-22 now reads "schematic house" for this reason. Rejected: one fixed drawing (wrong for most
sites); keeping R3F 3D (two house implementations, WebGL fallback).

### D36 — The assistant speaks first through templates

2026-11-29. The assistant opens the conversation whenever it needs the professional (run started, progress
milestones, a blocker, a question, completion, failure, homeowner input), with messages built in code from the event
plus the snapshot, each carrying a typed card (question, blocker, SMS draft, retry, summary). The copilot writes one
summary per revision, only when `analysis.completed` arrives live, cached under `['copilot-summary', siteId, revision]`
so a reload never makes a new paid call; free-typed questions go to the copilot. Rejected: the copilot phrasing every
event (about 30 s latency each and a risk of wrong phrasing on safety items).

### D37 — A home drop goes to the site the evidence names; otherwise ask once

2026-11-29. Home has no site picker. A drop or question on home goes to the site its evidence names (a street address
in the message or in a transcript/note file; text match, no model call), after a one-line "Adding to … · Not right?
Change". When nothing names a site, the assistant asks once with the sites and "New visit", and a new visit asks only
the address (`POST /sites` with the default checklist). A drop on a site's page always adds to that site (D22).
Rejected: a "For" site picker on home (not on board S1, one more choice before every drop).

### D38 — Open: wording for an accepted blocker

2026-11-29. Open. Accepting a blocking finding keeps readiness blocked (D26); the question stage says "still blocks
until resolved" and the report says "Booked, still blocks". Confirm the wording at the demo rehearsal.

### D39 — The promise ledger holds the visit to what the consultant said

2026-11-29. Every shot the consultant announces in the transcript becomes an expected photo, matched to the
checklist's Image items by title through a rule table (English and German), and checked against their slots. An
empty slot after an analysis is a `missing`/`medium` finding with the quote and second (`promise:<rule>`); it never
blocks readiness by itself (D24). Homeowner requests use fixed safe wording; the open meter cabinet is consultant
only (PRD §9). Meter numbers and register readings spoken aloud are parsed and compared with the checklist. No
model call. Spec: `docs/spec/2026-11-29-promise-ledger.md`. Rejected: asking the model to list promises (a paid,
slower call for a pattern code finds 39 of 39 on the sample visits).

### D40 — A live model run can be recorded once and replayed

2026-11-29. `MODEL_RECORD_PATH` writes every successful structured model call of a live run to JSON;
`MODEL_REPLAY_PATH` serves those answers instead of Gemini (exact prompt first, else the same task and unit in
order). A call the recording lacks fails as `ModelUnavailable`, so the run ends `partial` rather than inventing an
answer. Purpose: the stage demo runs in seconds with no key or network and lands the recorded result. Rejected:
shipping hand-written "AI" results to the backend (not honest); relying on the per-site extraction cache (a new
site misses it, and the Skeptic is not cached).
