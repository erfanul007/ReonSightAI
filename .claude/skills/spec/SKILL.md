---
name: spec
description: Use when a feature, slice or screen is not yet designed, before any code, or on a request to scope or design something.
---

# Spec — requirement to buildable spec

Lens: product owner, then architect. Outcome: `docs/spec/YYYY-MM-DD-<topic>.md` on a new
`<type>/<topic>` branch, approved by the owner, whose Tasks a fresh session can build with no
other context. Timebox 15 minutes. No code.

Entry: trivial fix, or the PRD and architecture already settle it → propose `/build`, naming what settles it.

1. Read the PRD and architecture sections the topic touches; trace the code it would change
   (graphify first). No PRD or architecture yet → this spec also drafts them.
2. Ask the owner **one question at a time** through AskUserQuestion: 2–4 options, each with
   its trade-off and a confidence score, recommended option first and labelled
   "(Recommended)". Cover user and demo moment, out of scope, then each open design decision,
   most load-bearing first. Decide anything with a conventional default yourself and list it
   under Assumptions. Helper: `grilling` for the question set.
3. Write the spec, sections in this order:
   - **Goal**: one sentence, plus the demo moment that proves it.
   - **Out of scope**.
   - **Decisions**: choice · option rejected and why · confidence. Durable ones drafted as D-entries.
   - **Assumptions**: defaults taken without asking.
   - **Agent** (agent change only): tools, what each may touch, memory (what persists, keyed
     by what), how the gate tests it with a fake model.
   - **Screens** (UI change only): each screen and its empty, loading, error, success states.
   - **Tasks**: ordered thin slices, each ending demoable. Every task names its files, its
     test, and the check command whose output proves it. Dependencies named here.
   - **Deviations**: empty; `/build` fills it.
   - **Open questions**.
4. Challenge: dispatch one fresh subagent given only the spec, the owner's request, the PRD,
   the architecture and CLAUDE.md. Its job: the top ≤ 5 findings that would make the build
   fail, stall or be read two ways, each as claim · evidence (path:line or quote) · fix.
   No subagent tool → re-read only those inputs yourself. Verify each finding; evidence
   decides. Apply what survives; note rejected ones in one line each under Open questions.
5. Hand over in one message: the spec path, decisions with confidence, open questions, and two
   asks: approve the spec; pre-approve one commit per task.

Done: every task has a check command; challenger findings applied or rejected with why; owner
approved. Next: `/build`.
