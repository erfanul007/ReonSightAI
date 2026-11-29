# Spec — voice ask and prompt suggestions (2026-11-29)

## Goal

The professional talks to the assistant instead of typing, and always sees up to three useful next prompts.

Demo moment: on a site with an open blocker, the chips above the composer read "What blocks planning?" and
friends. Tap the mic, say "why is the main fuse a problem?", tap stop: the heard question appears as the user's
message, the copilot answers with citations and focuses the item, and the chips change to the copilot's follow-ups.

## Out of scope

- Spoken replies (text-to-speech), wake word, streaming or live partial transcripts.
- Voice commands outside the copilot (start analysis, approve handover, open report).
- Voice or suggestions on the home page composer (no site, so no copilot) and on the homeowner page.
- Storing the spoken question as evidence. Voice **notes** (FR-05, the phone's big mic) stay as they are.
- Languages other than the STT default (`en`).

## Decisions

1. **Speak = ask.** A mic in the assistant composer records, the backend transcribes with the existing Gradium
   client, the transcript is sent as a normal copilot question. The copilot's existing actions are the "control".
   Rejected: fill-the-box (extra tap, weaker demo), spoken reply and app-wide commands (owner chose this option).
   Confidence 85%: read `integrations/gradium.py`, `useVoiceRecorder.ts`, `stages/copilot.py`.
2. **Transcription is its own endpoint, not part of `/copilot`.** `POST /sites/{id}/copilot/transcribe` (multipart
   `file`) → `{"text": "..."}`; the client then calls the unchanged `POST /copilot`. Rejected: one combined audio
   endpoint — it would duplicate the copilot route and hide the heard text until the answer arrives; with two
   calls the user sees what was heard first. Confidence 80%: read the route and client code.
3. **A spoken question is not evidence.** The audio is converted in a temp file and discarded; nothing is written
   to the DB and the site revision does not move. Rejected: reusing `ingest_file` (would create a `voice_note`,
   bump the revision and mark the analysis stale). Confidence 85%: read `evidence/service.py`.
4. **Suggestions = site state first, copilot follow-ups after an answer.** No question asked yet, or the last
   reply has none → up to 3 chips built in frontend code from the snapshot. After a copilot reply → the up-to-3
   `suggestions` the copilot returned in the same call. Rejected: a dedicated LLM call per page load (latency,
   paid call, empty state). Owner chose this option. Confidence 80%: read `contracts.py`, `templates.ts`.
5. **Follow-ups ride the existing copilot call.** `CopilotProposal` and `CopilotReply` gain
   `suggestions: list[str] = []`; `copilot.md` goes to `version: 2` (new cache key; old cached proposals still
   validate through the default). Confidence 85%: read `prompts/__init__.py`, `cache` use in `copilot.ask`.

Draft D-entry:

> ### D46 — Voice ask and prompt suggestions
> A spoken copilot question is transcribed by Gradium through `POST /sites/{id}/copilot/transcribe` and discarded:
> it is input, not evidence, and never moves the revision. Prompt suggestions come from code over the snapshot
> until the copilot has answered; then from `CopilotReply.suggestions`, produced in the same model call and
> cleaned by code. Extends D28 (copilot) and D30 (Gradium); supersedes nothing.

## Assumptions

- Tap to start, tap to stop (same as the phone voice note); max 120 s through the existing recorder.
- The transcript is sent straight away (owner's choice); the heard text shows as the user's message, so a
  mis-hearing is visible and the next question fixes it.
- Transcribe limits: 25 MB (`VOICE_MAX_BYTES`), professional-only (`ProfessionalSite`), same origin check as
  every route. Errors: `stt_unavailable` 503 (no key, Gradium down), `not_audio` 422 (ffmpeg cannot read it),
  `nothing_heard` 422 (empty transcript), `too_large` 413.
- Suggestion cleaning in code: strip, drop empty or > 80 chars, dedupe case-insensitively, keep the first 3.
- Chips hide while a request is pending; tapping one sends it exactly like typed text.
- Phone (Pocket): the composer mic asks, the existing big mic still records a voice note as evidence. Their
  labels differ: "Ask by voice" vs "Record a voice note".
- `useVoiceRecorder.ts` moves from `features/site/mobile/` to `features/assistant/` (the assistant must not
  import from a site feature); `VoiceNote.tsx` imports it from there.
- No new dependency. `Mic` and `Square` icons come from the installed `lucide-react`.

## Screens

Assistant panel footer (desktop `SitePage`, phone `Pocket`), top to bottom: start offer (existing) · suggestion
chips · composer.

**Suggestion chips** (`Suggestions`, a `<ul aria-label="Suggested questions">` of buttons)
- Empty: no snapshot yet → nothing rendered.
- Loading: request pending → hidden.
- Success: 1–3 chips, wrapping; tap sends the text.
- Error: none of its own; a failed ask shows the existing `copilotFailed` message and the chips return.

Snapshot chips, first three that apply, in this order:
`suggestionsFor` returns `[]` when `snapshot.evidence` is empty.
1. `readiness.blockers.length > 0` → `What blocks planning?`
2. a clarification with `state === 'open'` and `respondent === 'professional'` → `What do you still need from me?`
3. `readiness.missingRequired` not empty → `Which required answers are missing?`
4. a clarification with `state === 'open'` and `respondent === 'homeowner'` → `What should I ask the homeowner?`
5. `readiness.ready` → `Is anything still uncertain before handover?`
6. always → `What did you find on this visit?`

**Composer mic** (only when `onVoice` is passed), between the text field and send. `onVoice` and `Suggestions`
go only on the footer pill composers (`SitePage.tsx:105`, `Pocket.tsx:128`); the stage drop composer
(`SitePage.tsx:126`) and the home composer are unchanged.
- Idle: mic icon, `aria-label="Ask by voice"`.
- Recording: coral stop square, `aria-pressed`, the field's placeholder reads `Listening… 0:07`; tap stops.
- Transcribing: composer disabled through `pending` (existing behaviour).
- Unsupported browser (no `MediaRecorder`): the mic is not rendered, no alert.
- Error (denied / failed to start, only after a tap): the existing `X1_COPY.voice*` line as `role="alert"` above
  the composer. In `Pocket` the composer mic is disabled while the big voice-note mic records. Transcription failed or nothing heard: an assistant message, new copy
  `voiceNotHeard: "I didn't catch that. Nothing was sent. Try again, or type instead."`

## Tasks

Each task ends demoable and is one commit. Final check for all: `make gate`.

### T1 ✓ — Backend: transcribe endpoint
- Files: `backend/src/reonsight/api/routes/copilot.py` (route), `backend/src/reonsight/api/routes_table.py`
  (`RouteSpec("POST", "/sites/{site_id}/copilot/transcribe", "P")`), `backend/src/reonsight/api/schemas/copilot.py`
  (`Transcript{text}`), `backend/src/reonsight/evidence/service.py` (only if a small public helper is needed to
  reach `stt_factory`; do not go through `ingest_file`), `docs/decisions.md` (the D-entry),
  `docs/ARCHITECTURE.md` (route row), then `make openapi`.
- Behaviour: read the upload with the 25 MB cap, write to a `tempfile`, `audio.to_wav`, then the STT client from
  `evidence.service.stt_factory()` called through the module attribute (tests monkeypatch it; `None` → 503
  `stt_unavailable`). Join sentence texts with a space and strip; empty → `nothing_heard`. No DB write.
- Test: `backend/tests/integration/test_copilot_transcribe.py` with `FakeStt` (reuse `tone()` from
  `test_voice_note.py`): 200 returns the joined text and the site revision is unchanged; `FakeStt(fail=True)` →
  503 `stt_unavailable`; `FakeStt(sentences=[(0.0, "  ")])` → 422 `nothing_heard` (an empty list falls back to the fake's defaults); a text file → 422 `not_audio`.
- Check: `cd backend && uv run pytest -q tests/integration/test_copilot_transcribe.py tests/unit/test_contract.py`

### T2 ✓ — Backend: copilot follow-up suggestions
- Files: `backend/src/reonsight/pipeline/contracts.py` (`CopilotProposal.suggestions`),
  `backend/src/reonsight/api/schemas/copilot.py` (`CopilotReply.suggestions`),
  `backend/src/reonsight/pipeline/stages/copilot.py` (`validate_reply` cleans them),
  `backend/src/reonsight/pipeline/prompts/copilot.md` (`version: 2`, one bullet: "suggestions (0–3): short
  follow-up questions the professional would likely ask next, each answerable from this site state, each
  ≤ 80 characters, none repeating the question just asked"), `docs/AGENT_WORKFLOWS.md` if it lists the copilot
  contract, then `make openapi`.
- Test: extend `backend/tests/unit/test_copilot_validate.py` (strip, drop long/empty, dedupe, cap 3) and
  `backend/tests/integration/test_copilot.py` (fake model returns suggestions → reply carries them).
- Check: `cd backend && uv run pytest -q tests/unit/test_copilot_validate.py tests/integration/test_copilot.py`

### T3 ✓ — Frontend: API surface
- Files: `frontend/src/api/types.ts` (`CopilotReply.suggestions: string[]`,
  `Api.transcribeQuestion(siteId, file): Promise<string>`), `frontend/src/api/http/schema.ts`,
  `frontend/src/api/http/mappers.ts`, `frontend/src/api/http.ts` (multipart POST like the evidence upload),
  `frontend/src/api/mock/mockApi.ts` (returns `"What blocks planning?"`; `askCopilot` returns two fixed
  follow-ups), `frontend/src/api/hooks.ts` (`useTranscribeQuestion`).
- Test: extend `frontend/src/api/http.test.ts` (transcribe posts multipart to `/copilot/transcribe`; suggestions
  mapped, missing field → `[]`) and `frontend/src/api/mock/mockApi.test.ts`.
- Check: `cd frontend && pnpm test src/api`

### T4 ✓ — Frontend: suggestion chips
- Files: `frontend/src/features/assistant/templates.ts` (`suggestionsFor(snapshot): string[]`, pure),
  `frontend/src/features/assistant/useAssistantThread.ts` (returns `suggestions`: the last message's copilot
  reply suggestions when non-empty, else `suggestionsFor(snapshot)`; `[]` while pending),
  `frontend/src/features/assistant/Suggestions.tsx` (new), `frontend/src/features/assistant/index.ts`,
  `frontend/src/features/site/SitePage.tsx`, `frontend/src/features/site/mobile/Pocket.tsx`,
  `docs/UI_UX.md` (one line under the assistant panel).
- Test: `templates.test.ts` (order and cap of the six rules), `useAssistantThread.test.tsx` (copilot follow-ups
  replace snapshot chips; an empty list falls back).
- Check: `cd frontend && pnpm test src/features/assistant`

### T5 ✓ — Frontend: voice ask
- Files: move `frontend/src/features/site/mobile/useVoiceRecorder.ts` → `frontend/src/features/assistant/`
  (fix the import in `VoiceNote.tsx`), `frontend/src/features/assistant/Composer.tsx` (`onVoice?` prop, mic,
  recording placeholder, alert line), `frontend/src/features/assistant/useAssistantThread.ts`
  (`sendVoice(file)`: transcribe → `send(text)`; on failure the `voiceNotHeard` message; `pending` covers it),
  `frontend/src/features/assistant/templates.ts` (`voiceNotHeard` copy), `SitePage.tsx`, `Pocket.tsx`.
- Test: `useAssistantThread.test.tsx` (`sendVoice` adds the heard text as the user message and the copilot
  reply; a rejected transcribe adds `voiceNotHeard` and asks nothing); new `Composer.test.tsx` (no mic without
  `onVoice`; with a stubbed `MediaRecorder`, tap–tap delivers a `File`). `Pocket.test.tsx` still passes.
- Check: `cd frontend && pnpm test src/features/assistant src/features/site`

### T6 ✓ — Live proof
- One real spoken question in the running app against Gradium and the live model (`make dev` + frontend dev
  server); paste the transcribe response and the copilot reply's `suggestions` into Deviations.
- Check: `make gate`

## Deviations

- T3: `mockApi.test.ts` was not extended; the mock's `transcribeQuestion` is a fixed string with nothing to test.
- T3–T5: the frontend tests were written before the code but not run red first (backend tests were).
- T5: in `Pocket`, the whole composer (not only its mic) holds off while a voice note records, through the existing
  `pending` prop; `VoiceNote`'s `children` became a function of `recording` for that.
- T6: the live proof ran against this branch's backend on port 8012 with a synthesized spoken question (macOS `say`,
  Opus in WebM, as Chrome records) sent by curl, not through the browser mic. Site "Birkenallee 3", revision 14
  before and after.
  - `POST /copilot/transcribe` → 200 in 2.7 s: `{"text":"why is the main fuse a problem?"}` (Gradium, live)
  - `POST /copilot` with that text → 200 in 30.3 s (live model): 7 citations, actions `focus_item`, `open_evidence`,
    2 × `propose_clarification`, and `suggestions`: "What is the status of the meter cabinet replacement?", "What are
    the reported meter numbers and meter location?", "Which electrical photos are still missing?"
- T6, second pass in the real app (Chromium with a fake microphone playing a spoken question, frontend → restarted
  backend, live Gradium and live model): chips on load, `Listening… 0:03`, transcribe 200 in 3.9 s with
  `{"text":"which rooms have we not photographed yet?"}` shown as the user's message, answer after 43.6 s, chips
  replaced by the copilot's three follow-ups, a tapped chip sent as the next question.
- Found by that walk and fixed: on a 360 px phone the extra mic pushed the voice-note mic off-screen and clipped the
  chips (an `<input>` keeps its intrinsic width in an auto grid track). The phone footer and `VoiceNote` now use
  `grid-cols-[minmax(0,1fr)]`, and the phone placeholder is `Message…` because the field is 84 px wide there.

## Open questions

- Challenger pass: five findings, all verified against the code and applied (route table, fake STT default,
  mic error states, chip rule wording, which composers get the mic). None rejected.
- Not checked: whether the phone bar stays comfortable with the extra composer mic at 360 px; T5 looks at it.
