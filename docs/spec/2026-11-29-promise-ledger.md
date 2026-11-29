# Spec — Promise ledger: what the consultant said on site, checked against what came home

Branch `claude/project-thread-6hauz1` · 2026-11-29 · Owner request: pick one differentiating feature, build it deep and
end to end, make its demo path bulletproof.

## Goal

During a visit the consultant narrates every shot out loud ("And the house connection box, the grey one below. I'll
take a picture of that too.") and reads meter numbers aloud. The sample transcripts hold 7 to 11 such promises per
visit. ReonSight turns every spoken promise into an expected shot, checks it against the checklist's photo slots, and
uses the consultant's own words as the evidence when a shot is missing. Spoken meter numbers and readings are listed
next to what the checklist holds.

**Why this one:** it is grounded in Reonic's own data (no other source tells us what the consultant *meant* to
capture), it attacks the second visit directly, and the detection runs in code: no model call, no key, instant on
upload, identical on stage and in tests.

**Demo moment (V3, Birkenweg):** the transcript goes in and the ledger lists 9 promised shots before any AI runs.
After analysis one row turns coral: "12:52 · 'And the house connection box, the grey one below. I'll take a picture of
that too.' · No photo in the visit." One click drafts a safe homeowner request ("a photo of the closed grey house
connection box"). For the open meter cabinet the request button is replaced by "Consultant only": the homeowner is
never asked to open electrical equipment (PRD §9).

## Out of scope

- A model call for promise detection (rules only; `# shortcut:` notes where a model would generalise better).
- Photo-to-promise matching by capture time (the dataset photos carry no EXIF time).
- Changing readiness (D24): a missing promised photo is a `medium` finding and never blocks a handover by itself.

## Decisions

| # | Choice | Rejected, why | Conf. |
| --- | --- | --- | --- |
| 1 | **Detection in code.** First-person capture cues ("take/get a picture", "photograph", "Photo.", "film it") said by the consultant (the speaker with the most cues). Negated or past cues ("I didn't take photos") are ignored. | A model call per transcript (latency, key, run-to-run variance on stage). | 85 |
| 2 | **Target = checklist Image items, matched by title**, using a rule table of installer phrases (boiler → current heating system, "grey box … grid operator" → service connection box, "core hole … from in here" → wall penetration inside) scored over the promise and its context (2 segments before, 1 after). Unmatched promises stay in the ledger as "not in the checklist". | Item IDs in rules (template-specific); title-token overlap only (misses "the spot", "the whole thing"). | 75 |
| 3 | **Status from the published checklist:** `kept` when a target slot holds evidence, `missing` when an analysis has completed since the transcript arrived and every target slot is empty, `waiting` before that, `noted` when no slot matches. | Guessing from photo counts. | 85 |
| 4 | **Findings:** each `missing` promise on a shown item becomes one `missing` / `medium` finding (fingerprint `promise:<source>:<segment>`), synced at the end of every publish and kept out of the initial-run retraction. Evidence is the transcript quote. | A separate store (would not reach review, report or copilot). | 80 |
| 5 | **Ask the homeowner:** `POST /sites/{id}/promises/{promise_id}:request` drafts a `request_photo` clarification from a safe template; it is refused when the subject needs opening equipment or the roof (`homeowner_safe = false`, shown as "Consultant only"). | Free-text request from the UI (unsafe wording). | 85 |
| 6 | **Spoken readings:** meter numbers spelled aloud ("one E S Y, one one six one …" → `1ESY1161842907`) and OBIS readings ("one-point-eight-point-zero … sixty-one thousand eight hundred seventy-four" → 1.8.0 = 61874 kWh) parsed in code and compared with the checklist's meter-number answers: `matches`, `differs`, `not_in_checklist`. | Model extraction (same reasons as 1). | 75 |
| 7 | **UI is self-contained** in `frontend/src/features/promises/` with its own scoped Daylight Energy tokens, one route `/sites/:siteId/promises` and one entry link, so it drops into the redesign (D34) unchanged. | Building into `features/flow` (deleted by the redesign). | 80 |

## API

`GET /sites/{site_id}/promises` (professional) →

```json
{
  "consultant_speaker": "Speaker 1",
  "analysed": true,
  "counts": {"promised": 9, "kept": 6, "missing": 1, "waiting": 0, "noted": 2},
  "promises": [{"id": "transcript-01:130", "source_id": "transcript-01", "evidence_id": "…", "segment": 130,
                "t_seconds": 772.6, "quote": "…", "medium": "photo", "subject": "House connection box",
                "item_ids": ["2dd18f63-…"], "item_title": "Photo of the service connection box",
                "status": "missing", "kept_evidence": [], "finding_id": "…", "homeowner_safe": true,
                "request_question": "…", "clarification_id": null}],
  "readings": [{"id": "transcript-01:118", "kind": "meter_number", "value": "1ESY1161842907", "unit": null,
                "segment": 118, "t_seconds": 690.1, "quote": "…", "check": "matches", "checklist_value": "…"}]
}
```

`POST /sites/{site_id}/promises/{promise_id}:request` (professional, `expected_revision`) → the created
clarification; 409 on a stale revision, 422 `unsafe_request` when `homeowner_safe` is false.

## Tasks

| ID | Delivers | Test |
| --- | --- | --- |
| P1 | `promises/detect.py` (cues, consultant, subject rules) and `promises/readings.py` (spoken numbers) | `tests/unit/test_promises_detect.py`, `test_spoken_readings.py` against hand-labelled V1–V3 ground truth |
| P2 | `promises/ledger.py` (status, readings check, findings sync) + publish hook + routes + OpenAPI | `tests/integration/test_promises.py`: waiting → missing → kept; finding created, survives a run, resolves when the slot fills; unsafe request refused; homeowner gets 403 |
| P3 | Frontend `features/promises/*`, `Api.getPromises` / `requestPromisedPhoto` (http + mock), route and entry link | `PromiseLedger.test.tsx`: rows, statuses, "Consultant only", request calls the API |
| P4 | Gate (`make gate`), PR with demo steps | — |

## Deviations

## Open questions

- Rule table is tuned on the three sample transcripts; other phrasing falls back to title overlap or "not in the checklist".
