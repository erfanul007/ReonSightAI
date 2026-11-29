# Spec — Assistant-led UI redesign (Daylight Energy)

Branch `feat/ui-redesign` · 2026-11-29 · Owner request: an assistant-led UI that doesn't look AI vibe-coded, explains its
agents in business terms, serves both user types, and ends in a focused report. Design is settled in `ui-ux/` (13
decided boards, `ui-ux/README.md`), `ui-ux/design-system/reonsight.html`, `docs/UI_UX.md` v2.0, D34 and D35.

## Goal

Clara drops a visit on the assistant and is carried from evidence to an honest report. The assistant speaks first
whenever it needs her, explains every answer, and gets the homeowner's missing photo onto the house live.

**Demo moment:** the UI_UX §9 storyboard end to end on the live backend. Drop the Lindenweg visit; the chat splits
and evidence flows; the house assembles. "Why?" on the meter cabinet shows its trail. The asbestos question takes the
stage. Clara approves the SMS. The homeowner taps their house marker and sends the photo, and it ripples onto Clara's
house. The report says "Not yet." and exports.

## Out of scope

- Backend pipeline, prompts and model routing; trust, readiness and safety rules (all unchanged).
- The 2D Connections graph (FR-27), A2UI JSON rendering from `…/a2ui` (our own typed controls render the same
  clarification), the Tavily references UI beyond the copilot's `lookup_references` action, and the persona dropdown.
- Dark theme, i18n, and a native app (the phone layout is the same web app).

## Decisions

| # | Choice | Rejected, why | Conf. |
| --- | --- | --- | --- |
| 1 | **Scope: P0 through P1 in one slice** (owner): S1, J3, D35 house, E2, Q3, RF + export, H3, X1, M3, C3, F1+F2, P2. Backend changes only where a screen needs data it lacks. | P0 first then P1 (owner wants it all now). | owner |
| 2 | **Rewrite the frontend features from scratch** (owner); keep `src/api/` (types, http, mock, hooks) and extend it additively. Delete `features/flow`, `features/sites`, `features/homeowner`, `features/auth` and their tests once the new screens replace them. | Port the old flow logic (owner: start clean). | owner |
| 3 | **The assistant speaks first through code templates** built from events plus the snapshot. Triggers: run started, progress milestones, `clarification.required`, finding proposed (blocker), `analysis.completed`, `analysis.failed`, `answer.published` (homeowner input). The SMS card is not an event: it appears when `draftFollowup` resolves or `listFollowups` holds an unsent draft. Each message carries a typed card (Q3 question, F1 SMS draft, retry). **One copilot-written C3 summary**, fetched only when `analysis.completed` arrives live and cached in TanStack Query under `['copilot-summary', siteId, revision]` with `staleTime: Infinity` (a reload shows the template summary, never a new paid call); free-typed questions go to the copilot. | Copilot phrases every event (~30 s latency each, risk of wrong phrasing). | owner |
| 4 | **House = D35 generator:** a pure `buildHouseModel(entities)` plus one isometric SVG renderer, used on every surface. Remove `three`, `@react-three/fiber` and `@react-three/drei`. | Keep R3F (two implementations, WebGL fallback). | owner |
| 5 | **Report PDF = print CSS** on the report route (`window.print()`), laid out as R2's document. The existing JSON export stays as "Export data". | A PDF library (new dependency, more time). | 80 |
| 6 | **Backend for H3, three small additions.** (a) `Clarification.zone: Zone \| None`, the zone of its first linked entity (graph `clarification_ids`, `api/schemas/graph.py:28`); `None` when there's no link or the linked zones disagree; `None` shows the "front door" marker. (b) A homeowner-safe `GET /sites/{id}/house` returning only `{type, zone, existing}` per entity (no labels, values or findings), so H3 can draw the site's own shape. (c) Homeowners also get their **answered** clarifications (question + their own response; `routes/clarifications.py:25` returns only open ones today), so "Sent" vs "Confirmed" works. | A fixed generic house for homeowners (breaks D35); guessing zones from item IDs. | 80 |
| 7 | **Api additions (additive):** `askCopilot`, `createClarification` (also used for "request evidence" on a finding, with `finding_id` set, since `routes/findings.py` has only `:accept`/`:dismiss`), `listFollowups`, `draftFollowup`, `sendFollowup`, `lookupReferences`, `getHouse`, mapped in `http.ts` and stubbed in `mockApi`. | A second client (two shapes). | 85 |
| 8 | **Phone = the same routes, responsive.** Below 768 px the site renders as the P2 assistant pocket; voice notes record with `MediaRecorder` and upload as audio (the backend transcribes them, FR-05). | A separate mobile route (duplicate logic). | 75 |
| 9 | **Fonts self-hosted** with `@fontsource-variable/bricolage-grotesque`, `@fontsource-variable/inter` and `@fontsource/jetbrains-mono` (offline demo). Versions resolved per CLAUDE.md before adding. | Google Fonts CDN (demo offline risk). | 80 |

Draft D-entry for the record (added to `decisions.md` at T13): **D36: the assistant speaks first through templates.**
Decision 3 above, with its rejected option.

## Assumptions

- Routes: `/` home, `/sites/:siteId` (phase from the snapshot; `?view=report|why:<itemId>|question:<id>` in search params), `/sites/:siteId/report/print`, `/invite/:token`.
- Phase rule: no evidence → start; run running → working; open blocker findings or open professional clarifications → needs-you; otherwise report. `failed`/`stale` overlays the current phase (X1).
- "Facts noticed" in E2 = the sum of entity assertions (the snapshot has no observation count); labelled "facts".
- Motion uses the installed `motion` package; no new animation library.
- Clara's chat thread is derived state (snapshot + events seen this session), not persisted; reload rebuilds it from the snapshot without replaying animations.
- The build fans out to subagents per task with owned paths, like PLAN.md. The lead integrates and runs the gate. Shared files have one owner: T3 owns `features/assistant/templates.ts`, and T12 owns `src/lib/motion.ts` (features import presets from it, they don't define their own).
- Two users at once: the homeowner runs in a separate private, phone-sized window (D17), because accepting an invite replaces the session cookie (`routes/invites.py:36`); the e2e uses two browser contexts.

## Screens

| Screen | Empty | Loading | Error | Success |
| --- | --- | --- | --- | --- |
| Home (S1) | Greeting + composer, "No sites yet" | Site chips skeleton | API offline line + retry | Chips with mini house and verdict |
| Site · start | Chat stage with drop zone | Snapshot skeleton | X1 message | Upload cards stream, then "Start" |
| Site · working | — | — | X1: failed run keeps the last result, retry | E2 flow live, house assembling, pill "31 of 48" |
| Site · needs you | — | — | Save failure on the card, retry, revision conflict refetch | Q3 stage, one at a time, "up next" |
| Report (RF) | — | Skeleton tiles | X1 | House hero, verdict, attention, checklist bars, provenance; print view |
| Why trail | "No sources" (never invented) | — | — | Seen / said / conflict / decided / Skeptic |
| Copilot (C3) | — | Shimmer "Looking at the evidence…" | "I can't find evidence for that" brief | Brief with sources, Not known, actions |
| SMS (F1+F2) | — | Sending state | `vonage_unconfigured` → copy text and link | Receipt, blue markers, timeline |
| Homeowner (H3) | "Nothing needed right now" | Skeleton | Expired or invalid link page | House with own markers, tasks, Sent vs Confirmed |
| Phone (P2) | Pocket with "Still needed" | — | X1 | Voice note → transcript → proposed answer |

## Tasks

Check command unless stated: `cd frontend && pnpm lint && pnpm test && pnpm build`. Every task adds or updates the
tests it names; a task ends demoable in `pnpm dev` (mock) or against the live API (`VITE_API_MODE=http`).

| ID | Delivers | Files | Test | Depends |
| --- | --- | --- | --- | --- |
| T0 | Foundation: D tokens in `index.css` (UI_UX §2), self-hosted fonts, remove R3F deps, delete old features + their tests + `e2e/journey.spec.ts`, new routes with placeholder pages, `components/ui` primitives (Button, Pill, StatusChip, Cite, ConfidenceLabel, Tile) | `src/index.css`, `src/main.tsx`, `src/app/App.tsx`, `src/components/ui/*`, `package.json` | `components/ui/ui.test.tsx`: status chips render icon + text for all 5 statuses | — |
| T1 | Api additions (decision 7) + hooks; backend additions (decision 6 a–c) | `src/api/{types,http,hooks}.ts`, `src/api/mock/mockApi.ts`, `backend/src/reonsight/api/schemas/clarifications.py`, `routes/clarifications.py`, a new `routes/house.py` + `routes_table.py`, backend tests | `http.test.ts` per new method; backend tests: heat-pump-linked clarification → `zone="outside"`, conflicting zones → `None`; homeowner sees an answered request with its own response; `/house` exposes no labels or values to a homeowner. Check: `make gate` | T0 |
| T2 | House: `buildHouseModel` (D35 rules) + `IsoHouse` SVG + `ComponentList` | `src/features/house/*` | `buildHouseModel.test.ts`: roof per roof surface, basement only when zoned, "+n" over 3, unplaced tray, unknown roof dashed; renders Lindenweg fixture | T0 |
| T3 | Assistant core: message model, event → template messages (decision 3), composer (text → copilot, files → upload), thread panel, top pill | `src/features/assistant/*` | `templates.test.ts`: each trigger event yields its message + card; no message for routine events | T1 |
| T4 | Home (S1) + site shell (J3 phases, chat stage → split → report full width, phase rule) + upload and start run | `src/features/home/*`, `src/features/site/*` | `SitePage.test.tsx`: phase from the snapshot for the 4 states; upload shows cards | T2, T3 |
| T5 | E2 evidence flow + "Why?" trail (from `ItemAnswer.evidence`, history, findings) | `src/features/evidence-flow/*`, `src/features/why/*` | `flowCounts.test.ts`; `WhyTrail.test.tsx`: the meter cabinet trail lists seen, said, decided | T4 |
| T6 | Q3 question stage: blocker findings (accept / dismiss with note / request evidence) and professional clarifications (typed controls + "I don't know"); "Ask homeowner" creates a clarification | `src/features/questions/*` | `QuestionStage.test.tsx`: order (blockers first), each control kind, "I don't know", revision conflict refetch | T4 |
| T7 | RF report + print view + JSON export + approve (disabled with reason while blocked) | `src/features/report/*` | `Report.test.tsx`: "Not yet." with blocker; attention ordered by who acts; checklist bars sum to readiness | T2, T5 |
| T8 | C3 copilot brief + typed actions (`open_evidence`, `highlight_entity`, `focus_item`, `propose_correction`, `propose_clarification`, `lookup_references`); completion summary per revision (decision 3 cache) | `src/features/copilot/*` | `CopilotBrief.test.tsx`: invalid targets not rendered; "can't find evidence" brief; actions do nothing until clicked | T3 |
| T9 | F1 SMS draft card + F2 phone preview + send + receipt + timeline; copy fallback on `vonage_unconfigured` | `src/features/followup/*` | `Followup.test.tsx`: approve sends once; fallback shows copy; number shows the 3-digit suffix only | T1, T3 |
| T10 | H3 homeowner page: house with own markers by `zone`, Q3 tasks with example and framing guide, Sent vs Confirmed, expired link | `src/features/homeowner/*` (new) | `Homeowner.test.tsx`: no internal findings rendered; markers per zone; unknown zone → "front door" marker | T1, T2 |
| T11 | P2 phone pocket: responsive layout, still-needed brief, voice note recording + upload | `src/features/site/mobile/*` | `Pocket.test.tsx`: under 768 px renders the pocket; voice upload calls `uploadEvidence` with an audio file | T4, T8 |
| T12 | X1 failures everywhere + M3 motion (UI_UX §6 table) + reduced motion | `src/lib/motion.ts`, X1 copy via the T3 templates export | `motion.test.tsx`: reduced motion renders end states; no replay on reload | T5–T11 |
| T13 | Playwright demo journey (storyboard §9 on mock; installer and homeowner in two browser contexts), live smoke on the backend, README and decisions D36, PLAN.md rows | `frontend/e2e/*`, `docs/decisions.md`, `PLAN.md` | `pnpm e2e` green; live smoke log pasted in Deviations. Check: `make gate && cd frontend && pnpm e2e` | all |

Cut lines (D18): at 08:00, if T7 is not green, T12 drops to plain transitions and T11 to the desktop layout only. At
11:00, anything not demo-ready takes its fallback: C3 → the plain copilot answer, F1+F2 → copy link, H3 markers →
a task list. 13:00 freeze.

## Deviations

- T1: `sendFollowup(siteId, followupId, { text, phone })`, because the backend send body requires the approved text and the number. `vonage_unconfigured` is a 200 with `state: 'failed'`, `error: 'vonage_unconfigured'` and `inviteUrl`, not an HTTP error. `phoneSuffix` comes masked from the backend (`***678`).
- T1: `/house` marks only `heat_pump_location`, `battery_location` and `inverter_location` as not existing (the graph has no installed flag); a `shortcut:` comment says so. An answered clarification keeps its zone because the zone rule reads findings in any state.
- T2: the house test is `buildHouseModel.test.tsx` (it renders JSX). "Decided" = a finding on the entity accepted by the professional → sun. Roof shape comes only from a `shape`/`roof_shape` assertion, so today's roofs draw dashed. One block per site (no building entity type).
- T0: `@theme static` so every token is emitted for inline SVG `var()` use.
- T3/T4 integration: live events carry `clarificationId` and the backend's singular `item_id` (sse mapper); `ThreadPanel`'s scroll effect returned Chromium's Promise as a cleanup and blanked the page; fixed.
- T4: a site with evidence but no run counts as **start** (not report), matching "upload cards stream, then Start". The Api has no create-site method, so the home composer hands its text/files to the chosen site.
- T5: the E2 last column is "What we flagged" (findings), not "re-checked by the Skeptic": the snapshot holds no Skeptic verdicts.
- T6: "Ask homeowner" asks for a photo when the finding's text mentions a photo, else free text; then drafts the SMS.
- T7: added `approveHandover(siteId, expectedRevision)` (POST `/handovers`). The mock now keeps an accepted blocker blocking (D24/D26), as the backend does. "N blockers left" counts the blocking rows shown.
- T10: `getInvitation` returns `siteId` (for `/house`). No "Confirmed" state: no field says the professional accepted a homeowner answer (shortcut comment). The backend clarification has no `example`.
- T11: `voice_note` evidence kind added to the frontend (the backend already produced it).
- Review: the live run has no stage or counts, so the http layer reads them from the event stream (`trackProgress`); backend `roof_surface`/`service_connection_box`/`boiler` map to UI types and `building`/`site`/`space` shape the drawing without a marker. One blocker and one question message per run (count + first), since a live run raised 37 questions. Home chips have no mini house (a snapshot per site; shortcut comment).
- Owner, after the fidelity pass: no "For" site picker on home (not on S1). A home drop or question goes to the site the evidence names (street address in the message or in a transcript/note file; text match, no model call) after a one-line "Adding to … · Not right? Change"; when nothing names one, the assistant asks once with the sites and "New visit", and a new visit asks only the address. Adds `createSite` (POST `/sites` + the default checklist), superseding T4's "no create-site" assumption. Dropping on a site's page always adds to that site (D22).
- T12: a failed run keeps the split layout so the assistant can explain it (X1), instead of the full-width report.

## Open questions

- Readiness after an accepted blocker stays blocked (D26); the report copy says "booked, still blocks". Confirm wording at the demo rehearsal.
- Challenger: all 5 findings were verified in the code and applied (decisions 3, 6, 7; Assumptions; T1, T5, T8, T12, T13). Its finding 3 was applied with a variant: no persona dropdown, the D17 private window and two e2e contexts instead.
