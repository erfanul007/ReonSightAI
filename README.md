# ReonSight AI

ReonSight AI is a site-visit copilot for renewable-energy installers, built for the Reonic challenge. It works
from what a consultant brings back from a home visit: unsorted photos, a short walkthrough video and the meeting
transcript. From these it fills the installer's checklist, using the checklist's own item and option IDs. Every
answer cites the photo, video second or transcript line it rests on. The copilot also flags what is missing,
contradictory or risky, such as a suspected asbestos roof or a meter cabinet that likely needs replacing. A
professional stays in charge: they accept, correct or reject answers, invite the homeowner to send a missing
photo, and approve a handover that cannot hide unresolved critical issues.

Product and design: [PRD](docs/PRD.md) · [Architecture](docs/ARCHITECTURE.md) ·
[Agent workflows](docs/AGENT_WORKFLOWS.md) · [Testing](docs/TESTING.md) · [UI/UX](docs/UI_UX.md) ·
[Decisions](docs/decisions.md)

## Run it

You need Docker, [uv](https://docs.astral.sh/uv/), ffmpeg and a Gemini API key. Python 3.14 is installed by uv.

```bash
cp .env.example .env            # set GEMINI_API_KEY, AI_DEFAULT_MODEL, AUTH_SECRET
docker compose up -d postgres   # the only container
make migrate seed               # schema + one demo installer + a demo site with the Reonic checklist
(cd frontend && pnpm install --frozen-lockfile && pnpm build)
make dev                        # app and API on http://localhost:8000 (OpenAPI at /docs)
```

To check that everything works, run `make gate`. It runs Ruff, then pytest against the Compose PostgreSQL with a
scripted fake model, then the frontend checks once `frontend/` exists. It never calls a paid API. Live tests
are opt-in: `RUN_LIVE_TESTS=1 uv run --project backend pytest -m live`.

**Frontend.** The frontend is a separate React app. Its API contract is
[`backend/openapi.json`](backend/openapi.json); a gate test fails if the code drifts from it. In development
Vite proxies `/api`. For the demo, FastAPI serves the built app (`frontend/dist`) from the same port.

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
  `needs_human`, with a reason and a next step.
- **Human decisions.** A professional's correction is never overwritten. When new contradicting evidence
  arrives, the item is reopened for review. A homeowner's input stays a report until a professional accepts it.
- **Incremental runs.** A correction or new evidence re-analyses only the checklist segments it touches. Every
  other answer stays byte-identical, and nothing is called for it (D22).
- **Readiness.** Findings for suspected asbestos, meter cabinet replacement and an unknown main fuse block a
  handover. Approval clears nothing and certifies nothing.

## P1 features

| Feature | API | Needs |
| --- | --- | --- |
| Copilot: cited answers plus UI actions (focus item, open evidence, highlight component, propose a correction or a homeowner request) | `POST /sites/{id}/copilot` | Gemini |
| Clarification controls (choice, measurement, photo, unknown) as A2UI v0.9 messages | `POST /sites/{id}/clarifications`, `GET …/{cid}/a2ui` | — |
| Photo-quality findings (blur, glare, fingers) with "Request a retake" | `GET /sites/{id}/findings` (`kind: quality`) | — |
| Voice notes, transcribed into a normal transcript | `POST /sites/{id}/evidence` (audio file) | `GRADIUM_API_KEY` |
| Equipment references from read model numbers, marked `external` | `POST /sites/{id}/entities/{eid}/references` | `TAVILY_API_KEY` |
| Homeowner follow-up SMS, sent only after approval | `POST /sites/{id}/followups`, `…/{fid}:send` | `VONAGE_API_KEY`, `VONAGE_API_SECRET` |
| Persona switch for the navbar | `POST /demo/persona` | — |

Without a key, each feature degrades as listed in [ARCHITECTURE §11](docs/ARCHITECTURE.md#11-external-integrations).
A checklist segment that times out is retried by the next run (D32). Live checks:
`RUN_LIVE_TESTS=1 uv run --project backend pytest -m live`.

## Evaluation

The three test visits in `evaluation/fixtures/` are built from the provided dataset. V1 is a clear house. V2 is
high risk: suspected asbestos roof and an old meter cabinet. V3 has conflicts and gaps. Their ground truth was
written and approved before any scored run.

```bash
uv run --project backend python evaluation/runner.py --visit V1 --variant C   # full pipeline, live model
uv run --project backend python evaluation/runner.py --visit V1 --variant A   # one-pass baseline
uv run --project backend python evaluation/scorer.py evaluation/reports/<report>.json
```

Results, with their denominators and failures, are in [docs/evaluation.md](docs/evaluation.md).

## Limitations, stated plainly

- **Test data.** The three test visits are fictional prototype evidence, not production accuracy. The photos are
  the challenge's AI-generated images.
- **Test clips.** The walkthrough clips are not real footage. Neither available API key offers video
  generation, so each clip is built with ffmpeg from dataset photos, with slow pans and zooms and narration
  from macOS `say` (D25). Real handheld motion, blur and ambient sound are untested.
- **Domain rules.** The domain triggers (asbestos, meter cabinet, main fuse) are conservative heuristics that
  still need validation by a Reonic expert. The copilot never certifies safety, compliance or hazardous
  material.
- **Latency.** gemini-4-neon needs about 20 s per photo and about 60 s per 50 transcript segments. A full visit
  takes minutes; progress streams live.
- **Access model.** There is no login (D27). Every request without a homeowner cookie acts as Clara Consultant,
  and `POST /api/v1/demo/persona` switches one browser between installer and a site's homeowner (D31). Homeowner
  sessions stay site-scoped. This is a local demo setup: **never expose it publicly.**
