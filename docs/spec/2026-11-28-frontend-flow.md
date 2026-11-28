# Spec — Frontend as a guided flow

Branch `feat/fe-flow` · 2026-11-28 · Owner request: "more like something that comes after each other", less AI-looking,
fewer buttons, 1–3 places to go on each page.

## Goal

Replace the dashboard workspace (area nav + center tabs + inspector column + evidence tray, many chips and buttons)
with a **linear five-step flow per site**. Every screen has one job, one primary action and at most two other
places to go. Same data, API contract and trust rules as before (`frontend/src/api/types.ts` is unchanged).

## The flow

```
Sites ──► 1 Collect ──► 2 Analyse ──► 3 Review ──► 4 Checklist ──► 5 Handover
```

Routes: `/` (sites), `/sites/:siteId` (redirects to the right step), `/sites/:siteId/:step` with
`step ∈ collect | analyse | review | checklist | handover`. `/invite/:token` (homeowner) and `/login` stay.

`/sites/:siteId` picks the step: no evidence → collect · run running → analyse · open findings → review ·
otherwise checklist.

| Step | The one job | Primary action | Other places (max 2) |
| --- | --- | --- | --- |
| Sites | Pick a site | open a site (row click) | — |
| 1 Collect | Add what you saw on site: photos, clips, transcript, note | **Analyse visit →** (disabled until there is evidence) | add a transcript or note (text link) |
| 2 Analyse | Watch the real run; see what was found | **Review findings →** (after `analysis.completed`) | Back to collect; Retry when failed |
| 3 Review | Decide on findings one at a time, blockers first | **Next →** / **Continue to checklist →** after the last | the card's own actions (see below) |
| 4 Checklist | Fix what still needs a person; the rest is collapsed | **Continue to handover →** | Back |
| 5 Handover | Know if planning can start; export | **Export** | Back to the step that blocks |

### Review card (step 3)
One finding per screen, "2 of 7", blockers first. Shows: title, one-line why it matters, the evidence (photo or
video still with its real timestamp, or the exact quote with speaker and time), next step.
At most three actions:
1. **primary**: `Resolve` (blocker: requires the resolution note) or `Confirm` (non-blocker)
2. **secondary**: `Ask homeowner` when the actor is the homeowner or evidence is missing, else `Fix answer`
   (opens the linked checklist item inline)
3. **text link**: `Dismiss` (requires a note)
Professional clarifications render their typed answer form in place of action 2.
Clicking any evidence opens the **evidence drawer** (right sheet; photo zoom, video still/clip at the cited second,
transcript segment with neighbours). The drawer is the only overlay besides confirm dialogs.

### Checklist (step 4)
Top: "N items need you" — only missing / conflict / needs-review / reopened items, each with one `Edit` action
inline (Radio: permitted options; Checkbox; text). Below: blocks collapsed to one line each
("PV · 31 of 40 answered"), expandable read-only with per-item edit on hover/focus. No filters bar, no chip rows.

### Handover (step 5)
One sentence status: "Ready for planning" or "Not ready: 3 things block planning". The blockers as plain rows that
link back to review or checklist. `Export` downloads JSON (draft when not approved; the button label says
"Export draft" then). Approval stays disabled until the backend persists it, with one line of reason.

## Visual direction (anti-"AI slop")
- Calm, typographic, document-like. Content column max ~720 px centered; the 3D house is the only wide element.
- One accent colour (`--primary`) used only for the primary button, the current step and links.
  Status = small icon + text in muted colour; red only for blockers. No pill/chip rows, no badges on every row,
  no uppercase tracking labels, no gradients or glows, no nested cards (one level of surface max).
- Copy is short and human (UI_UX §2 voice). Numbers only where they help.
- Stepper: plain numbered text steps with a thin progress line; completed steps clickable.
- Motion: subtle page transitions (opacity/translate 150–220 ms), nothing decorative.
- Keep: status never by colour alone, keyboard access, reduced motion, "Demo replay" label in mock mode,
  trust rules (no fabricated certainty; candidates never look installed; signatures human-only).

## Layout contract (shared, owned by the lead)
`src/features/flow/`:
- `FlowLayout.tsx`: header (ReonSight · site name · "Demo replay"/Live dot), `Stepper`, centered content,
  sticky footer with `back` and `primary` slots. Every step renders inside it.
- `steps.ts`: step ids, titles, `stepPath(siteId, step)`, `defaultStep(snapshot)`.
- `SiteFlowPage.tsx`: loads the snapshot, subscribes to events, routes to the step component.
- `components/Button.tsx`: `variant = primary | secondary | ghost | link`, `size = md | lg`.
Step components get `{ snapshot }` and render `FlowLayout` themselves (so each controls its footer).

## Tasks
| ID | Owner | Paths | Done when |
| --- | --- | --- | --- |
| S0 | lead | spec, `features/flow/{FlowLayout,Stepper,steps,SiteFlowPage}`, `components/Button`, routes, tokens | shell renders all 5 steps (stubs) |
| D1 | Sonnet | `features/flow/collect/**`, `features/flow/analyse/**` | upload → analyse → live progress → summary works in mock and http |
| D2 | Sonnet | `features/flow/review/**`, `features/flow/evidence-drawer/**` | one-at-a-time review with ≤3 actions, drawer for all evidence kinds |
| D3 | Sol | `features/flow/checklist/**`, `features/flow/handover/**`, `features/sites/**` | checklist step, handover step, calm site list |
| E2 | Sonnet | `e2e/**`, delete the old workspace route/files no longer imported | e2e covers the flow; lint/build/test/e2e green |
| R2 | Sol | review only | findings fixed |

Old feature folders (`workspace`, `inspector`, `evidence`, `review`, `checklist`, `handover`, `property`) are a
library to reuse from (hooks, renderers, 3D scene); they are removed in E2 once nothing imports them.
