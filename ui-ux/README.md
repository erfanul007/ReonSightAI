# ui-ux

Design artifacts for ReonSight AI. [`docs/UI_UX.md`](../docs/UI_UX.md) is the spec; this folder is the
picture. Where they disagree, UI_UX.md wins and the artifact is wrong. Once a direction is chosen, its tokens
move into UI_UX.md §2 and `frontend/src/index.css`.

| File | What | Status |
| --- | --- | --- |
| [design-system/reonsight.html](design-system/reonsight.html) | The design system: D tokens, type, buttons, states, assistant, A2UI controls, E2 flow, house markers, the M3 motion spec | current |
| [brand/reonsight-ai-mark.svg](brand/reonsight-ai-mark.svg) | The ReonSight AI mark: a sun rising under a house roof (energy at home) with a spark (the AI that reads the visit), ink tile, D tokens. Wordmark "ReonSight" in Bricolage 800 plus a sun "AI" tag; code in `LogoMark` / `Logo` (`frontend/src/components/ui`), favicon `frontend/public/favicon.svg` | current |
| [canvas/directions.html](canvas/directions.html) | Exploration board: four directions A–D for the assistant-led workspace, all showing the same moment of the Lindenweg 7 demo visit | decided 2026-11-28: **D · Daylight Energy** |
| [canvas/journey.html](canvas/journey.html) | Board 2: installer journey shape in D. Options J1 one living board, J2 chapters, J3 conversation first, each in four phases (start, agents working, needs you, finished report) | decided 2026-11-28: **J3 · Conversation first** |
| [canvas/agents.html](canvas/agents.html) | Board 3: explaining the agents inside J3's "agents working" phase. Options E1 the team, E2 evidence flow, E3 receipts, each with its live view and "why this answer?" drill-down | decided 2026-11-28: **E2 · Evidence flow** |
| [canvas/questions.html](canvas/questions.html) | Board 4: A2UI questions for both users: Clara's blocker decision on desktop, and the homeowner's photo request and kWh number on a phone. Options Q1 one big question, Q2 chat-native widgets, Q3 evidence first | decided 2026-11-28: **Q3 · Evidence first**; photo pins only with validated coordinates (UI_UX §7), otherwise the photo plus "Why I'm asking" |
| [canvas/report.html](canvas/report.html) | Board 5: the finished report (J3 phase 4), honestly not ready because of the asbestos blocker. Options R1 verdict board, R2 inspection document, R3 the house is the report, each with its drill-down into the meter-cabinet trail | decided 2026-11-29: **RF**, R3's house as the hero with R1's details (verdict, attention by who acts, checklist bars, provenance); export uses R2's document |
| [canvas/homeowner.html](canvas/homeowner.html) | Board 6: the homeowner end to end on a phone (SMS, welcome, Q3 photo task, sent, coming back later). Options H1 straight path, H2 request list, H3 their house | decided 2026-11-29: **H3 · Their house**; a task with no place on the house (the bill number) gets a marker by the front door |
| [canvas/motion.html](canvas/motion.html) | Board 7: five event-driven alive moments (chat splits, evidence flows, house reveals, question takes the stage, homeowner photo lands) at three intensities M1 calm, M2 lively, M3 showtime. Animated, loops | decided 2026-11-29: **M3 · Showtime**; still event-driven only, reduced motion shows the end state, no flashing, finite repeats (UI_UX §6, §8) |
| [canvas/start.html](canvas/start.html) | Board 8: home, sites and the first upload of a new visit (Birkenallee 3). Options S1 ask first, S2 house gallery, S3 today inbox | decided 2026-11-29: **S1 · Ask first** |
| [canvas/copilot.html](canvas/copilot.html) | Board 9: free questions to the assistant (D28): an answerable one ("What blocks planning?") and a partly unknown one ("What's the boiler model?"). Options C1 cited chat, C2 answer drives the canvas, C3 answer brief | decided 2026-11-29: **C3 · Answer brief** |
| [canvas/followup.html](canvas/followup.html) | Board 10: Clara reviews, edits and approves the homeowner SMS (D30): template text, last 3 digits kept, copy-link fallback, real tracking states. Options F1 in the chat, F2 phone preview, F3 outbox on the house | decided 2026-11-29: **F1 + F2 phone preview**: draft card in the chat, "Preview on a phone" opens the F2 phone on the canvas; after sending a receipt, blue markers and the timeline |
| [canvas/mobile.html](canvas/mobile.html) | Board 11: Clara's phone on site (still needed from incremental analysis, capture with framing guides, voice notes). Options P1 capture first, P2 assistant pocket, P3 house shot list | decided 2026-11-29: **P2 · Assistant pocket** |
| [canvas/errors.html](canvas/errors.html) | Board 12: honest failure states (partial run with unreadable photos and a retried segment, failed run keeping the last result, copilot with no evidence, expired homeowner link). Options X1 the assistant explains, X2 in place, X3 the house shows it | decided 2026-11-29: **X1 · The assistant explains**; the top pill mirrors failures when the chat is collapsed |
| [canvas/house-model.html](canvas/house-model.html) | Board 13: the house is generated per site from its entities and zones (rules: buildings, roofs, storeys, basement, markers, unplaced tray). Lindenweg 7, empty Birkenallee 3 and an illustrative stress test, as A 2D section and B 2.5D isometric | decided 2026-11-29: **B · 2.5D isometric**, generated per site |

Open a file in a browser. Boards load fonts from Google Fonts and the dataset photos from `data/`, so open them
from inside this repo. Otherwise they work offline.

## Adding

- One folder per artifact kind, created with its first file:
  - `canvas/`: the durable canvas of every screen, updated in place, with exploration boards beside it
  - `design-system/`: the browsable design system, made once a direction is chosen
  - `mockups/`: one board per spec with UI impact, `YYYY-MM-DD-<topic>.html`, frozen with its spec
- A board is one self-contained HTML file built from the chosen tokens, with real demo data and no lorem ipsum.
- A new token or pattern goes into UI_UX.md first, never only into a board.
- kebab-case names. A new version rewrites the file, so names carry no `-v2` or `-final`.
- Add a row to the table in the same commit.
