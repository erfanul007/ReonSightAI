# ReonSight AI — UI/UX

| | |
| --- | --- |
| Version | 1.1 · 28 November 2026 |
| Direction | The Living Property |
| Companions | [PRD](PRD.md) · [ARCHITECTURE](ARCHITECTURE.md) · [AGENT_WORKFLOWS](AGENT_WORKFLOWS.md) · [TESTING](TESTING.md) · [decisions](decisions.md) |

This document owns the **experience**: visual system, voice, screen map, signature interactions, motion and the demo
storyboard. Frontend stack and folders are in [ARCHITECTURE §10](ARCHITECTURE.md#10-frontend); trust rules in
[AGENT_WORKFLOWS §6](AGENT_WORKFLOWS.md#6-trust-and-publication-policy); UI tests in [TESTING §8](TESTING.md#8-end-to-end-and-security).
When an interaction conflicts with those, the business and safety rules win.

## 1. Vision and principles

Unsorted evidence becomes a living, understandable property: photos and videos become observations, observations
become connected knowledge, knowledge becomes an evidence-backed checklist, open findings become clear actions.

**Promise:** understand the property at a glance, see why every answer exists, fix what is missing without losing
context.

1. Property first, not chat first.
2. Show the real transformation, never a spinner or invented progress.
3. The next action is always obvious.
4. Evidence is one interaction away from every claim.
5. A photo, component, finding and field feel like views of the same object.
6. Motion guides attention at discovery and resolution; routine work stays calm.
7. Installer language, technical detail on demand.
8. Unknowns are shown honestly; a 3D model or a green label is not proof of compliance.
9. Reuse shadcn/ui, Motion and existing renderers; build no design platform.

Inspiration: Reonic (domain, property-centred planning), Linear (hierarchy, compact navigation), digital-twin
inspection UIs (hotspots, component focus), Motion examples (shared-element transitions), Magic UI (animated beam,
number ticker). Inspiration only; no copied brand assets; check licenses of any imported component.

## 2. Visual system

Light porcelain shell for dense work, dark midnight canvas for the property. One theme.

| Token | Value | Use |
| --- | --- | --- |
| `--background` | `#F5F7F9` | App background |
| `--surface` | `#FFFFFF` | Panels, forms, cards |
| `--foreground` | `#172338` | Text |
| `--muted-foreground` | `#526174` | Secondary labels |
| `--border` | `#DDE4EC` | Outlines |
| `--primary` | `#2458E8` | Buttons, selection, focus |
| `--canvas` | `#111C2E` | 3D property canvas |
| `--canvas-muted` | `#26364C` | Canvas grid, layers |
| `--discovery` | `#0FBA8E` | Processing glow on the dark canvas only |
| `--supported` | `#15803D` | Status `filled` |
| `--warning` | `#92400E` | Status `missing`, `needs_human` |
| `--danger` | `#B91C1C` | Status `conflict`, critical blockers |
| `--unknown` | `#64748B` | Pending, unknown, unprocessed |

**Status chips** always combine color, icon and text:

| Status | Color | Icon (Lucide) | Label |
| --- | --- | --- | --- |
| `filled` | supported | `CircleCheck` | Filled |
| `missing` | warning | `CircleDashed` | Missing |
| `conflict` | danger | `GitCompare` | Conflict |
| `needs_human` | warning | `UserRoundSearch` | Needs review |
| pending applicability | unknown | `CircleHelp` | Pending |

**Confidence** ([D16](decisions.md)): rows show High / Medium / Low (thresholds in config, default ≥ 0.8 / ≥ 0.5);
the number appears in the evidence inspector and the export.

Typography: Inter (or Geist if installed), one family. Title 24–30/600, section 18–20/600, body 14–16, meta 12–13;
tabular numerals for counts and durations. 4 px spacing scale; card radius 12, inputs 8, canvas 16–20. Lucide icons
for roof, heating, electrical, water, camera, video, microphone, document. Consistent hover, focus-visible, pressed,
disabled, busy and error states.

**Voice:** short and direct — "Meter cabinet found", "2 photos still needed", "Check this before planning", "Source:
homeowner statement", "Seen in video at 0:42". Never `GraphPatch`, "agent 3 running" or "LLM validation complete" on
primary screens. No playful copy on safety issues; no confetti for passing AI review.

## 3. Screen map

```mermaid
flowchart TD
    A[Site list] --> B[Site workspace]
    B --> C[Evidence tray]
    B --> D[Property explorer: 3D house + list]
    B --> E[Living checklist]
    B --> F[Review queue]
    B --> G[Handover]
    D --> H[Evidence inspector]
    E --> H
    F --> H
    F --> J[Clarification]
    K[Homeowner invite link] --> L[Homeowner page]
    J --> L
    L --> B
```

| Surface | Purpose | Priority |
| --- | --- | --- |
| Site list | Open or create a site | P0 |
| Site workspace | Progress, property, next actions | P0 |
| Evidence tray | Add photos, videos, transcript, notes | P0; voice notes P1 |
| Property explorer | Schematic 3D house with hotspots + component list | P0 ([D15](decisions.md)) |
| Connections | 2D knowledge graph | P1 |
| Living checklist | Answers, photo slots, edit | P0 |
| Review queue | Gaps, conflicts, risks | P0 |
| Evidence inspector | Original photo, video moment, transcript span | P0 |
| Clarification | Typed question with "I don't know" | P0 |
| Copilot drawer | Site questions with citations | P1 |
| Homeowner page | Requested items only, mobile | P0 |
| Handover | Blockers, snapshot, export | P0 |
| Evaluation summary | Measured results, failure examples | P0 (static page acceptable) |

One workspace route per site; view and selected entity live in URL search params so reload and back/forward keep them.

## 4. Hero workspace

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ ReonSight / Sites / Example property       Visit 01     Add evidence  Review│
│ 18 of 24 applicable items answered · 3 actions open · analysing 4/9 sources │
├───────────────┬──────────────────────────────────────┬─────────────────────┤
│ SITE AREAS    │ PROPERTY  [3D house | List]          │ INSPECTOR           │
│ Overview      │                                      │ Meter cabinet       │
│ Roof          │     schematic house, hotspots        │ Needs review        │
│ Electrical •  │     on roof, cabinet, boiler, yard   │ [Photo] [Video 0:42]│
│ Heating       │                                      │ Homeowner statement │
│ Outdoor       │     Schematic · not to scale         │ Why it matters      │
│ Requirements  │                                      │ [Resolve]           │
├───────────────┴──────────────────────────────────────┴─────────────────────┤
│ EVIDENCE TRAY   [photo-01] [photo-02] [video-01 ▶] [transcript] [+ Add]       │
└─────────────────────────────────────────────────────────────────────────────┘
```

Numbers are illustrative. Navigation 200–224 px, inspector 320–360 px, canvas flexes; readable at 1280×720 and
1440×900. The copilot (P1) shares the inspector column. The tray collapses to a bar.

| State | Shows |
| --- | --- |
| Empty | Neutral house, one "Add site evidence" action; no example results. |
| Analysing | Real milestones, processed thumbnails, pending candidates labelled; published data stays browsable. |
| Review | Open findings first, checklist coverage, sourced results. |
| Updated | Only actually changed components and fields animate; selection and camera kept. |
| Stale / failed | Last published revision kept; "New evidence not yet analysed" or error with retry. |
| Ready for review | Analysis done; approval and blockers shown separately. |

## 5. Signature interactions

1. **Discovery.** Evidence cards drop into the tray. As `evidence.processed` arrives, thumbnails group by area and a
   short beam links each card to its component; video cards show their keyframes as they are extracted. Unknown areas
   stay dashed; unlocated evidence stays in the tray.
2. **Reveal.** On `analysis.completed`: one camera settle, sequential hotspot reveal, count transition to the real
   answer total, summary "3 actions need attention". Works in list view when WebGL is unavailable.
3. **Evidence lens.** Selecting a hotspot focuses the camera, opens the inspector and highlights the checklist
   segment. A thumbnail expands into a lightbox; a video citation plays from its timestamp; a transcript citation
   opens its segment.
4. **Conflict spotlight.** A review card opens a split view: original photo or video frame on one side, the exact
   attributed quote on the other, a one-line reason between. Actions by role: confirm, correct, request evidence,
   mark for inspection. One amber or red pulse, no flashing. Never a manufactured disagreement.
5. **Resolution ripple.** A correction or new photo is acknowledged at once; the previous answer stays until
   `answer.published`; then the real field diff highlights, affected hotspots pulse once, counts update, and a "What
   changed" list cites sources. Unrelated answers and approvals stay untouched.
6. **Handover.** Export preview with status, source count, blockers and review state. Approval of a permissible
   handover turns the workspace into a clean summary; a blocked handover is never celebrated.

## 6. Motion

Animations are driven only by real events ([ARCHITECTURE §8](ARCHITECTURE.md#8-api-and-live-progress)) and the
refetched snapshot; events are notifications, the snapshot is the truth.

| Event | Visual | Rule |
| --- | --- | --- |
| Upload accepted | Thumbnail enters the tray | No claim of extraction |
| `analysis.started` | Live indicator with the real stage | Indeterminate when no denominator |
| `evidence.processed` | Glow, count transition, keyframes appear for video | Deduplicate by event cursor |
| `finding.proposed` | Review card slides in, marked pending | Not published yet |
| `finding.reviewed` | Status transition | Approval is still separate |
| `answer.published` | Diff against previous snapshot, highlight changes | Never fabricate a resolution |
| `clarification.required` | Question card in the review queue | — |
| `analysis.completed` | One-time summary reveal | Complete ≠ ready for planning |
| `analysis.failed` | Stable error, retry, previous results kept | No endless spinner |
| Reconnect | Restore snapshot | Do not replay reveals |

| Category | Duration |
| --- | --- |
| Input feedback | 80–150 ms |
| Small transition | 150–220 ms |
| Drawer, card expand | 220–320 ms |
| Shared element | 280–450 ms |
| Camera focus, reveal | 500–900 ms |
| Stagger | 30–60 ms, a few items then settle |

Motion (`motion/react`) for layout and springs, CSS for simple transitions; `MotionConfig reducedMotion="user"` and
`useReducedMotion` for camera and WebGL. Animate transform and opacity only. Never delay data or warnings for
choreography; no auto-scroll while editing; batch rapid events and cancel superseded animations; no animation on
initial hydration.

## 7. Screens

**Site list.** Rows with property name, visit status, last update, open actions; one "New site" button; seeded demo
site labelled as such.

**Evidence tray.** Multi-file dropzone for photos and videos (MP4/MOV/WebM, ≤ 2 min, ≤ 200 MB, [D11](decisions.md)),
transcript upload or paste, text note. Shows real transfer state, size or duration errors and retry. Video cards show
duration and, after processing, a keyframe strip; clicking a keyframe opens the clip at that time. Grouping by
component appears only once associations exist; an "Unassigned" group stays.

**Property explorer (P0).** React Three Fiber + Drei schematic house: roof, walls, yard, and generic equipment shapes
placed only where evidence supports a location; everything else appears in an "Unplaced" list beside the canvas.
Visible "Schematic · not to scale" label. Existing equipment and installation candidates look different; a candidate
heat pump never looks installed. Hotspots are HTML-accessible buttons. Orbit controls, one deliberate camera move per
selection, on-demand rendering when idle. The **component list** is always available, supports every action and is
the fallback when WebGL fails or the D18 cut applies.

**Living checklist.** Accordion in the template's block → segment order; per segment answered/applicable counts and
open issues. Each item: value, status chip, confidence label, source count, review state, edit. Hidden items are
distinct from pending. Image items show thumbnails and video keyframes per slot. Signatures are shown as human-only.
Filters: needs attention, missing, conflict, all. Proposed and published values stay separate; save failures shown
with retry.

**Evidence inspector.** One component for entity, item and finding selections: short observation, source kind
(seen, said, inferred, external, confirmed), original photo with zoom, video player at the cited second, transcript
segment with speaker and time, competing evidence, actions. Bounding boxes only when validated coordinates exist.

**Review queue.** Planning blockers first, then professional review, then missing information. Grouped by area;
duplicates merged. Each card: what happened, why it matters, evidence, next step, who acts. Dismissal never changes
readiness unless policy allows. Resolution history visible.

**Clarification.** Typed form (choice, unit-bearing number, photo or video upload, free text) always with "I don't
know". A2UI rendering is P1; plain React forms are the baseline.

**Homeowner page.** Mobile-first, invite-scoped: property name, who asked, one request at a time with an example,
camera/video capture input, 44 px targets. No graph, no internal findings. "Submitted" is distinct from "confirmed".
Demo: the real invite link in a private, phone-sized browser window ([D17](decisions.md)).

**Handover.** Real counts and blockers, review state, export; no decorative score. The evaluation summary shows
measured baseline vs pipeline results with sample counts and failure cases, labelled live, fixture or replay.

## 8. Accessibility and responsiveness

WCAG 2.2 AA as the target for core flows, not a claim. Keyboard navigation, focus restoration, accessible dialogs,
contrast, non-color status, polite live-region summaries for meaningful progress only, labelled form errors, no
flashing, no automatic focus moves. The component list covers everything the 3D view does.

| Viewport | Layout |
| --- | --- |
| ≥ 1280 px | Three zones, canvas dominant |
| Tablet | Collapsed nav, inspector as sheet |
| Phone | Single column, sticky primary action, no 3D required |

Performance: lazy-load the 3D view; thumbnails first, originals on demand; videos stream with `preload="metadata"`;
cap device pixel ratio; stop the render loop when the canvas is hidden. Profile on the demo laptop.

## 9. Demo storyboard (5 minutes)

| Time | Show | Payoff |
| --- | --- | --- |
| 0:00–0:25 | A fictional visit: unsorted photos, one walkthrough video, transcript | The problem, no tech intro |
| 0:25–1:10 | Upload, live analysis, keyframes and beams | Discovery |
| 1:10–1:55 | House reveal; select the meter cabinet hotspot; video plays at the cited second | Instant evidence |
| 1:55–2:55 | Conflict spotlight (heater vs tank) and the asbestos flag | Overlooked issues, trust |
| 2:55–3:55 | Homeowner uploads the missing photo from the invite window; resolution ripple | Collaboration, incremental update |
| 3:55–4:35 | Checklist, handover blockers, measured evaluation | Deliverable and proof |
| 4:35–5:00 | Value for installers and fit with Reonic | Close, no unsupported ROI |

Pre-run the demo visit and keep its published snapshot; a labelled replay or recording is the fallback, never
presented as live. Launch straight into the workspace at the demo viewport, no dev overlays. The component list is
the backup if WebGL fails.

## 10. Build order and cut lines

| Step | Delivers | Done when |
| --- | --- | --- |
| 1 | Shell, tray (photo + video), checklist, review queue, inspector | Core visit journey works without motion or 3D |
| 2 | Live status, corrections, updates | Real events drive pending states and refetch |
| 3 | Tokens, layout, basic motion, homeowner page | Consistent and readable at the demo viewport |
| 4 | 3D house with hotspots and evidence focus | Same IDs and inspector as the list; WebGL fallback works |
| 5 | Discovery, reveal and ripple choreography | Driven by real events and diffs |
| 6 (P1) | Connections graph, copilot drawer, A2UI, voice notes | Only when 1–5 are stable |

Cut rule ([D18](decisions.md)): Sunday 08:00, if V1 is not green end to end, the 3D house falls back to the list and
video to keyframes only; Sunday 11:00, anything not demo-ready takes its fallback; 13:00 freeze. Never cut evidence
inspection, correction retention, export or safety handling for animation.
