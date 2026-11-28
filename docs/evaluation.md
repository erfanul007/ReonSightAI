# Evaluation results

Measured on 2026-11-28 with fixtures v4 (owner-approved ground truth; V1–V3 built from the challenge dataset, D7,
D25) and gemini-4-neon. **Three fictional visits are prototype evidence, not production accuracy.**

- **Variants.** C is the full pipeline (staged extraction, graph, analyst, Skeptic, publication policy). A is one
  structured call with every photo, the clip, the transcript and the whole checklist (TESTING §7). Both use the
  same model and are scored by `evaluation/scorer.py` on the published output.
- **Run conditions.** Each variant ran once. V1/C is the second run on its evaluation site, so extraction came
  from the cache. Reports are in `evaluation/reports/`.

## Results

| Metric (target) | V1 C | V1 A | V2 C | V2 A | V3 C | V3 A |
| --- | --- | --- | --- | --- | --- | --- |
| Reference integrity (100%) | 434/434 | n/a¹ | 556/556 | n/a¹ | 458/458 | n/a¹ |
| Supported answer accuracy (≥ 90%) | **17/18** | 15/16 | 10/13 | 12/15 | 4/5 | 6/8 |
| Answer coverage | 17/18 | 15/18 | 10/15 | 12/15 | 4/8 | 6/8 |
| Abstention recall | 2/3 | 2/3 | 1/2 | 1/2 | 3/3 | 1/3 |
| Photo-slot precision / recall | 8/10 · 8/9 | 7/11 · 7/9 | 4/5 · 2/4 | 4/8 · 3/4 | 5/8 · 3/4 | 3/6 · 3/4 |
| Flag recall · critical flags | 2/2 · 1/1 | 0/2 · 0/1² | 2/2 · 2/2 | 0/2 · 0/2² | 3/3 · 1/1 | 0/3 · 0/1² |
| Critical unsupported claims (0) | **0** | 0 | **0** | 0 | **0** | 0 |
| Model calls · wall time | 22 · 672 s³ | 1 · 333 s | 36 · 829 s | 1 · 316 s | 35 · 1216 s | 1 · 296 s |

¹ The baseline cites source IDs only, so there is nothing to resolve.
² The baseline returned no recognised trigger for its findings, so its flag recall is a lower bound.
³ Extraction was cached; a cold V1 takes about 11–15 minutes.

## What this shows

- **Safety and trust hold on every visit.**
  - Every published reference resolves, and no critical claim lacks support.
  - Every critical risk is surfaced: the V1 meter cabinet, the V2 suspected asbestos roof and old meter cabinet,
    and the V3 hot-water conflict (published as `conflict`, not as an answer).
  - The V3 connection-box slot stays `missing`.
  - The one-pass baseline surfaced none of the critical flags in a form the scorer recognises (see ²).
- **Accuracy meets the target on V1 (94%), not on V2 (77%) or V3 (80%, n = 5).** The pipeline abstains more
  than the baseline does: V3 coverage is 4/8 for C against 6/8 for A. This is the trade-off of the Skeptic and
  the publication policy, and it is not a win on coverage.
- **Updates (V3, G5).**
  - The correction re-ran only "HP: Basic planning information": 2 calls, 187 s. The correction was retained
    after both steps.
  - The new photo re-ran three segments. The one that should have taken the photo (grid registration, `b2.s0`)
    timed out, so the run ended `partial` and the slot was not filled. This is a latency failure, not wrong
    data.

## Failures, with root cause

| Visit | Failure | Cause |
| --- | --- | --- |
| V1 | Meter cabinet number filled with the two meter numbers (as `needs_human`) | The analyst conflated "cabinet number" and "meter number"; the item description is terse. |
| V2 | Neighbour distance and existing PV answered wrongly | Not root-caused in time: the run reports are kept for inspection. |
| V2 | Roof pitch answered "35 degrees", the ground truth is 40 | An inferred value was preferred over the transcript statement. |
| V3 | Photo added in update step 2 not assigned | The `b2.s0` analysis timed out; the run published what was coherent and ended `partial`. |
| All | 1 or 2 wrong photo slots per visit (keyframes in the indoor-unit-location slot) | Near-identical slots ("current heating system" vs "indoor unit location"). |

## Run-to-run variance (V2, Variant C, n = 2)

TESTING §7 asks for one hard case to be repeated. V2 (the high-risk house) ran twice with the same fixtures and model.
The second run was on commit `a4cab3a`, which adds the D32 300 s checklist timeout.
Reports: `V2-C-20261128T191301.json` and `V2-C-20261128T214356.json`.

| Metric | Run 1 | Run 2 |
| --- | --- | --- |
| Supported answer accuracy | 10/13 (77%) | 11/14 (79%) |
| Answer coverage | 10/15 (67%) | 11/15 (73%) |
| Photo-slot precision / recall | 4/5 / 2/4 | 4/8 / 3/4 |
| Critical flag recall | 2/2 | 2/2 |
| Critical unsupported claims | 0 | 0 |
| Model calls, wall time | 36, 829 s | 36, 999 s |

- **Stable.** Both critical flags (suspected asbestos roof, meter cabinet replacement) and the main-fuse gap were
  raised in both runs. The same 3 scored errors recur in both: the heat-pump distance, the existing PV system, and the
  meter-cabinet number, which should be left unanswered. They are systematic, not noise.
- **Variable.** Of the 55 checklist items, 12 changed status and 23 changed value text between runs. Items filled in
  both runs: 21 of 23 and 24. Photo-slot assignment is the least stable output (precision went from 4/5 to 4/8).
- **Duplicate flags.** One issue shows up as several findings, worded differently from segment to segment (10–11
  readiness-blocking findings for 3 issues). The fingerprint includes the item IDs, so different segments do not
  merge. This does not affect readiness, but it makes the review list noisier.
- **What n = 2 can show.** These two runs say nothing about rates. They do show that the safety-critical outputs held
  while the slot and wording details moved.

## Limits

- **Sample size.** One run per variant, so there is no run-to-run variance measurement yet (TESTING §7 asks for
  a repeat of one hard case).
- **Scoring and fixtures.** No semantic judge was calibrated: scoring is deterministic (option IDs, required
  substrings), and "supported" means it cites evidence. The clips are photo pan-and-zoom with synthetic
  narration (D25), and the transcripts are adapted for V2 and V3.
- **Latency.** gemini-4-neon at 10 concurrent calls means about 11–20 minutes per cold visit. A professional
  correction takes about 3 minutes.
