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
