# ReonSight AI — Product Requirements

| | |
| --- | --- |
| Version | 1.1 · 28 November 2026 |
| Context | Big Berlin Hack 2026, Reonic track ([brief](track/CONTEXT.md), [one-pager](track/Reonic_BBH2026_Site_Visit_Copilot_OnePager.pdf)) |
| Deadline | Sunday 29 November 2026, 14:00 CET |
| Companions | [ARCHITECTURE](ARCHITECTURE.md) · [AGENT_WORKFLOWS](AGENT_WORKFLOWS.md) · [TESTING](TESTING.md) · [UI_UX](UI_UX.md) · [decisions](decisions.md) |

This document owns **what** we build and **why**: users, scope, requirements, checklist semantics, acceptance and
success targets. How it is built lives in the companions; each topic has one home and is linked, not repeated.

## 1. Summary

ReonSight AI is a site-visit copilot for residential solar, battery and heat pump installers. It takes the unsorted
photos, short walkthrough videos and the meeting transcript of a home visit and fills out the installer's Reonic checklist: a value, status,
evidence and confidence for every item, photos sorted into image slots, and flags for what is missing, contradictory
or easy to overlook (outdated meter cabinet, possible asbestos roof). Professionals review, correct and hand over;
an invited homeowner can contribute missing evidence.

Behind the checklist sits an evidence-backed site knowledge graph, so corrections and new evidence update the
affected answers instead of starting over.

**Promise:** turn unstructured site observations into a trustworthy, reviewable planning handover, with a next step
for anything still uncertain.

## 2. Problem

Installer capacity, not demand, is the bottleneck of the energy transition. After a visit, a consultant fills out the
checklist by hand: slow, and details slip through. An old meter cabinet or asbestos roof found on installation day
means extra cost, delays and a second visit. Experienced consultants know what to photograph; new ones do not yet.

## 3. Glossary

Reonic's terms (from the brief) are binding in UI copy, prompts and code.

| Term | Meaning |
| --- | --- |
| Installer | Company that sells, plans and installs energy systems; Reonic's customer. |
| Consultant | Installer's person who visits the home (sales rep or technician). |
| Planner | Installer's person who designs the system and writes the offer, in the office. A person, never an agent. |
| Homeowner | Installer's end customer. Contributes evidence; never approves professional findings. |
| Checklist | Template of blocks → segments → items, defined by [`checklist.types.ts`](../data/data_reonic_big_hack/checklist.types.ts). |
| Transcript | Consultant ↔ homeowner conversation as timestamped, speaker-labelled segments. |
| Evidence | The photo, video moment (clip + timestamp), transcript segment or explicit human input an answer is based on. |
| Site | A property with its visits, evidence, knowledge graph and checklists. |
| Finding / flag | A gap, conflict, quality issue or risk, with severity, evidence and next step. |
| Units | kWp (peak power), kWh (energy), € in cents in code; names carry units (`_kwh`, `_eur_cents`). |

## 4. Users

| Role | Needs |
| --- | --- |
| Professional — consultant | Create a site, upload a visit, review AI answers, resolve flags, invite the homeowner. Leave the visit knowing what is still missing. |
| Professional — planner | See what is reliable and what blocks planning; approve or return the handover. |
| Homeowner (invited) | Answer simple questions and upload requested photos through a link, without expertise or an account. |

Consultant and planner share one professional role in this release. Professionals control approval, overrides,
outreach and handover. Homeowner input is a reported observation until a professional accepts it.

## 5. Scope

| Capability | P0 — release-critical | P1 — after P0 works | P2 — future |
| --- | --- | --- | --- |
| Access | Fixed demo installer ([D27](decisions.md)) with a persona switch ([D31](decisions.md)); single-use homeowner invite link scoped to one site | — | Full identity, Vonage Verify |
| Inputs | Unsorted photos, short videos with narration (≤ 2 min, [D11](decisions.md)), typed notes, Reonic-format transcripts | Voice notes (Gradium), photo-quality checks | Emails, documents |
| Site intelligence | Evidence-backed entities, attributes, relationships | Targeted external research (Tavily) | Advanced retrieval |
| Checklist | Any template matching `checklist.types.ts`: values, photo slots, status, evidence, flags, corrections, export | More template demos | Native Reonic sync |
| Collaboration | Professional review; homeowner contribution page; contextual clarification questions | Approved homeowner follow-up via Vonage; interactive copilot chat | Remote inspection |
| Visualization | Component list and schematic 3D house with hotspots, linked to evidence ([D15](decisions.md)) | 2D Connections graph | Imported geometry |
| Trust | Evidence checks, Skeptic review, explicit uncertainty, permissions, evaluation | More edge cases | Production monitoring |

Build order inside P0 is the vertical slice first (input → understanding → checklist → correction → export), then
access and homeowner flow, then the explorer. When the clock is tight, the cut rule ([D18](decisions.md)) moves
later P0 items to their fallbacks before the slice is touched.

## 6. Journey

| Stage | User does | Product delivers |
| --- | --- | --- |
| 1 Prepare | Professional creates a site, picks the checklist, optionally invites the homeowner. | Scope and information needs. |
| 2 Collect | Professional (or homeowner) uploads photos, transcript, notes. | Evidence stored with source context. |
| 3 Understand | Copilot analyzes; progress streams live. | Knowledge graph and proposed answers. |
| 4 Review | Professional inspects answers, evidence, flags. | Reviewable checklist and prioritized actions. |
| 5 Resolve | Correct a value, add a photo, answer a clarification. | Affected answers reassessed; others kept. |
| 6 Handover | Professional approves a snapshot. | Structured export with evidence, open issues, approval state. |

An incomplete visit is a valid outcome: it can be saved and shared as a clearly marked draft.

## 7. Functional requirements

| ID | P | Requirement |
| --- | --- | --- |
| FR-01 | P0 | Professionals create and revisit sites, add visits, pick the checklist. |
| FR-02 | P0 | Professionals and invited homeowners contribute evidence to their authorized site only. |
| FR-03 | P0 | Accept unsorted images, short videos, typed notes and Reonic transcripts; keep originals. |
| FR-04 | P0 | Keep source references: image ID, video ID and timestamp, transcript segment index, speaker and time. |
| FR-05 | P1 | Record or upload voice notes; review their transcription as evidence. |
| FR-06 | P1 | Detect blur, glare, fingers, unreadable labels; request a replacement photo. |
| FR-07 | P2 | Additional sources such as emails. |
| FR-08 | P0 | Plan the inspection from checklist, scope and inputs; replan when new evidence changes scope. |
| FR-09 | P0 | Recognize entities, attributes and relationships across photos and transcript. |
| FR-10 | P0 | Persist the evidence-backed site graph; keep competing observations; no unsupported merges. |
| FR-11 | P0 | Detect missing information, contradictions and constraints the checklist does not ask about. |
| FR-12 | P1 | Enrich identified equipment with cited external references, never as proof of site condition. |
| FR-13 | P0 | Interpret the checklist hierarchy, item types, IDs, options and show/hide conditions. |
| FR-14 | P0 | Propose permitted values and short factual text; assign photos to image slots. |
| FR-15 | P0 | Per item: status, evidence, confidence, short reason, next step when unresolved. |
| FR-16 | P0 | Prioritized flags: gaps, conflicts, overlooked risks; suspected vs established. |
| FR-17 | P0 | Skeptic challenges substantive proposals against original evidence before publication. |
| FR-18 | P0 | Professionals accept, correct or reject any answer or finding and add evidence. |
| FR-19 | P0 | Reassess affected answers after changes; keep unrelated approved values; surface new conflicts. |
| FR-20 | P0 | Export the checklist with evidence, findings and readiness; signatures stay human-only. |
| FR-21 | P0 | Site workspace: evidence, live progress, checklist state, open actions. |
| FR-22 | P0 | Explore recognized components in a list and a schematic 2.5D house generated per site ([D35](decisions.md)); follow links to evidence, questions and findings. |
| FR-23 | P0 | Contextual clarification questions; simple invited homeowner contribution page. |
| FR-24 | P1 | Interactive copilot answering site questions with evidence or saying what is unknown. |
| FR-25 | P1 | Dynamic clarification controls (choice, measurement, photo, unknown), optionally A2UI. |
| FR-26 | P1 | Prepare homeowner follow-ups; send only after professional approval. |
| FR-27 | P1 | 2D Connections graph of the same knowledge. |

## 8. Checklist semantics

The supplied template's meaning is preserved. Contract details are in [ARCHITECTURE §5](ARCHITECTURE.md#5-checklist-engine).

| Item type | Copilot does |
| --- | --- |
| Title, Description | Nothing; used as context. |
| Radio | One permitted option, or empty when unknown. |
| Checkbox | Every option that applies; a partial set is not claimed complete. |
| Freetext | Short grounded answer. |
| Image | Assign matching photos per slot (part). |
| Signature | Never filled. A human signs. |
| PlannedLayout, Datasheets, ComponentList, CircuitPlan | Not filled (installation-stage display items). |

| Status | Meaning |
| --- | --- |
| `filled` | A supported answer exists; not the same as professional approval. |
| `missing` | Required information or usable evidence is absent. |
| `conflict` | Sources disagree about the same subject, scope and time. |
| `needs_human` | Ambiguous evidence, uncertain applicability, or professional confirmation required. |

Applicability (shown, hidden, pending) and review state (unreviewed, accepted, corrected, rejected) are tracked
separately from status. An item whose controlling answer is unknown is *pending*, never silently hidden. A
non-applicable item counts toward completeness only once its applicability is established. Confidence is advisory.

When no option fits, the copilot never invents one: it picks a permitted catch-all (`Other`, `Not sure`) with
`needs_human`, or leaves the value empty, and explains in a note. Example: corrugated fibre cement roofing → Tile type
`Other`, `needs_human`, high flag "possible asbestos-containing fibre cement" ([D5](decisions.md)).

**Readiness** is separate from completeness. Unresolved high-impact flags (suspected asbestos, likely meter cabinet
replacement, missing main-fuse information for a heat pump) block an approved handover until a professional resolves
them. Approval cannot erase an unresolved critical issue or imply safety certification. Blocker rules are conservative
pending Reonic expert validation.

## 9. Trust principles

- Every substantive answer and flag links to evidence or explicit human input; a missing flag names what is absent.
- Visible, reported, inferred, external and human-confirmed information stay distinguishable.
- Neither photo nor statement wins automatically; the conflict is shown with both sources.
- Human corrections keep attribution; later contradicting evidence reopens review instead of overwriting.
- No claim of precise dimensions, confirmed hazardous material, compliance or feasibility.
- Safe requests only: never ask a homeowner to open live electrical equipment, disturb suspect asbestos or climb a roof.

Implementation of these rules: [AGENT_WORKFLOWS §6](AGENT_WORKFLOWS.md#6-trust-and-publication-policy).

## 10. Experience

| Screen | Purpose |
| --- | --- |
| Site workspace | Current state, live progress, readiness, what needs attention. |
| Living checklist | Answers with status, evidence popover, correct/accept/reject, change highlights. |
| Evidence inspector | Original photo or transcript span behind each answer. |
| Property explorer | Schematic 3D house and component list, each component linked to evidence and flags. |
| Clarifications | Focused questions with an explicit "unknown" choice. |
| Homeowner page | Mobile-friendly: only the requested photos and answers. |
| Handover | Readiness summary, open issues, export. |

Progress shows real pipeline events, not a spinner or invented "thoughts". Status never relies on color alone. The
3D house is illustrative, never measured. Design detail: [UI_UX](UI_UX.md).

## 11. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Reliability | Validate values and references; never lose uncertainty, conflicts or user decisions. |
| Responsiveness | Stream progress; show results as they publish; reuse cached extraction. |
| Recoverability | A failed run leaves published state intact and can be re-run. |
| Security | Site- and role-scoped access on every endpoint and file; secrets only in `.env`. |
| Privacy | Fictional challenge data only; dataset stays in the private repo ([D8](decisions.md)). |
| Accessibility | Labels plus color; list alternative to any graph view; mobile homeowner page. |
| Simplicity | Reuse libraries and services; no custom frameworks (KISS, YAGNI). |

## 12. Success and acceptance

Business measures (time saved per visit, first-visit completeness, fewer second visits, fewer installation-day
surprises) need a Reonic pilot; nothing is claimed as measured beyond our own test visits.

Hackathon targets, measured on our own test visits ([TESTING §4](TESTING.md#4-test-visits-and-ground-truth)):

| Metric | Target |
| --- | --- |
| Evidence reference integrity | 100% |
| Supported answer accuracy | ≥ 90% of definitive answers, numerator and denominator reported |
| Critical unsupported claims | 0 observed |
| Human correction retention | 100% |
| Coverage, photo-slot P/R, flag P/R, latency, cost | Reported, no target |

**P0 acceptance scenarios**

1. Unsorted photos + a video + transcript + checklist → supported answers, photos and video keyframes in the right slots.
2. Every substantive answer opens its original evidence and shows whether it is observed, reported or inferred.
3. Missing photos and information, real conflicts, the suspected asbestos roof and the old meter cabinet are flagged.
4. An invited homeowner uploads evidence without approval rights or access to another site.
5. Correcting a field or adding a photo updates affected items, keeps unrelated accepted values, surfaces new conflicts.
6. Unknowns and signatures are never fabricated; an incomplete checklist is never shown as ready.
7. Export carries evidence, open issues and readiness; results shown against our predefined test visits.

## 13. Demo (5 minutes)

Minute-by-minute storyboard: [UI_UX §9](UI_UX.md#9-demo-storyboard-5-minutes).

1. A visit goes in: photos, a walkthrough video and the transcript.
2. The checklist fills itself live, with evidence and photos in slots.
3. A gap or conflict is flagged; the user fixes it or the homeowner uploads the missing photo; the checklist updates.
4. How we know it works: our test visits, baseline vs staged pipeline, where it still fails.

Submission: working demo (plus recorded fallback), code with README (setup, pipeline, limitations), short pitch deck.

## 14. Non-goals

Replacing Reonic's CRM, design or quoting; survey-grade geometry; certifying electrical, asbestos or structural safety;
an enterprise identity or messaging platform; every source or jurisdiction; generic agent frameworks; claims of
production security, GDPR compliance or measured savings.

## 15. Risks and open questions

| Topic | Status |
| --- | --- |
| Domain rules | Validate blocker rules, asbestos recording (`Other` + note) and safe requests with Reonic experts on site. |
| Model access | Gemini model ID and quota confirmed by smoke test before the first slice ([D4](decisions.md)). |
| Integration | No Reonic API assumed; export matches the template plus a companion evidence manifest. |
| Solo delivery vs full P0 + video + 3D | Biggest risk. Vertical slice first; cut checkpoints 08:00 and 11:00 Sunday, freeze 13:00 ([D18](decisions.md)). |
| Evaluation validity | Three fictional visits are prototype evidence, not production accuracy. |
| Test videos | Generated with a video model; equipment details may be off, so ground truth is written from each clip ([D14](decisions.md)). |
| Submission | Private repo with judges invited; confirm the form accepts it ([D8](decisions.md)). |
