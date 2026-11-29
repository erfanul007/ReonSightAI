# ReonSight AI — Architecture

| | |
| --- | --- |
| Version | 1.1 · 28 November 2026 |
| Companions | [PRD](PRD.md) · [AGENT_WORKFLOWS](AGENT_WORKFLOWS.md) · [TESTING](TESTING.md) · [UI_UX](UI_UX.md) · [decisions](decisions.md) |

This document owns the **system**: stack, data model, input formats, checklist engine, runs, API, security, layout
and the gate command. Agent stages, prompts and the trust policy live in AGENT_WORKFLOWS; tests and metrics in TESTING.

## 1. Overview

A **single-process modular monolith**: one FastAPI app serves the REST API, SSE progress and the built React SPA, and
runs analysis as in-process background tasks. PostgreSQL (Docker) is the only infrastructure. Evidence files live on
a local private directory. Gemini is called through the official `google-genai` SDK.

```mermaid
flowchart LR
    P[Professional] --> UI[React SPA]
    H[Invited homeowner] --> UI
    UI <-->|REST + SSE| API[FastAPI app]
    API --> DS[Domain services]
    DS --> DB[(PostgreSQL)]
    DS --> FS[(Private evidence dir)]
    API --> BG[Background analysis task]
    BG --> LG[LangGraph pipeline]
    LG --> GEM[Gemini API]
    LG --> DS
    BG -. P1 .-> GR[Gradium] & TAV[Tavily] & VON[Vonage]
```

The pipeline proposes; domain services validate and publish. The pipeline never owns state, authorization or writes.

**Design priorities:** evidence integrity and professional authority → a working end-to-end demo → visible, correctable
AI → build speed. Prefer existing libraries; abstractions only at real boundaries.

## 2. Stack

| Area | Choice |
| --- | --- |
| Backend | Python 3.14, FastAPI, Uvicorn, Pydantic v2, pydantic-settings |
| Pipeline | LangGraph `StateGraph` without a checkpointer ([D2](decisions.md)); `google-genai` SDK |
| Database | PostgreSQL 18 in Docker Compose; SQLAlchemy 2, psycopg 3, Alembic |
| Graph traversal | NetworkX `MultiDiGraph`, built per request from PostgreSQL; entity resolution per house area ([D26](decisions.md)) |
| Background work | FastAPI background task / `asyncio` task in the app process, per-site `asyncio.Lock` |
| Auth | pwdlib (Argon2), PyJWT, HttpOnly cookie ([D3](decisions.md)) |
| Images | Pillow (decode, limits, previews) |
| Video | ffmpeg / ffprobe via subprocess (probe, keyframes at timestamps); Gemini Files API for upload ([D12](decisions.md)) |
| Frontend | React, TypeScript, Vite, Tailwind, shadcn/ui, Lucide, TanStack Query, React Router |
| Property view | Isometric SVG schematic house generated per site (`buildHouseModel`, [D35](decisions.md)); `react-force-graph` 2D Connections (P1) |
| Tooling | Node 26 LTS, uv, pnpm, Ruff, ESLint, pytest, Vitest, Playwright, Aikido scan |

Install optional packages only when their feature is built. Commit lockfiles. Versions follow [D20](decisions.md): newest stable that
the stack supports; `.python-version` and `.node-version` pin the runtimes.

**Not used:** Procrastinate or any queue, LangGraph checkpointer, Redis, separate worker container, Supabase, Neo4j,
Cognee, vector DB, ClickHouse, LangSmith, Google ADK ([D2](decisions.md)).

## 3. Domain model and persistence

| Concept | Responsibility |
| --- | --- |
| User, site membership | Professional accounts and their sites. |
| Invitation | Hashed, expiring, single-use homeowner token bound to one site. |
| Site | Top-level business and access boundary. |
| Visit | Collection context: time and contributor. |
| Evidence | Immutable source: photo, video, transcript, note, human input; content hash. Keyframes and video transcripts are derived evidence linked to their clip and timestamp. |
| Entity, relationship | Property objects and typed links, each evidence-backed. |
| Assertion | One claim about one entity or relationship, with supporting/opposing evidence and source kind. |
| Checklist | Template (original JSON, unchanged) instantiated for a site. |
| Item answer | Value, status, applicability, review state, evidence, confidence, history. |
| Finding | Gap, conflict, risk or quality issue with severity and next action. |
| Clarification | Typed question, linked finding, authorized respondent, response. |
| Analysis run | Input revision, status, model and prompt versions, events, call counts. |
| Handover | Immutable approved snapshot and export. |

```mermaid
erDiagram
    USER ||--o{ MEMBERSHIP : holds
    SITE ||--o{ MEMBERSHIP : authorizes
    SITE ||--o{ INVITATION : issues
    SITE ||--o{ VISIT : has
    VISIT ||--o{ EVIDENCE : collects
    SITE ||--o{ ENTITY : owns
    ENTITY ||--o{ RELATIONSHIP : links
    ENTITY o|--o{ ASSERTION : subject
    RELATIONSHIP o|--o{ ASSERTION : subject
    ASSERTION }o--o{ EVIDENCE : cites
    SITE ||--o{ CHECKLIST : has
    CHECKLIST ||--o{ ITEM_ANSWER : contains
    ITEM_ANSWER }o--o{ ASSERTION : grounded_in
    SITE ||--o{ FINDING : tracks
    FINDING ||--o{ CLARIFICATION : requests
    SITE ||--o{ ANALYSIS_RUN : processes
    ANALYSIS_RUN ||--o{ RUN_EVENT : emits
    CHECKLIST ||--o{ HANDOVER : snapshots
```

- UUID primary keys; Reonic item, part and block identifiers kept unchanged as strings.
- Every domain row carries `site_id`; cross-site links prevented by constraints and scoped queries.
- JSONB for typed values, the original template and model payloads; relational tables for identity and provenance.
- An assertion has exactly one subject (entity or relationship). Timestamps in UTC.
- PostgreSQL is the source of truth; NetworkX graphs and UI projections are derived.

**Evidence storage:** generated storage keys, never user paths. Validate size, detected type, decode and pixel count
(photos) or container, codec and duration via ffprobe (videos: MP4/MOV/WebM, ≤ 2 min, ≤ 200 MB, [D11](decisions.md));
write to a staging file, hash, rename atomically, then commit metadata. Keep originals at full resolution; previews
are separate. Served only through authenticated, site-scoped endpoints; the directory is outside the static root.

## 4. Input formats (Reonic dataset)

The dataset is in [`data/data_reonic_big_hack/`](../data/data_reonic_big_hack/) ([D8](decisions.md)).

| File | Shape | Notes |
| --- | --- | --- |
| `checklist.types.ts` | TypeScript contract for checklists | Authoritative; mirrored as Pydantic models ([D6](decisions.md)). `CONTEXT.md` mentions `schema.json`; it does not exist. |
| `checklist.example.en.json` | `{type: "h360Offer", blocks: [...]}` | 4 blocks, 76 items, UUID item IDs, no `conditionalAction` used. Two blocks share the name "Step 1 - Grid operator registration". |
| `transcript-{1,2,3}.json` | `{meetingName, segments: [{timeSeconds, speaker, text}]}` | Speakers are `Speaker 1`/`Speaker 2`; no segment IDs, so the segment's array index is its ID. Role (consultant/homeowner) is inferred and marked inferred. |
| `Hackathon Images/*.jpeg` | 48 Gemini-generated photos | Opaque names (`Gemini_Generated_Image_…`), contrary to the brief. Not linked to the transcripts. |
| Video uploads (ours) | MP4/MOV/WebM, ≤ 2 min, ≤ 200 MB | Not in the dataset; test clips are generated ([D14](decisions.md)). Evidence locator `{video_id, t_seconds}`; keyframes stored as derived photos with `derived_from = {video_id, t_seconds}`. |

Evidence IDs exposed to the model are neutral (`photo-07`, `video-01@42s`, `transcript-2#14`), never filenames.

## 5. Checklist engine

Pydantic models mirror `checklist.types.ts` one to one; import rejects unknown item types and invalid references
explicitly. The original JSON is stored unchanged for export.

| Type | Answer shape |
| --- | --- |
| `Radio` | One `partId`, or null. `required` is item-level. |
| `Checkbox` | Set of `partId`s; each part is its own task with its own `required`. |
| `Freetext` | Markdown string; `isSingleLine` hints at short answers. |
| `Image` | Map `partId → [evidenceId]`, at most `maxAttachments`, matching `allowedAttachmentType`: `Image` takes photos and keyframes; `Video` takes clips; `All` takes both; `Both` (legacy) photos and PDFs. |
| `Signature` | Never written by AI. |
| `Title`, `Description` | Context only. |
| `PlannedLayout`, `Datasheets`, `ComponentList`, `CircuitPlan` | Display-only, not filled. |

**Conditions** (`conditionalAction`, on block, segment or item): `show` = hidden unless the condition holds; `hide` =
hidden while it holds. Condition `partFilled(itemId, partId) == filled`: a Radio/Checkbox part is filled when
selected, an Image part when it has an upload; parts of a hidden item count as not filled. References only point
backwards (earlier block / earlier segment in the block / earlier item in the segment), so one forward pass evaluates
everything. If the controlling answer is unknown, the governed element is `pending`, not hidden. Hidden elements
inherit down (block → segments → items).

Status, applicability and review state are separate fields ([PRD §8](PRD.md#8-checklist-semantics)). Export returns
the template structure with answers keyed by item and part ID, plus a companion manifest: evidence per answer,
status, confidence, findings, readiness and revision.

## 6. Site knowledge graph

A constrained ontology driven by the checklist: site, building, roof surface, space, electrical system, meter cabinet,
service connection box, heating system, boiler, hot-water tank, heat pump location, customer requirement. Add types
only when a checklist item or flag needs them.

- Claims are stored as assertions, never as "last write wins" properties; the current view is derived from
  verification, review and time.
- A relationship (`LOCATED_IN`, `CONNECTED_TO`, …) follows the same evidence rule as an attribute.
- Entity resolution prefers exact identifiers (serial, meter number); type alone never merges two devices.
- Retrieval: load the site subgraph from PostgreSQL, traverse 1–2 hops in NetworkX, include competing assertions and
  original evidence references. No embeddings until a measured retrieval failure justifies them.

## 7. Analysis runs and incremental updates

```mermaid
sequenceDiagram
    participant U as User
    participant A as API
    participant D as PostgreSQL
    participant B as Background task
    U->>A: Upload evidence / correct answer
    A->>D: Save, increment site input revision
    A->>B: Start run for revision N (per-site lock)
    A-->>U: 202 + run ID
    B->>D: Read revision N and affected context
    B->>B: Pipeline (cached extractions reused)
    B->>D: Publish in one transaction if revision still N
    alt revision moved on
        B->>D: Mark stale; start run for latest revision
    end
    A-->>U: SSE events; client refetches
```

- One run per site at a time (`asyncio.Lock` keyed by site); different sites run concurrently up to the model
  concurrency limit.
- Extraction results are cached by source hash + model + prompt/schema version, so a re-run is cheap.
- On app startup, runs left `running` are marked `interrupted`; the user re-runs. No crash-resume ([D2](decisions.md)).
- A human request is domain state, not a waiting task: the run publishes unresolved findings and ends; the response
  starts a new run.
- Professional corrections stay authoritative; new contradicting evidence reopens review. Homeowner input stays a
  report until accepted. Approved handovers are immutable; later changes show as a diff to the snapshot.

## 8. API and live progress

Versioned REST under `/api/v1`, Pydantic response models, one error format, OpenAPI generated.

| Resource | Routes |
| --- | --- |
| Auth | `GET /auth/me` |
| Sites, visits | `/sites`, `/sites/{id}/visits` |
| Evidence | `/sites/{id}/evidence`, `GET /sites/{id}/evidence/{eid}/content` |
| Knowledge | `GET /sites/{id}/graph` |
| Checklists | `/sites/{id}/checklists`, item correct/accept/reject commands |
| Findings, clarifications | `/sites/{id}/findings`, `/sites/{id}/clarifications` |
| Runs | `POST /sites/{id}/runs` (202), `GET /sites/{id}/runs/{rid}` |
| Events | `GET /sites/{id}/events` (SSE) |
| Handover | `/sites/{id}/handovers`, export |
| Copilot | `POST /sites/{id}/copilot`, `POST /sites/{id}/copilot/stream` (NDJSON: thinking topics, then the reply, [D47](decisions.md)), `POST /sites/{id}/copilot/transcribe` (spoken question → text, nothing stored, [D46](decisions.md)) |
| Homeowner | `POST /invites/{token}/accept`, scoped contribution commands |
| Health | `/health` |

Mutating review commands carry the expected revision; stale edits get `409`. SSE events are persisted run events
(cursor, site, run, revision, kind, small payload): `analysis.started`, `stage.started` (payload `stage`: extracting, linking, analysing, verifying, publishing; D45), `evidence.processed`, `finding.proposed`,
`finding.reviewed`, `answer.published`, `clarification.required`, `analysis.completed`, `analysis.failed`. This list is the
only event vocabulary; the UI choreography in [UI_UX §6](UI_UX.md#6-motion) uses exactly these. Reconnect with the last event
ID; TanStack Query invalidates affected queries. Polling is the fallback.

## 9. Authentication, authorization, security

- The demo uses the seeded Clara Consultant identity. Anyone with demo access can act as Clara.
  The server checks the origin on mutations. Vite proxies `/api` in development to stay same-origin.
- Homeowner: invite link with a random token stored hashed, expiring, single-use, bound to one site and the
  `homeowner` role. Accepting it issues a site-scoped session. No homeowner account.

| Action | Professional | Homeowner |
| --- | --- | --- |
| Create site, choose checklist, invite | Yes | No |
| Contribute evidence | Assigned sites | Own site, requested items only |
| Correct, accept, reject answers | Yes | No (submits an observation instead) |
| See full findings | Assigned sites | Only what is asked of them |
| Answer clarification | Yes | Those assigned to them |
| Approve handover, export | Yes | No |

Every endpoint, file, SSE stream and export checks membership and role. Runs reload scope from the server-created
run ID; the pipeline never receives a site ID from a model.

| Threat | Mitigation |
| --- | --- |
| Prompt injection in photos or transcripts | Sources are data; the pipeline has no side-effect tools; all proposals validated ([AGENT_WORKFLOWS §6](AGENT_WORKFLOWS.md#6-trust-and-publication-policy)). |
| Cross-site access | Scoped queries, constraints, negative tests. |
| Unsafe uploads | Size/type/decode/pixel limits, generated keys, private directory. |
| Secret leakage | `.env` only; redacted logs; nothing in the browser bundle. |
| Stale or repeated edits | Revision checks, idempotent commands, transactions. |

Aikido scan early and before submission; material findings fixed or documented.

## 10. Frontend

One React app for both roles; route guards are UX, the backend decides. Visual and interaction design: [UI_UX](UI_UX.md).

| Feature | Notes |
| --- | --- |
| Site workspace | Evidence upload, live progress, open findings, readiness. |
| Checklist | Renders any `checklist.types.ts` template; status chip + text; evidence popover; correct/accept/reject. |
| Evidence inspector | Original photo; video player at the cited second; transcript span with speaker and time. |
| Property explorer | Component list (always) plus the per-site isometric schematic house (D35); selecting an entity shows its evidence and findings. 2D graph P1. |
| Clarifications | Typed forms with an explicit "unknown" option (A2UI is P1). |
| Homeowner page | Mobile-first, invitation-scoped upload and answers. |
| Handover | Readiness, open issues, export. |

Visual views read the same entity IDs; unknown locations stay unplaced; no model-generated rendering code.

## 11. External integrations

| Integration | Use | Without it |
| --- | --- | --- |
| Gemini (P0) | All pipeline stages, including video (Files API) | No analysis; the app still starts and shows the error. |
| Gradium (P1, built) | Voice notes → derived Reonic transcript at upload (`integrations/gradium.py`) | The audio is kept with `processing_error`: upload a transcript or type a note. |
| Tavily (P1, built) | Equipment references from read identifiers, on demand (`integrations/tavily.py`) | `503 tavily_unconfigured`; external detail unavailable. |
| Vonage (P1, built) | SMS after professional approval (`integrations/vonage.py`) | Send fails as `vonage_unconfigured`; the invite link is returned to copy. |
| Aikido | Security scan | Local scanners; limitation disclosed. |

Each adapter is one `Protocol` plus one httpx class, replaced by a fake in the gate (D30). Optional integrations are off unless their key is set. Searches never include names or addresses. Outbound messages
are domain records sent only after professional approval, never by the pipeline.

## 12. Configuration and running

`.env.example` holds names only:

```dotenv
APP_BASE_URL=http://localhost:8000
DATABASE_URL=postgresql+psycopg://reonsight:reonsight@localhost:5432/reonsight
EVIDENCE_STORAGE_PATH=.data/evidence
AUTH_SECRET=
AI_DEFAULT_MODEL=
GEMINI_API_KEY=
GRADIUM_API_KEY=
TAVILY_API_KEY=
VONAGE_API_KEY=
VONAGE_API_SECRET=
```

Settings validated at startup. Per-task model routing and budgets: [AGENT_WORKFLOWS §7](AGENT_WORKFLOWS.md#7-model-routing-and-budgets).

```bash
docker compose up -d postgres   # the only container
make migrate seed               # Alembic + seeded users and demo site
make dev                        # uvicorn --reload + vite
```

Demo build: `pnpm build` output served by FastAPI from one port. Data in `postgres_data` and `.data/evidence`
persists; reset is an explicit command, never part of startup.

## 13. Repository layout

Target layout; create directories only when code lands.

```text
docs/                 PRD, ARCHITECTURE, AGENT_WORKFLOWS, TESTING, decisions, spec/, track/
data/                 Reonic dataset (private repo)
backend/
  pyproject.toml
  migrations/
  src/reonsight/
    main.py           app composition, lifespan, static SPA
    settings.py
    api/              routes, deps, SSE
    db/               SQLAlchemy models, session
    auth/             demo installer, homeowner sessions, invitations
    sites/  evidence/  knowledge/  checklists/  findings/  collaboration/
    pipeline/         LangGraph graph, stages, prompts, contracts (see AGENT_WORKFLOWS §9)
    integrations/     gemini, gradium, tavily, vonage
    runs/             background runs, locks, events
  tests/              unit/, integration/, live/
frontend/
  src/app/  src/components/  src/features/<feature>/  src/lib/
  e2e/
evaluation/           fixtures/, runner.py, scorer.py, reports/
compose.yaml          postgres only
Makefile
```

Domain packages own their rules; routes stay thin; provider SDKs only inside `integrations/`.

## 14. Gate and build order

**Gate:** `make gate` = `ruff check` + `ruff format --check` + `pytest -m "not live"` (unit + integration against the
Compose PostgreSQL) + `pnpm lint && pnpm test && pnpm build` (frontend half only once `frontend/package.json` exists). It never calls a live model or paid API. Details in
[TESTING §2](TESTING.md#2-the-gate).

| Phase | Delivers | Done when |
| --- | --- | --- |
| 1 Foundation | Compose Postgres, app + SPA skeleton, Gemini smoke test, checklist import | Image + structured output works with the chosen model ID. |
| 2 Vertical slice | Ingestion (photos, video, transcript), pipeline, graph, checklist answers, flags, export | Test visit 1 produces supported answers and open issues, including from its video. |
| 3 Interaction | Evidence inspector, live progress, corrections, re-run | A correction and a new photo update only affected items. |
| 4 Access | Fixed installer, invite link, homeowner page, authorization tests | Homeowner contributes; cross-site access denied. |
| 5 Explorer | Component list + schematic 3D house linked to evidence | Same IDs and evidence as the checklist; WebGL fallback works. |
| 6 Submission | Evaluation report, security scan, README, recorded demo | P0 acceptance scenarios repeat; limits documented. |

P1 features start only after phase 6 is reachable. Cut checkpoints Sunday 08:00 and 11:00, freeze 13:00 ([D18](decisions.md)).
