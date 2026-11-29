# ReonSight AI

**The senior consultant in every junior's pocket.**

ReonSight is a site-visit copilot for renewable-energy installers, built for the Reonic "Site Visit Copilot" track at
Big Berlin Hack 2026. A consultant comes back from a home visit with unsorted photos, a short walkthrough clip and the
meeting transcript. ReonSight fills the installer's Reonic checklist from them, using the checklist's own item and
option IDs. Every answer cites the photo, video second or transcript line it rests on. It flags what a senior would
catch and a junior would miss: a suspected asbestos roof, a meter cabinet that likely needs replacing, a main fuse
nobody checked. A professional stays in charge: they accept, correct or reject answers, ask the homeowner for a
missing photo, and approve a handover that cannot hide unresolved critical issues.

**The promise ledger.** On site the consultant says every shot out loud: "I'll take a picture of that too." ReonSight
turns each spoken promise into an expected photo, checks it against the checklist's photo slots, and flags a missing
one in the consultant's own words, to the second. One click asks the homeowner with safe wording. Meter numbers read
aloud are compared with the checklist. It is plain code, no model call, and it found 39 of 39 hand-labelled promises
on the three test visits (D51). In the app it is the "Said on site" chip.

Product and design: [PRD](docs/PRD.md) · [Architecture](docs/ARCHITECTURE.md) ·
[Agent workflows](docs/AGENT_WORKFLOWS.md) · [Testing](docs/TESTING.md) · [UI/UX](docs/UI_UX.md) ·
[Decisions](docs/decisions.md) · [Evaluation](docs/evaluation.md)

## What it catches, and how we know

We built three fictional site visits from the challenge dataset and wrote their correct answers before any scored run.
Then we compared the full pipeline (C) with one big prompt over the same evidence (A), same model, same scorer.

| Measured on V1 to V3 (28 Nov 2026) | Full pipeline | One-pass baseline |
| --- | --- | --- |
| Critical risks surfaced (asbestos roof, meter cabinet, hot-water conflict) | **4 of 4** | 0 of 4 ¹ |
| Critical claims without evidence | **0** | 0 |
| Published references that resolve to real evidence | **1,448 of 1,448** | not checkable ² |
| Supported answer accuracy, V1 / V2 / V3 | 17/18 · 10/13 · 4/5 | 15/16 · 12/15 · 6/8 |

¹ The baseline returned no recognised trigger for its findings, so this is a lower bound.
² The baseline cites source IDs only.

The pipeline is more cautious than the baseline: it leaves more items open instead of guessing (V3 coverage 4/8
against 6/8). That is the trade-off of the Skeptic and the publication policy. Full results, failures and their root
causes are in [docs/evaluation.md](docs/evaluation.md).

## How it works

```text
upload ─▶ extract (one Gemini call per photo, per 50 transcript segments, per clip; ffmpeg keyframes)
       ─▶ resolve entities per house area (evidence-backed site graph)
       ─▶ plan scope ─▶ analyse per checklist segment ─▶ code validation ─▶ Skeptic review
       ─▶ publish in one revision-checked transaction ─▶ live events over SSE
```

- **Proposals and publishing.** The model only proposes. Code checks option IDs, cardinality, attachment types,
  citations and exact quotes. A separate Skeptic call judges each proposal against the original evidence. Only
  supported proposals are published as `filled`; everything else is published as `missing`, `conflict` or
  `needs_human`, with a reason and a next step. These are Reonic's four statuses.
- **Human decisions.** A professional's correction is never overwritten. When new contradicting evidence
  arrives, the item is reopened for review. A homeowner's input stays a report until a professional accepts it.
- **Incremental runs.** A correction or new evidence re-analyses only the checklist segments it touches. Every
  other answer stays byte-identical, and nothing is called for it (D22). On V3 a correction took 2 model calls.
- **Readiness.** Findings for suspected asbestos, meter cabinet replacement and an unknown main fuse block a
  handover. Approval clears nothing and certifies nothing.
- **Any checklist.** The pipeline reads the checklist tree (blocks, segments, items, options) from any template
  that matches [`checklist.types.ts`](data/data_reonic_big_hack/checklist.types.ts). It has been tested on the
  example checklist only.

## Partner technologies

| Partner | What it does in ReonSight | Code | Key |
| --- | --- | --- | --- |
| Google DeepMind Gemini | Every pipeline stage: photo, clip and transcript extraction, analysis, Skeptic, copilot | `backend/src/reonsight/pipeline` | `GEMINI_API_KEY` (required) |
| Gradium | Voice notes recorded on site, transcribed into a normal Reonic transcript | `integrations/gradium.py` | `GRADIUM_API_KEY` |
| Vonage | SMS to the homeowner asking for a missing photo, sent only after the professional approves it | `integrations/vonage.py` | `VONAGE_API_KEY`, `VONAGE_API_SECRET` |
| Tavily | Equipment references from model numbers read in photos, always marked `external`, never proof of site condition | `integrations/tavily.py` | `TAVILY_API_KEY` |
| Aikido | Security scan of this repository before submission | — | — |

Each optional integration is one thin adapter, off while its key is empty, and replaced by a fake in the gate (D30).
Without a key, each feature degrades as listed in [ARCHITECTURE §11](docs/ARCHITECTURE.md#11-external-integrations).

## Run it

You need Docker, [uv](https://docs.astral.sh/uv/), pnpm, ffmpeg and a Gemini API key. Python 3.14 is installed by uv.

```bash
cp .env.example .env            # set GEMINI_API_KEY, AI_DEFAULT_MODEL, AUTH_SECRET
docker compose up -d postgres   # the only container
make migrate seed               # schema + one demo installer + a demo site with the Reonic checklist
(cd frontend && pnpm install --frozen-lockfile && pnpm build)
make dev                        # app and API on http://localhost:8000 (OpenAPI at /docs)
```

Open http://localhost:8000, pick the demo site, drop in the photos, clip and transcript of a test visit from
`evaluation/fixtures/V2/inputs/` and start the analysis. A cold visit takes 11 to 20 minutes with gemini-4-neon;
progress streams live.

**Check that everything works:** `make gate`. It runs Ruff, then pytest against the Compose PostgreSQL with a scripted
fake model, then the frontend lint, tests and build. It never calls a paid API. Live tests are opt-in:
`RUN_LIVE_TESTS=1 uv run --project backend pytest -m live`.

**The pitch.** Open [`docs/pitch/index.html`](docs/pitch/index.html) in a browser: the slides run with nothing
started. Arrow keys or a click move on, `F` is full screen. The same slides are in the running app at `/pitch`
("The pitch" in the top bar). Their source is `frontend/src/features/pitch/`; `make pitch` rebuilds the static copy
and the PDF of the deck, [`ReonSight-AI-Pitch-Deck.pdf`](ReonSight-AI-Pitch-Deck.pdf), which the download button in the slide controls also serves.

**Frontend.** The frontend is a separate React app (see [frontend/README.md](frontend/README.md)). Its API contract is
[`backend/openapi.json`](backend/openapi.json); a gate test fails if the code drifts from it. In development Vite
proxies `/api`. For the demo, FastAPI serves the built app (`frontend/dist`) from the same port.

## Features beyond the minimum

| Feature | API | Needs |
| --- | --- | --- |
| Copilot: cited answers plus UI actions (focus item, open evidence, highlight component, propose a correction or a homeowner request) | `POST /sites/{id}/copilot` | Gemini |
| Clarification controls (choice, measurement, photo, unknown) as A2UI v0.9 messages | `POST /sites/{id}/clarifications`, `GET …/{cid}/a2ui` | — |
| Photo-quality findings (blur, glare, fingers) with "Request a retake" | `GET /sites/{id}/findings` (`kind: quality`) | — |
| Voice notes, transcribed into a normal transcript | `POST /sites/{id}/evidence` (audio file) | `GRADIUM_API_KEY` |
| Equipment references from read model numbers, marked `external` | `POST /sites/{id}/entities/{eid}/references` | `TAVILY_API_KEY` |
| Homeowner follow-up SMS, sent only after approval | `POST /sites/{id}/followups`, `…/{fid}:send` | `VONAGE_API_KEY`, `VONAGE_API_SECRET` |
| Promise ledger: spoken photo promises and meter readings checked against the visit; ask the homeowner for a missing photo | `GET /sites/{id}/promises`, `POST …/promises/{pid}:request` | — |
| Recorded-run replay: record one live run, replay it with no key or network (D52, [runbook](docs/DEMO_RUNBOOK.md)) | `MODEL_RECORD_PATH`, `MODEL_REPLAY_PATH` | Gemini to record |
| Persona switch for the navbar | `POST /demo/persona` | — |

A checklist segment that times out is retried by the next run (D32).

## Evaluation

The three test visits in `evaluation/fixtures/` are built from the provided dataset. V1 is a clear house. V2 is
high risk: a suspected asbestos roof and an old meter cabinet. V3 has conflicts and gaps. Their ground truth was
written and approved before any scored run.

```bash
uv run --project backend python evaluation/runner.py --visit V1 --variant C   # full pipeline, live model
uv run --project backend python evaluation/runner.py --visit V1 --variant A   # one-pass baseline
uv run --project backend python evaluation/scorer.py evaluation/reports/<report>.json
```

## Limitations, stated plainly

- **Test data.** The three test visits are fictional prototype evidence, not production accuracy. The photos are
  the challenge's AI-generated images. Three visits say nothing about rates.
- **Accuracy.** Supported answer accuracy meets the 90 % target on V1 (17/18) but not on V2 (77 %) or V3 (4/5).
  Three V2 errors recur across runs (heat-pump distance, existing PV, meter-cabinet number), and near-identical
  photo slots are the least stable output.
- **Test clips.** The walkthrough clips are not real footage. Neither available API key offers video
  generation, so each clip is built with ffmpeg from dataset photos, with slow pans and zooms and narration
  from macOS `say` (D25). Real handheld motion, blur and ambient sound are untested.
- **Domain rules.** The domain triggers (asbestos, meter cabinet, main fuse) are conservative heuristics that
  still need validation by a Reonic expert. The copilot never certifies safety, compliance or hazardous
  material: asbestos is always "suspected", never "confirmed".
- **Duplicate findings.** One issue can show up as several findings worded differently per checklist segment
  (D33). Readiness is unaffected, but the review list is noisier than it should be.
- **Latency.** gemini-4-neon needs about 20 s per photo and about 60 s per 50 transcript segments. A cold visit
  takes 11 to 20 minutes; a professional correction about 3 minutes.
- **Access model.** There is no login (D27). Every request without a homeowner cookie acts as Clara Consultant,
  and `POST /api/v1/demo/persona` switches one browser between installer and a site's homeowner (D31). Homeowner
  sessions stay site-scoped. This is a local demo setup: **never expose it publicly.**

## Data

`data/data_reonic_big_hack/` holds the challenge dataset provided by Reonic: the example checklist, its types,
three fictional transcripts and about 40 AI-generated photos. It is fictional and used here only for this
hackathon, as the challenge rules require. The test visits in `evaluation/fixtures/` are derived from it.
