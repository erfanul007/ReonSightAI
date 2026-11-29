# ReonSight AI — UI/UX

| | |
| --- | --- |
| Version | 2.0 · 29 November 2026 |
| Direction | Daylight Energy, assistant-led ([D34](decisions.md)) |
| Pictures | [`ui-ux/`](../ui-ux/README.md): decided boards and the [design system](../ui-ux/design-system/reonsight.html) |
| Companions | [PRD](PRD.md) · [ARCHITECTURE](ARCHITECTURE.md) · [AGENT_WORKFLOWS](AGENT_WORKFLOWS.md) · [TESTING](TESTING.md) · [decisions](decisions.md) |

This document owns the **experience**: visual system, voice, screen map, signature interactions, motion and the demo
storyboard. The boards in `ui-ux/` are the picture; where they disagree with this document, this document wins.
Frontend stack is in [ARCHITECTURE §10](ARCHITECTURE.md#10-frontend); trust rules in
[AGENT_WORKFLOWS §6](AGENT_WORKFLOWS.md#6-trust-and-publication-policy); UI tests in [TESTING §8](TESTING.md#8-end-to-end-and-security).
When an interaction conflicts with those, the business and safety rules win.

## 1. Vision and principles

Unsorted evidence becomes a living property: an assistant takes the visit from the installer, explains what its agents
did, asks only what needs a person, and ends with an honest report.

**Promise:** hand over the visit, see why every answer exists, decide only what needs you.

1. The assistant leads; the property is what it shows. Never a chat without evidence, never a dashboard without a guide.
2. Show the real transformation (evidence → facts → house → answers → second opinion), never a spinner or invented progress.
3. One next action per view, one sun-yellow primary.
4. Evidence is one interaction away from every claim; unknowns are said out loud.
5. A photo, component, finding and field are views of the same object.
6. Motion marks discovery, a question and a resolution; it is driven only by real events.
7. Installer language, technical detail on demand. Nothing on primary screens says "agent 3 running"; the assistant's
   crew (D44) has short work names (Lens, Tick, Doubt) and says the real numbers in front of it.
8. A schematic or a green label is not proof of compliance; blocked handovers are never celebrated.

## 2. Visual system

One light theme, Daylight Energy: warm daylight surfaces, deep ink for structure and the assistant, sun yellow for the
primary action and citations, semantic colour for state only. Browsable in the
[design system](../ui-ux/design-system/reonsight.html); `frontend/src/index.css` must equal this table.

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#FFF8EC` | Page |
| `--surface` | `#FFFFFF` | Tiles, cards |
| `--sand` | `#FBF4E6` | Soft fill, rows |
| `--line` | `#F0E3CC` | Borders |
| `--ink` | `#10241C` | Text, assistant panel, structure |
| `--deep` / `--ink-2` | `#1A332B` / `#24403A` | Composer, own chat bubbles |
| `--muted` | `#5D6B63` | Secondary text |
| `--sage` | `#9FB5AA` | Text on ink |
| `--sun` | `#FFB020` | Primary action, citations, current item (fill only; ink text on it) |
| `--sun-text` / `--sun-soft` | `#8A5A00` / `#FFF0D0` | Warning text and tint |
| `--leaf` / `--mint` | `#1F8A5B` / `#E3F3EA` | Filled, done, existing |
| `--coral` / `--coral-text` / `--coral-soft` | `#E5533D` / `#B2361F` / `#FDE4DF` | Blocker, risk, failure |
| `--sky` / `--sky-soft` | `#2D6CDF` / `#DCE8FF` | Waiting on someone else, focus ring |
| `--external` / `--external-soft` | `#4B2FC2` / `#E6DEFF` | Web references only, never evidence |
| `--stone` | `#B9AE98` | Unknown, nice to have |

**Status chips** always combine icon and text, never colour alone:

| Status | Tint · text | Icon (Lucide) | Label |
| --- | --- | --- | --- |
| `filled` | mint · leaf | `CircleCheck` | Filled |
| `missing` | sun-soft · sun-text | `CircleDashed` | Missing |
| `conflict` | coral-soft · coral-text | `GitCompare` | Conflict |
| `needs_human` | sun-soft · sun-text | `UserRoundSearch` | Needs review |
| pending applicability | sand · muted | `CircleHelp` | Pending |

**Confidence** ([D16](decisions.md)): High / Medium / Low labels (default ≥ 0.8 / ≥ 0.5); the number in the trail and the export.

**Type:** Bricolage Grotesque 800 for display, titles and questions (44 / 28 / 17–30, tracking −0.02 to −0.035 em);
Inter for body (14–16) and meta (12 / 600); JetBrains Mono 11 for citation chips. Tabular numerals for counts.
**Shape:** tiles 22 px (chat panel 26), cards 18, buttons and inputs 14, chips pill; 4 px spacing, tile gap 14–16.
Targets ≥ 44 px (56 on phones). Elevation is a border; a 4–6 px ink "sticker" shadow marks only the current item.

**Voice:** short and direct — "Not yet.", "3 things need you", "Seen in photo 23", "Said at 10:53", "I can't find
evidence for that in this visit." No playful copy on safety issues; no confetti.

## 3. Screen map

```mermaid
flowchart TD
    A[Home: ask first] --> B[Site: assistant + canvas]
    B --> C[Agents working: evidence flow + house]
    C --> D[What needs you: question stage]
    D --> E[Report: house + verdict]
    B --> F[Copilot brief]
    B --> G[SMS draft + phone preview]
    G --> H[Homeowner: their house]
    H --> B
    I[Phone: assistant pocket] --> B
```

| Surface | Board | Priority |
| --- | --- | --- |
| Home: greeting, drop-or-ask composer, site chips | [start S1](../ui-ux/canvas/start.html#S1) | P0 |
| Site: chat stage → split chat + canvas | [journey J3](../ui-ux/canvas/journey.html#J3) | P0 |
| Agents working: evidence flow, house fills in, "Why?" trail | [agents E2](../ui-ux/canvas/agents.html#E2) | P0 |
| What needs you: one question at a time, evidence first | [questions Q3](../ui-ux/canvas/questions.html#Q3) | P0 |
| Report: house hero, verdict, attention, checklist, provenance; PDF export | [report RF](../ui-ux/canvas/report.html#RF) | P0 |
| House: 2.5D zone map generated per site | [house model B](../ui-ux/canvas/house-model.html) | P0 ([D35](decisions.md)) |
| Component list and full checklist (fallback and depth) | report drill-down | P0 |
| Homeowner page: their house with task markers | [homeowner H3](../ui-ux/canvas/homeowner.html#H3) | P0 |
| Failures explained by the assistant | [errors X1](../ui-ux/canvas/errors.html#X1) | P0 |
| Copilot answer brief | [copilot C3](../ui-ux/canvas/copilot.html#C3) | P1 |
| SMS follow-up: draft in chat + phone preview | [follow-up F1+F2](../ui-ux/canvas/followup.html#F1) | P1 |
| Phone: assistant pocket (voice notes, still needed) | [mobile P2](../ui-ux/canvas/mobile.html#P2) | P1 |
| Evaluation summary | static page | P0 |

One route per site; phase and selection live in URL search params so reload and back/forward keep them.

## 4. The site, phase by phase (J3)

| Phase | Layout | Trigger |
| --- | --- | --- |
| Start | Chat is the stage: "What did you see at …?" with a drop zone | empty site |
| Agents working | Chat left (420 px), canvas right: E2 flow + house filling in + step tiles | `analysis.started` |
| What needs you | The question takes the stage (Q3); house and "up next" on the right | `clarification.required`, open blockers |
| Report | Full width (RF); the chat becomes a floating "Ask about this report" bubble | `analysis.completed` and no open questions |
| Stale / failed | Last published result, greyed with a "Last result 10:42" ribbon; the assistant says what happened (X1) | `analysis.failed`, new unanalysed evidence |

A top pill always mirrors the state ("Looking at the evidence · 31 of 48", "3 things need you", "1 blocker"), so a
collapsed chat never hides a failure. Readable at 1280×720 and 1440×900.

## 5. Signature interactions

1. **Hand-over.** Files dropped on the composer stream in as cards; the assistant asks only what it can't read (the property).
2. **Evidence flow.** Photos, clip stills and statements flow into facts, components, answers and the Skeptic; counters are real.
3. **House reveal.** The per-site house assembles; hotspots pop in order; one ring on the risk; "3 things need you".
4. **Why this answer?** Any answer lights its trail: seen, said, the conflict, who decided, what the Skeptic did.
5. **Question stage.** The cited photo becomes the screen; pins only with validated coordinates; "I don't know" always there.
6. **Resolution ripple.** The homeowner's photo lands on its marker, the count ticks, "What changed" cites the source.
7. **Report.** "Not yet." or "Ready" in two words, attention ranked by who acts, export as a document.

## 6. Motion (M3, event-driven)

Events are notifications, the snapshot is the truth ([ARCHITECTURE §8](ARCHITECTURE.md#8-api-and-live-progress)).

| Event | Visual | Timing |
| --- | --- | --- |
| Run started | Chat slides left, canvas slides in with one glow | 800 ms spring |
| `evidence.processed` | Particles along ribbons, counters tick, batched per 300 ms | while events arrive |
| `finding.proposed` | Card slides into "up next", marked pending | 320 ms |
| `clarification.required` | Thumbnail expands into the question stage, pins pop, tray rises | 650 + 500 ms |
| `answer.published` | Diff against the previous snapshot; marker fills, ring ×3, "What changed" toast | ~1.6 s |
| `analysis.completed` | Camera settle, staggered hotspots, summary rises | 900–1200 ms |
| `analysis.failed` | House greys, ribbon, assistant message with retry | no spinner |
| Phase or page change, a trail opening | The new view rises in (`phaseIn`); the chat only moves, it never morphs its size | 450 ms |
| Mini bots (D44) | A named bot leaves the assistant's ☀ badge only for work the page is really showing, stands on it, and while standing shows a dialogue window with its name and one live line ("Lens · Looking: 3 of 12 read", "Tick · 38 answered · 17 to go"). Sort files uploads; Scout, Lens, Echo, Link, Tick and Doubt follow the run stage on the flow node that stage feeds; Rig opens the workspace at run start; Link, Tick and Doubt each deliver their part of the report as it appears. No work, no bot. A dashed tether leads back to the badge | fast spring (~0.3 s trips); rebuild crew 1.5 s; home at once on failure |
| What a bot touches (D43) | Squash and spring on landing, a small knock and spark per arm strike; a part being delivered pops in once; the canvas is stretched open from its top-left corner | 380–950 ms, added on top of the component's own motion |
| Reconnect / first load | Restore the snapshot | no replay |

Motion (`motion/react`) for layout and springs, CSS for the rest; `MotionConfig reducedMotion="user"`: reduced motion
shows end states at once. Transform and opacity only; finite repeats; no flashing; never delay data or a warning for
choreography; cancel superseded animations.

## 7. Screens

**Role switch (D31).** The app bar's "Installer | Homeowner" control opens the homeowner page for the open site (the
demo site from home) in the same browser; a "Demo · viewing as the homeowner" bar leads back. A real invite link
never shows that bar.

**Home (S1).** Greeting, the drop-or-ask composer (photos, clips ≤ 2 min, transcript, notes), site chips with their mini
house and verdict. The seeded demo site is labelled "Demo".

**Ask by voice, suggested questions (D46).** The panel composer has a mic (tap to start, tap to stop): the heard
question appears as the user's message, then the answer. Above it sit up to three prompt chips: from the site's state
(blockers, open questions, missing answers) until the copilot answers, then its own follow-ups.

**Waiting (D47).** The thread never waits in silence: its last line shows three dots, what the assistant is doing
("Listening to what you said…", "Reading the site…", then the topic the copilot is thinking about) and a running clock.

**Evidence intake.** Real transfer state per file, size or duration errors with retry ([D11](decisions.md)); video
cards show duration and later their keyframes.

**House (D35).** Isometric SVG generated per site: one block per building, a roof per roof surface (shape only when
stated, else dashed), storeys and basement only when stated, markers in their zone (existing solid, proposed dashed and
never drawn installed, "+n" over 3), an unplaced tray, "Schematic · not to scale". Markers are accessible buttons; the
component list covers everything the house does.

**Question stage (Q3).** One question per screen: evidence first, "Why I'm asking", typed controls (choice, number
with unit, photo or clip request, free text) and always "I don't know". A2UI where available ([D29](decisions.md)).

**Report (RF).** Verdict tile ("Not yet." with the reason, Export draft, Approve disabled with its reason), attention
ranked by who acts, checklist bars per segment with drill-down to items and their trail, provenance numbers, decisions
by a person. Export is a document (verdict, attention, checklist with citation footnotes); the data also exports as JSON and as CSV ([D40](decisions.md)).

**Copilot (C3).** Answers as a brief: source strip, Blocks / Open / Not known / Next, typed actions (an icon and plain words, never the tool name) that change nothing
until clicked ([D28](decisions.md)); web references violet and labelled "not evidence".

**SMS follow-up (F1 + F2).** Template draft in the chat, editable, number with "last 3 digits kept", safety checks,
"Preview on a phone", Approve and send; copy text and link without a Vonage key ([D30](decisions.md)). Afterwards a
receipt, blue markers and the timeline sent → link opened → answered.

**Homeowner page (H3).** Mobile, invite-scoped: who asks, their house with only their task markers, one task at a time
with an example and a framing guide, "Sent" distinct from "Clara confirmed". No internal findings, ever.

**Phone (P2).** The assistant is the app: still-needed brief from incremental analysis, camera and hold-to-talk voice
notes that become proposed answers.

**Failures (X1).** The assistant says what happened, what is safe and one way forward; the canvas keeps the last result.

## 8. Accessibility and responsiveness

WCAG 2.2 AA as the target for core flows, not a claim. Keyboard navigation (questions answer with 1–3), focus restoration,
accessible dialogs, non-colour status, polite live-region summaries for meaningful progress only, labelled form errors,
no flashing, no automatic focus moves. The component list covers everything the house does.

| Viewport | Layout |
| --- | --- |
| ≥ 1280 px | Chat 420 px + canvas |
| Tablet | Chat as a sheet over the canvas, opened from the "Assistant" bubble |
| Phone | Assistant pocket (installer), house tasks (homeowner); sticky primary action |

## 9. Demo storyboard (5 minutes)

| Time | Show | Payoff |
| --- | --- | --- |
| 0:00–0:25 | Home: "What did you see today?"; an unsorted visit | The problem |
| 0:25–1:10 | Drop the visit; chat splits; evidence flows; the house assembles | Hand-over, discovery |
| 1:10–1:55 | "Why?" on the meter cabinet: photo 23 vs "everything new in 2000" | Explainable answers |
| 1:55–2:55 | Question stage: the asbestos blocker; Clara decides | Overlooked risk, human in charge |
| 2:55–3:55 | SMS approved; homeowner taps their house marker, sends the photo; ripple on Clara's house | Collaboration, live update |
| 3:55–4:35 | Report: "Not yet." with one blocker; export; measured evaluation | Honest deliverable, proof |
| 4:35–5:00 | Value for installers and fit with Reonic | Close |

Pre-run the demo visit; a labelled replay is the fallback, never presented as live.

## 10. Build order and cut lines

| Step | Delivers | Done when |
| --- | --- | --- |
| 1 | Tokens, fonts, shell: home, site with chat + canvas, phases from the snapshot | Journey works end to end on the live API without motion |
| 2 | House generator (D35) + component list | Same IDs as findings and items; Lindenweg renders per the rules |
| 3 | Question stage (Q3), report (RF) with export, X1 failures | Demo journey green in e2e |
| 4 | Evidence flow (E2), "Why?" trail, homeowner H3 page | Driven by real events and snapshot diffs |
| 5 | M3 choreography | Reduced motion verified |
| 6 (P1) | Copilot brief, SMS draft + preview, phone pocket | Only when 1–5 are stable |

Cut rule ([D18](decisions.md)): 08:00, if step 3 is not green, M3 drops to plain transitions; 11:00, anything not
demo-ready takes its fallback; 13:00 freeze. Never cut evidence inspection, correction retention, export or safety
handling for animation.
