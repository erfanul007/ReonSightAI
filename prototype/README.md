# ReonSight: site visit copilot

ReonSight takes the photos and the recorded conversation from a solar and heat pump site visit. It fills in the installer checklist and backs every answer with evidence: a photo or a quote with a timestamp. It also predicts what would go wrong on installation day if nobody acts now.

Built for the Reonic track at the Big Berlin Hack 2026.

## What makes it different

- **No evidence, no answer.** Every filled field links to the photo or the quote it came from. If the copilot cannot cite a source, the field stays empty and gets flagged.
- **Photo promise ledger.** Every time the consultant says "I'll take a picture of that", we expect a photo. A promise with no photo is the gap that usually causes a second visit, so we flag it with the exact minute it was said.
- **Install-day forecast.** Senior-consultant rules turn the gaps into storms (costs money or a second visit) and clouds (check before the offer). The verdict is a single answer: *Ready to plan*, or *Blocked by N*.
- **The homeowner fills the gap in 30 seconds.** One tap sends an SMS. The homeowner confirms a one-time code (Vonage Verify) and sees a camera with a ghost outline of the exact shot we need. The checklist recomputes when the photo arrives.
- **Driveway briefing.** One tap reads the forecast aloud before the consultant drives off: what blocks the offer, and which photo to take while they are still on site. It uses Gradium text to speech, or the browser's voice without a key.
- **Voice notes.** In any free-text answer, tap the mic and speak. Gradium transcribes it into the field.
- **Mostly code, little AI.** 11 deterministic stages and 2 AI stages, each logged in the pipeline strip. You can see what the model did and what the code checked.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
```

With no keys it runs in **Replay mode**: the two AI stages use recorded results from `data/fixtures`, and everything else runs live. To use the live model, create `.env.local`. Never commit it.

```bash
GEMINI_API_KEY=...            # turns on live vision and claim extraction
GEMINI_MODEL=gemini-2.5-flash # optional
VONAGE_API_KEY=...            # optional: real SMS codes for the homeowner flow
VONAGE_API_SECRET=...
HOMEOWNER_PHONE=4915...       # number that receives the code
VONAGE_BRAND=Solar Becker
GRADIUM_API_KEY=...           # optional: Gradium voice for the briefing and voice notes
GRADIUM_VOICE_ID=...          # optional, defaults to a Gradium library voice
```

Live results are cached in `data/cache`, so a second run is instant and free.

## The 2-minute demo path

1. **Run pipeline.** The stages reveal one by one. The forecast shows 2 storms and 6 clouds, *Blocked by 3*.
2. **Photo promises tab.** At 13:40 the consultant promised a photo of the main fuse. It was never taken.
3. **Ask the homeowner for a photo.** Walk through the SMS, the code and the camera ghost frame, then send the "3 x 35 A" fuse photo. The cloud clears.
4. **Possible asbestos roof → Noted in offer.** Nobody mentioned it during the visit. The vision stage did.
5. **Conflict: meter 1.8.0.** The photo shows 48312.7 kWh, but the consultant read out 37906. Choose *The photo is right*.
6. **Fill the missing meter cabinet number.** The verdict turns to **Ready to plan**.

## Scorecard

`npm run eval` runs 22 stress tests in about 3 seconds and writes `data/eval.json`, which the Scorecard tab shows. The tests remove and add evidence and check that the copilot changes its answer, and only then. For example: with no asbestos photo there is no asbestos flag; with the homeowner's fuse photo the fuse cloud clears. It also checks invariants: every filled answer cites evidence, every quote is verbatim, and signatures are never filled. Finally it scores the deterministic stages against hand labels: the quality gate over all 48 photos, and speaker roles in all 3 transcripts.

## Pipeline

| # | Stage | Kind |
|---|-------|------|
| 1 | Ingest photos, transcript and checklist | code |
| 2 | Photo quality gate: sharpness (Laplacian), brightness, glare, duplicates (dHash) | code |
| 3 | Who is speaking: consultant vs household | code |
| 4 | Small-talk filter | code |
| 5 | Spoken numbers: meter numbers and readings spelled out word by word | code |
| 6 | Photo promises: "I'll take a picture" matched to capture times | code |
| 7 | Vision: label each photo, read meters and fuses | AI |
| 8 | Slotting: place photos into checklist image slots | code |
| 9 | Claims: answers from the conversation, each with a quote | AI |
| 10 | Promise ledger | code |
| 11 | Reconcile by authority: planner > photo ≈ consultant > homeowner | code |
| 12 | Evidence validator: no evidence, no answer | code |
| 13 | Senior-consultant rules (meter cabinet, asbestos, main fuse, heritage, access, ...) | code |
| 14 | Forecast and verdict | code |

Planner edits are overrides. They are replayed through the same pipeline, so one correction updates every dependent answer and flag.

## Partner technologies

| Partner | Used for |
|---------|----------|
| Google Gemini | Photo vision (labels, meter and fuse readings) and claim extraction with quotes, via JSON schemas |
| Vonage Verify | One-time code before the homeowner can upload photos of their home |
| Gradium | Spoken driveway briefing (TTS) and voice notes into checklist fields (STT) |
| Aikido | Security scan of this repository |

## Layout

```
app/                 Next.js UI and API routes (run, upload, library, verify, photo)
src/lib/pipeline     run.ts (stages, reconcile), rules.ts (forecast rules)
src/lib/photos       quality gate
src/lib/transcript   roles, relevance, spoken numbers, photo promises
src/lib/llm          Gemini calls with JSON schemas, alias ids, cache
data/                Reonic checklist, transcripts, demo visit, AI fixtures
scripts/             fixture builder
```

## Known limits

- The demo visit's photo capture times are synthetic. The dataset has no EXIF times.
- Replay mode covers transcript 1 and its 16 photos. Other visits need a Gemini key.
- Spoken-number parsing handles English digit words and letters only.
