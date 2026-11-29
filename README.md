# ReonSight AI

**Visit once. Plan right.**

ReonSight AI is a site-visit copilot for renewable-energy installers (solar, heat pumps, storage), built for the
Reonic track at Big Berlin Hack 2026. A consultant comes back from a home visit with photos, a walkthrough clip and
the conversation transcript. ReonSight fills the installer's Reonic checklist from them, shows the source of every
answer, and flags the risks that are expensive to find late, such as a suspected asbestos roof or a meter cabinet
that needs replacing. The consultant reviews, corrects and approves; nothing is handed to planning without them.

Pitch deck: [ReonSight-AI-Pitch-Deck.pdf](ReonSight-AI-Pitch-Deck.pdf), or open
[docs/pitch/index.html](docs/pitch/index.html) in a browser for the animated slides.

## Features

- **Checklist from evidence.** Photos, video and transcript in; a filled Reonic checklist out, with the checklist's
  own item and option IDs.
- **Every answer cites its source.** The photo, the second of video or the exact transcript sentence.
- **Honest about gaps.** Each item is `filled`, `missing`, `conflict` or `needs_human`. Contradictions are shown,
  not guessed away.
- **Risk flags.** Critical findings block the handover until a professional has checked them.
- **Ask the homeowner.** A missing photo is requested by SMS, sent only after the consultant approves the message.
- **Incremental runs.** A correction or a new photo re-analyses only the part of the checklist it touches.
- **Copilot.** Ask questions about the visit by text or voice and get cited answers.

## Stack

| Layer | Technology |
| --- | --- |
| Backend | Python, FastAPI, LangGraph, Pydantic, PostgreSQL, ffmpeg |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| AI | Google Gemini |
| Partners | Gradium (voice), Vonage (SMS), Tavily (equipment lookup), Aikido (security review) |

## Run it

You need Docker, [uv](https://docs.astral.sh/uv/), pnpm, ffmpeg and a Gemini API key.

```bash
cp .env.example .env            # set GEMINI_API_KEY, AI_DEFAULT_MODEL, AUTH_SECRET
docker compose up -d postgres
make migrate seed               # schema and a demo site with the Reonic checklist
(cd frontend && pnpm install --frozen-lockfile && pnpm build)
make dev                        # app and API on http://localhost:8000, OpenAPI at /docs
```

Open http://localhost:8000, pick the demo site, upload the photos, clip and transcript of a test visit from
`evaluation/fixtures/V2/inputs/` and start the analysis. Gradium, Vonage and Tavily are optional: each feature stays
off while its key in `.env` is empty.

## Test

```bash
make gate
```

Runs the backend lint and tests against the Compose PostgreSQL with a scripted fake model, then the frontend lint,
tests and build. It never calls a paid API.

## Repository

| Path | Contents |
| --- | --- |
| `backend/` | API, pipeline, agents and integrations |
| `frontend/` | The web app and the pitch slides |
| `evaluation/` | Test visits, runner and scorer |
| `data/` | The challenge dataset provided by Reonic (fictional) |
| `docs/` | Product, architecture and design documents |

## Documentation

[PRD](docs/PRD.md) · [Architecture](docs/ARCHITECTURE.md) · [Agent workflows](docs/AGENT_WORKFLOWS.md) ·
[Testing](docs/TESTING.md) · [Evaluation](docs/evaluation.md) · [UI/UX](docs/UI_UX.md) ·
[Decisions](docs/decisions.md)

## Team

Denis Geist · Tehran Hamidzada · Md Erfanul Islam Bhuiyan
