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

### D39 — Copilot action chips show an icon, not the tool name

2026-11-29. Refines board C3. The "Next" chips in the copilot brief carry a Lucide icon and plain words ("Go to …",
"Show … on the house"); the tool name (`focus_item`, `highlight_entity`) no longer appears, per UI_UX §1.7 (installer
language). The Why trail opened from the report closes back to the report. Rejected: keeping the mono tool name as
decoration (reads as debug output to an installer and to a judge).

### D40 — The report also exports as CSV, one flat table

2026-11-29. The track brief asks for the filled checklist with value, status, evidence and confidence per item plus a
list of flags; it suggests JSON and does not ask for CSV. "Export data" (JSON) stays the machine format. "Export CSV"
is added for a planner's spreadsheet: built in the browser from the same snapshot the report shows, so mock and live
API give the same file and the row counts equal the report's "N of M answered". File `<site>-report.csv`, UTF-8 with
BOM, CRLF, every cell quoted (RFC 4180), a leading apostrophe on cells a spreadsheet would run as a formula.

One row per applicable checklist item (template order), then one row per finding; both use the same columns:

| Column | Item row | Flag row |
| --- | --- | --- |
| `record_type` | `item` | `flag` |
| `site`, `revision` | site name, snapshot revision | same |
| `block`, `segment` | where the item sits | empty |
| `id`, `title` | item ID and question | finding ID and title |
| `item_type`, `required` | Radio / Checkbox / Image / Freetext, yes / no | empty |
| `status` | filled / missing / conflict / needs_human | open / accepted / dismissed / resolved |
| `value` | option texts, free text or attached evidence IDs | empty |
| `confidence`, `confidence_label` | 0..1 and High / Medium / Low (D16), only with a value | empty |
| `evidence` | `photo-24 (seen)`, `transcript-1 seg 14 (said): quote`, `video-01 at 0:42 (seen)`, joined by ` \| ` | same |
| `note`, `next_step` | why this value, what to do when unresolved | why it matters, next step |
| `review` | unreviewed / accepted / corrected / rejected / reopened | empty |
| `blocks_planning` | yes when a required answer is missing | yes when it blocks readiness |
| `acts`, `related_item_ids` | empty | who acts, the items it touches |

Rejected: two files (items, flags), which a planner would have to join by hand; a server endpoint (a second code path
for the same snapshot).

### D41 — Mini bots show the assistant doing the work

2026-11-29. The assistant's helpers are small sun bots that leave its ☀ badge, act on the part of the screen that is changing or
being worked on, and return. They are an overlay driven only by real state, never block input, never delay content,
carry no labels, and are absent under reduced motion, on a restored page, on phones and on the homeowner page.
Supersedes nothing; narrows UI_UX principle 7 ("nothing says agent 3 running"): bots are unnamed and unnumbered.
Built with `motion` only (no new dependency): each bot springs toward its target's live rectangle every frame, so it
travels with a panel that is moving. Rejected: Rive or Lottie characters (new dependency, licensed asset, fixed loop).

### D42 — Each mini bot says its task and stays tethered to the assistant

2026-11-29. Supersedes the "carry no labels" part of D41. A bot with no words read as decoration: a viewer could not
tell what it was doing or whose it was. Each bot now carries a short task chip in installer words ("Receiving your
files", "Grouping the facts", "Filling the checklist", "Laying out the report") and a dashed sun tether back to the
assistant's badge, so the assistant reads as the one in charge and the bots as its helpers. During a run the tasks
follow the real run stage and the bots stand on the flow nodes that stage feeds. Still no names or numbers; the chip
is hidden on the way home.

### D43 — Components answer the bots physically; the crew grows to five

2026-11-29. Extends D41/D42 at the owner's request: the product should feel like the assistant commands the screen
and its bots make it real. What a bot touches reacts: a squash-and-spring on landing, a small knock and a spark on
every strike of its arm, and on a rebuild each part of the new view (house, verdict, attention list, checklist, the
question and its answer row) pops into being as its own bot arrives. The canvas is stretched open from its top-left
corner with a strong overshoot and the bot on the far corner rides the moving edge. The assistant's badge kicks on
each launch and return. Reactions are Web Animations added on top of the element's own transform (`composite: add`),
sized in pixels so a node and a panel give alike, transform and opacity only, once per job. This is stage business,
not a claim about what the pipeline does; the task chips still follow the real run stage. A part being "built" is
dimmed for under half a second, a deliberate exception to "never hide data for choreography".

### D44 — A named crew that goes only where there is work, and no model call to steer it

2026-11-29. Supersedes D42's fixed task chips and D43's crews of four and five. Owner feedback: bots were being sent
to places with nothing to do. Now one pure function, `crewFor(snapshot, layout, uploading)`, decides who is out, where
and what they say; nothing else moves a bot. Each bot has a short name for its kind of work (Sort, Scout, Lens, Echo,
Link, Tick, Doubt, Rig; they follow the pipeline's roles: planner, investigator, analyst, skeptic) and a dialogue
window that shows only while it stands on its work, with one line built from live numbers (sources read, facts,
components, answered, flagged, blocking). The line re-pops when the numbers change. No work means no bot: an idle,
finished or failed site has none. Movement is a stiff spring, about a third of a second per trip.

Rejected: a Gemini call to decide bot behaviour. The pipeline's stages are already the model's decisions and reach
the page as the snapshot; deriving the crew from it is instant, free, deterministic and cannot contradict the screen.
A model call per decision would add 0.3–2 s of lag, cost per frame of the demo, and a second source of truth. Revisit
only if bots should say free-form things the snapshot does not hold.

### D45 — The pipeline announces each stage as it starts

2026-11-29. A live run showed the page frozen on "Reading the photos" for almost six of its six and a half minutes:
the backend emitted only `analysis.started`, `evidence.processed` and the publish burst at the end, so linking,
checklist filling and the skeptic's check were invisible and the working screen (and the D44 bots) had nothing true to
show. New event kind `stage.started` with payload `{stage}`, emitted when the extract, resolve_entities, analyze,
verify and publish nodes begin. The frontend already preferred `payload.stage`; once a run has announced a stage, a
stage guessed from another event's kind no longer overrides it. Additive: old clients ignore the unknown kind.

### D46 — Voice ask and prompt suggestions

2026-11-29. A spoken copilot question is transcribed by Gradium through `POST /sites/{id}/copilot/transcribe` and
discarded: it is input, not evidence, and never moves the revision. The client then asks the unchanged copilot route,
so the heard text shows before the answer. Prompt suggestions come from code over the snapshot until the copilot has
answered; then from `CopilotReply.suggestions`, produced in the same model call (prompt `copilot@2`) and trimmed,
deduplicated and capped at three by code. Extends D28 (copilot) and D30 (Gradium); supersedes nothing.

### D47 — The copilot reads the whole site state and says what it is thinking about

2026-11-29. Supersedes the 60 000-character context cut of D28's implementation: on a large site ("Birkenallee 3",
181 k characters) the cut removed all 54 open findings and all 65 components, so the copilot answered from a third of
the state. The whole state now goes in (about 58 k tokens there); the copilot timeout rises from 60 s to 150 s.
Because a full answer takes 30–40 s, `POST /sites/{id}/copilot/stream` returns NDJSON: `thinking` lines carrying the
headline of each Gemini thought summary (`include_thoughts`), then one `reply` or `error` line. Only the headline is
shown; the summary body quotes raw IDs. The thread shows it as its last line with a running clock. `/copilot` stays
for callers that do not stream. The default thinking level is kept (owner's call): quality over speed.

### D48 — One evidence store, and a lost file costs one source

2026-11-29. A relative `EVIDENCE_STORAGE_PATH` resolves against the repo root, not the working directory: `make dev`
(from `backend/`) and the evaluation runner (from the root) had been writing two stores, and a site lost its files.
A row whose file is gone returns 404; the frontend loads the site without that source's text, and a home card that
cannot load says so. The snapshot refetch on run events is debounced (150 ms): subscribing replays the event history,
which reloaded the whole site once per event (about 430 requests on opening a large site, now 22).

### D49 — Prompts state what the code enforces; flags and questions are budgeted

2026-11-29. Every agent prompt now names its inputs and the rules code already applies to its output (entity types
in all three extraction prompts, quote and slot limits, evidence refs on findings, the copilot's citation-or-unknown
rule). Per segment the Analyst raises every trigger that applies plus at most 3 further findings, and at most 3
clarifications, one fact each; bank details, signatures and ID documents are asked only of the professional; the app
adds "I don't know", the model never does. The Skeptic judges the claim a status makes, so a `conflict` or a
catch-all `needs_human` can be supported. All prompt versions are bumped, so cached model outputs are not reused.
Supersedes nothing. Open: clarifications are not de-duplicated across segments, tense is not stored on assertions,
and items a professional has decided are filtered out of the Analyst's context, so its conflict rule for them
never fires.

### D50 — Areas resolved apart share an entity by type and label

2026-11-29. Refines D26. Entity resolution runs per house area in parallel, so two areas created the same thing
twice in one run (measured: "Planned rooftop PV system" and two others doubled on one site). When a patch is stored,
a new entity reuses an existing one of the same type and the same label (trimmed, case-insensitive) unless an
identifier differs. Type alone still never merges two devices. Open: near-duplicates with different labels
("Meter cabinet" and "Meter cabinet (first video view)") stay apart, and sites analysed before this keep their
duplicates until an initial run rebuilds the graph. Rejected: an attribute ontology (the checklist item is the
schema for values) and a second resolution pass across areas (latency, risk before the freeze).

### D51 — The promise ledger holds the visit to what the consultant said

2026-11-29. Every shot the consultant announces in the transcript becomes an expected photo, matched to the
checklist's Image items by title through a rule table (English and German), and checked against their slots. An
empty slot after an analysis is a `missing`/`medium` finding with the quote and second (`promise:<rule>`); it never
blocks readiness by itself (D24). Homeowner requests use fixed safe wording; the open meter cabinet is consultant
only (PRD §9). Meter numbers and register readings spoken aloud are parsed and compared with the checklist. No
model call. Spec: `docs/spec/2026-11-29-promise-ledger.md`. Rejected: asking the model to list promises (a paid,
slower call for a pattern code finds 39 of 39 on the sample visits).

### D52 — A live model run can be recorded once and replayed

2026-11-29. `MODEL_RECORD_PATH` writes every successful structured model call of a live run to JSON;
`MODEL_REPLAY_PATH` serves those answers instead of Gemini (exact prompt first, else the same task and unit in
order). A call the recording lacks fails as `ModelUnavailable`, so the run ends `partial` rather than inventing an
answer. Purpose: the stage demo runs in seconds with no key or network and lands the recorded result. Rejected:
shipping hand-written "AI" results to the backend (not honest); relying on the per-site extraction cache (a new
site misses it, and the Skeptic is not cached).

### D53 — The pitch is slides in the app, with a static copy in the repo

2026-11-29. The pitch deck is a route of the app (`/pitch`, `frontend/src/features/pitch/`) so it uses the real tokens,
fonts, status chips and bots, and it is linked from the top bar. `make pitch` builds the same slides into
`docs/pitch/` as one classic script and one stylesheet with the fonts inlined, so `docs/pitch/index.html` opens from
the file system with nothing running. The built files and the photos they use are committed for that reason, and the
target is not part of the gate. The screenshots in `frontend/public/deck/` are real runs on the challenge dataset
(Birkenallee 3, Ahornweg 2). The value slide is an illustration with the presenter's own assumptions, never a measured
figure. Rejected: a PDF (no motion, no live sliders); an ES-module build (browsers block module scripts on `file://`);
a single-file plugin (a new dependency for one page).

### D54 — Voice ask on the home page, transcribed through the first site

2026-11-29. Supersedes the voice spec's line that kept the microphone off the home composer (D46). The owner asked for
it: a consultant lands on home and expects to speak there too. The home composer now records a question, has it
transcribed and routes the heard text exactly like a typed one (the site it names, or the "which site?" question).
Transcription stays the per-site route of D46 and the audio is still discarded, so home borrows the first site's
route; an installer with no site yet gets no microphone on home. Open: a site-less transcribe route removes that
limit. Rejected for now: adding that route (backend, contract and mock changes one hour before the freeze).

### D55 — One open question per item set; the homeowner sees only what was sent; their page uses the desktop

2026-11-29. Measured on Ahornweg 2: three runs left 94 open questions, 61 of them for the homeowner, because a re-run
only skipped a question whose text was identical (hot water was asked six ways). Closes the open point of D49.
- A run stores a question only when no open question for the same audience covers the same checklist items. On an
  initial run, a question the run raised earlier and no longer raises is withdrawn, unless it is in a follow-up.
  Questions a person asked are never withdrawn.
- The homeowner lists only what a professional chose to ask: a request made by hand, or one in an approved
  follow-up, plus what they already answered. A question a run addressed to them stays with the professional until
  then. Run-made and hand-made questions are told apart by the run on their `clarification.required` event.
- A marker without a house area is named by what is asked ("Question", "Photo"), no longer "Front door".
- From the `lg` breakpoint the homeowner page is two columns, house left and the questions right; below it the phone
  layout is unchanged.
- The interface no longer states the two-minute clip limit. The limit itself (D11) still applies on upload.
Rejected: a source column on clarifications (a migration an hour before the freeze).

### D56 — The user chip is a profile menu with two named users; a refused installer page switches back

2026-11-29. Refines D31. The "Installer / Homeowner" pill is gone: the user chip in the app bar opens a menu that
lists both demo users, Clara Consultant (installer) and Hanna Fischer (homeowner of the open site), and switching is
choosing the other profile. The homeowner profile is disabled until a site exists. The switch still issues an invite
for that site, as before.
A browser left in the homeowner role used to see "API offline" on the installer's home page, because the site list
is refused with 403 (seen after the site it was invited to was deleted), or with 401 when the session cookie is
no longer valid. The installer shell now switches back to the installer once on either and reloads the data. There is still no login (D27), so this grants nothing new.

### D57 — A running analysis is visible without the event stream; one data source for people

2026-11-29. Seen in the demo behind a Cloudflare quick tunnel: the event stream was buffered, so a run that was
working stayed on "planning" with "0 sources" on screen. Stage and counts were derived only from streamed events.
- While a run is running the snapshot is re-read every 4 seconds and the stored events are replayed first, so stage
  and counts move without the stream. With the stream working this is redundant, never wrong.
- The step tiles and a new, collapsed activity log share one list of steps: who does it (the bot's name), a plain
  label and one line on what it means. The log shows every stored event with a relative time and folds bursts.
- The flow diagram shrinks a crowded column to fit, so a long transcript no longer pushes boxes out of the drawing.
- The frontend talks to the real backend unless `VITE_API_MODE=mock` is set, which only the unit tests and the
  Playwright journey do. Supersedes the two data modes of the frontend README: nobody lands on mock data by
  accident. The mock code stays for those tests.
Open: the mock keeps no event history, so its activity log is empty; the chat's "Halfway" line is not replayed.

### D58 — Gemini thinks on low

2026-11-29. Every Gemini call now sets `thinking_level` from `AI_THINKING_LEVEL`, default `low`. Before, no level was
set and the model used its default. One live photo call: 9.4 s on low against 14.8 s on default (311 against 704
thinking tokens). `gemini-4-neon` refuses `minimal`, so low is the floor.
Open: the accuracy figures in `docs/evaluation.md` were measured at the default level and have not been re-scored
on low. `AI_THINKING_LEVEL=high` restores the measured setting.

### D59 — The pitch shows measured figures per visit, from the runs on low

2026-11-29. The Numbers slide shows one card per test visit (critical risks, wall time, model cost, reference
integrity) and one for the update steps, all from the 29 Nov batch on `AI_THINKING_LEVEL=low`
(`docs/evaluation.md`). Cost is tokens logged per call at the Gemini list price. This answers the open point of D58
for the safety outputs: critical flag recall and reference integrity held on low. The deck leaves out answer accuracy
and the failure list; they stay in `docs/evaluation.md` and the README. The Aikido card states the review result as
exported (46 findings, 1 high, all open), not a fix. Rejected: the one-pass baseline bars (its 0 of 4 was a
scoring-format lower bound).

### D60 — The pitch shows time and cost as estimates, and ships as a PDF

2026-11-29. Supersedes the per-visit time, cost and source-link figures of D59. The numbers slide keeps the exact
counts (critical risks per visit, 4 of 4 in every run, 0 risky claims without evidence) and rounds what moves from
run to run: about 4 minutes and about $3 a visit, about 1 minute to correct an answer, about 3 minutes and under $1
for a new photo, 2,600+ source links. The measured values stay in `docs/evaluation.md`. `make pitch` also prints the
deck's `?print` view (every slide fully revealed, no motion) to `frontend/public/deck/ReonSight-pitch.pdf`, copied
to `docs/pitch/deck/` and to `ReonSight-AI-Pitch-Deck.pdf` in the repository root; the download button in the slide
controls serves it. The deck gains a team slide. `aikido_issues.csv` is the Aikido export the Partners slide quotes.
