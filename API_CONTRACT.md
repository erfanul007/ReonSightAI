# API contract (frontend ↔ backend)

Frozen for V1. Aligned with the backend spec on `feat/backend-p0` (`docs/spec/2026-11-28-backend-p0.md`, D24 enums,
`zone`); when `backend/openapi.json` lands, `src/api/http.ts` adapts its routes and snake_case to this `Api` interface. Changes go through the lead and are sent to every affected agent.
**Source of truth for shapes: [`frontend/src/api/types.ts`](frontend/src/api/types.ts)** (the backend mirrors it in Pydantic).
Semantics come from PRD §8 (statuses, applicability, review state) and ARCHITECTURE §8 (events).

## Endpoints (`/api/v1`, all site-scoped, JSON, one error format `{error: {code, message}}`)

| Method | Path | Api method | Returns |
| --- | --- | --- | --- |
| GET | `/sites` | `listSites` | `SiteSummary[]` |
| GET | `/sites/{siteId}/snapshot` | `getSnapshot` | `SiteSnapshot` |
| POST | `/sites/{siteId}/evidence` (multipart, or JSON `{kind, text}`) | `uploadEvidence` | `Evidence[]` |
| POST | `/sites/{siteId}/runs` | `startRun` | `Run` |
| POST | `/sites/{siteId}/answers/{itemId}/review` `{cmd, expectedRevision}` | `reviewAnswer` | `SiteSnapshot` (409 if stale) |
| POST | `/sites/{siteId}/findings/{findingId}/actions` `{cmd, expectedRevision}` | `actOnFinding` | `SiteSnapshot` (409 if stale) |
| POST | `/sites/{siteId}/clarifications/{id}/answer` `{answer}` | `answerClarification` | `SiteSnapshot` |
| POST | `/sites/{siteId}/invitations` | `createInvitation` | `Invitation` |
| GET | `/invitations/{token}` | `getInvitation` | `{siteName, askedBy, requests: Clarification[]}` |
| POST | `/invitations/{token}/clarifications/{id}` (multipart or JSON) | `submitInvitation` | `204` |
| GET | `/sites/{siteId}/handover/export` | `exportHandover` | JSON file: checklist + answers + evidence manifest + findings + readiness |
| GET | `/sites/{siteId}/events?after={cursor}` (SSE) | `subscribe` | `RunEvent` stream |

## Events (only these kinds)

`analysis.started`, `evidence.processed`, `finding.proposed`, `finding.reviewed`, `answer.published`,
`clarification.required`, `analysis.completed`, `analysis.failed`. Events are notifications: on each one the UI
refetches the snapshot; the snapshot is the truth.

## Key rules encoded in the types

- Evidence IDs are neutral: `photo-07`, `video-01`, `transcript-1`, `note-01`. Video moments use `tSeconds`,
  transcript citations `segmentIndex` (array index) plus the exact `quote`.
- `AnswerValue` per item type: Radio → `{type:'radio', partId|null}`, Checkbox → `partIds[]`, Freetext → `text`,
  Image → `slots: {imagePartId: evidenceId[]}`. Signature, Title, Description and display-only items have no answer.
- `status` (filled/missing/conflict/needs_human), `applicability` (shown/hidden/pending) and `review`
  (unreviewed/accepted/corrected/rejected) are independent fields.
- Confidence is 0..1; UI shows High ≥ 0.8, Medium ≥ 0.5, else Low (D16).
- `Entity.zone`: roof | attic | living | basement | utility_room | outside | grid_connection | unplaced (listed beside
  the 3D house). `existing:false` = installation candidate.
- Severity high | medium | info; finding state open | accepted | dismissed (+ `resolved`, mock-only until the backend
  confirms); review state adds `reopened`. Finding commands: accept, dismiss, request_evidence.
- Ready = no open finding with `blocksReadiness` and no shown required item missing/conflict (`Readiness.blockers`,
  `Readiness.missingRequired`); a blocked site is never shown as ready.

## Mock

`frontend/src/api/mock/` implements `Api` in memory from the challenge dataset (served at `/dataset/*` via the
`frontend/public/dataset` symlink). `frontend/src/api/index.ts` is the single switch to the real HTTP client.

## Backend gaps seen by the HTTP adapter (2026-11-28, updated against backend `d6b4319`)

`frontend/src/api/http.ts` maps the backend OpenAPI to this contract. Live smoke passed (login, site list, workspace,
checklist with 55 applicable items, SSE 200). Where the backend has no source the adapter uses the closest honest
value; these are the asks for the backend, highest demo impact first:

| Gap | UI effect today | Ask |
| --- | --- | --- |
| No route to create a clarification from a finding | "Request evidence" shows "not supported by backend yet" | `POST /sites/{id}/clarifications` (or via finding) |
| No export of an unapproved handover | frontend builds a client-side draft (`draft: true, approved: false`) | server-side draft export |
| Finding review stores no note | an accepted blocker shows "Closed as accepted" without the professional's resolution note | return `review_note`, `reviewed_by`, `reviewed_at` |
| Attributes have no confidence | inspector shows no confidence for observations | `confidence` on Attribute |
| Unanalysed items come back as `status: missing` | frontend treats `updated_at == null && value == null` as "not analysed yet" | `status: null` until first published |
| Backend options include "I don't know" | frontend hides it and sends `unknown: true` instead | none needed, documented |
| Entity has no installed/candidate flag | frontend guesses: `*_location` types are candidates, others existing | `existing: bool` on graph entities |
| Answer has no per-item revision or history | no change highlight, no correction attribution | `changed_in_revision`, `history[]` on ItemState |
| Run REST has no stage/source counters | status line can't show "extracting 4/9" | `stage`, `processed_sources`, `total_sources` on Run |
| Evidence has no area or quality flags | tray shows everything under "Unassigned" | `area`, `quality_issues` on Evidence |
| Site list lacks scope, visit label, counters, last update | generic site rows | add to `Site` or a `SiteSummary` |
| Invite has no inviter name | homeowner page says "your installer" | `asked_by` on invite/me |
| Transcript speaker role not exposed | role shown as unknown | `role` (inferred) per segment |

Local dev note: the backend's origin check allows only `http://localhost:8000` and `http://localhost:5173`, so run the
frontend dev server on 5173 (default) in http mode, or add the port to `allowed_origins`.

## P1 backend routes (`feat/backend-p1`; shapes in `backend/openapi.json`)

| Method | Path | Returns | Notes |
| --- | --- | --- | --- |
| POST | `/demo/persona` `{role, site_id?}` | `Me` | Navbar dropdown (D31): `professional` clears the cookie; `homeowner` signs in as that site's homeowner. |
| POST | `/sites/{id}/copilot` `{question}` | `CopilotReply` | `{answer, citations: EvidenceRef[], unknowns[], actions[]}` (D28). |
| POST | `/sites/{id}/clarifications` `ClarificationIn` | `Clarification` | Professional creates a request (retake, copilot proposal); 409 if stale; 422 `unsafe_request`. |
| GET | `/sites/{id}/clarifications/{cid}/a2ui` | A2UI v0.9 messages | Render with an A2UI renderer; submit to `…/response` (D29). |
| GET/POST | `/sites/{id}/entities/{eid}/references` | `ExternalReference[]` | Tavily lookup (FR-12); always `external`, never site evidence. |
| GET/POST | `/sites/{id}/followups` `{clarification_ids?}` | `Followup` | POST drafts the homeowner message (FR-26). |
| POST | `/sites/{id}/followups/{fid}:send` `{text, phone}` | `Followup` | Sends the approved SMS with a fresh invite link; on failure `invite_url` is there to copy. |

**Copilot actions** (`actions[].type`), all IDs checked by the backend; nothing changes until the user clicks:
`focus_item {item_id}` · `open_evidence {evidence}` · `highlight_entity {entity_id}` ·
`propose_correction {item_id, value}` → `:correct` · `propose_clarification {draft}` → `POST …/clarifications` ·
`lookup_references {entity_id}` → `POST …/references`.

Also new: `Evidence.kind` `voice_note` (its transcript is a derived `transcript` row), `Clarification.kind`
`measurement` with `unit`, `GraphEntity.references` and `GraphEntity.clarification_ids`, finding kind `quality` with
next action "Request a retake".
