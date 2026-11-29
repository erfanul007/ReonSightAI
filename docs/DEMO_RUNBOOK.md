# Demo runbook (Sunday morning)

One branch holds everything: `claude/project-thread-6hauz1` (PR 3). It contains main, the redesign
(`feat/ui-redesign` and PR 4) and the promise ledger. `main` is untouched, so going back means checking out `main`.

There are three ways to run the demo. Use the first one that works, and keep the second open in another tab as a fallback.

| Mode | Needs | What the audience sees |
|---|---|---|
| A. Recorded live run (recommended on stage) | Postgres, one Gemini run done beforehand | The real backend. The analysis finishes in seconds because the recorded model answers are replayed. |
| B. Demo replay in the browser | Nothing except Node | The scripted Lindenweg 7 visit. All three catches show every time. |
| C. Fully live | Gemini key and network | The real thing. A cold run takes 14 to 17 minutes, so never do this on stage. |

## 0. Setup (once, about 5 minutes)

```bash
git fetch origin && git checkout claude/project-thread-6hauz1 && git pull
cp .env.example .env          # fill DATABASE_URL, AUTH_SECRET (openssl rand -hex 32), AI_DEFAULT_MODEL, GEMINI_API_KEY
make migrate seed
cd frontend && pnpm install && cd ..
make gate                     # expect: ruff clean, 300 backend passed, 103 frontend passed, build OK
```

## B. Demo replay (no backend, no key)

```bash
cd frontend && pnpm dev       # http://localhost:5173 → "Watch Lindenweg 7 come together"
```

Check the three catches:

1. **Asbestos roof.** "Question 1 of 3: Could this be asbestos-containing fibre cement?" with photo 24.
2. **Old meter cabinet.** Up next, item 2: "Meter cabinet: old cabinet fittings challenge the reuse plan" with photo 25.
3. **The promised photo that never came home.** In the header, **Said on site 4**. Click it to open the ledger, which leads with "4 promised photos are not in the visit."
   - The coral pin at 20:25 (heat pump spot) already shows "Asked the homeowner", because the assistant asked for it.
   - Click the 12:13 pin, **Feed-in reading 2.8.0**, then **Ask the homeowner**. Open `/invite/demo-invite` on a phone-sized window: the new task is there.
   - On the right, under Read aloud: `1 ESY 1161 8429 07`, "Matches the checklist".

To reset the replay, open the home page and choose "Watch Lindenweg 7 come together" again. If it gets stuck, clear the site data in DevTools under Application.

## A. Record one live run, then replay it

**Record (with the key, before 12:00):**

```bash
MODEL_RECORD_PATH=demo/recordings/v2.json make dev     # serves app + API on http://localhost:8000
# (build the UI for it once: cd frontend && VITE_API_MODE=http pnpm build)
```

1. Create a **new** site. Recording only sees calls that reach Gemini, and a site that has already been analysed answers from its cache.
2. Drop all V2 inputs **in one go**: `evaluation/fixtures/V2/inputs/photos/*`, `videos/video-01.mp4` and `transcript.json`. The order matters, because replay matches answers by photo-01, photo-02 and so on.
3. Click **Start the analysis** and wait for "completed".
4. Ask the copilot every question you plan to ask on stage. Only questions asked during recording can be answered in replay.
5. Check the three catches in the live result:
   - an asbestos finding on the lower roof
   - the meter cabinet conflict
   - on **Said on site**, the house connection box (said at segment 139) shown as "Not in the visit"

   If Gemini slotted a photo wrongly, the ledger shows that photo as the evidence. Correct the slot in the checklist, and the ledger follows.
6. Commit `demo/recordings/v2.json`. It holds only model answers, no keys.

**Replay (on stage, no key or network needed):**

```bash
MODEL_REPLAY_PATH=demo/recordings/v2.json make dev
```

Create a new site, drop the same files in the same order, and start the analysis. It completes in seconds with the recorded result. If a call is missing from the recording, the run ends `partial` and never invents an answer.

## What we have verified, and what we have not

- Verified in the cloud: the gate passes, the e2e tests pass (demo journey 6 of 6, ledger 3 of 3), and record then replay reproduces the same checklist and findings with no model call (`tests/integration/pipeline/test_recorded.py`). The real backend with the V2 transcript uploaded lists 17 promised photos and 2 meter numbers read aloud.
- Not verified: an actual Gemini run. There is no key in the cloud. Recording mode A is the first live run, so check step 5 carefully.

## Pitch line for the ledger

"Every team fills the checklist with AI. We hold the visit to the consultant's own word, before anyone drives out again."
