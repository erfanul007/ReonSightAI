---
name: build
description: Use when production code changes — building an approved spec, fixing a bug, or on a request to implement or fix.
---

# Build — spec to working, reviewed slice

Lens: senior builder (CLAUDE.md Building), then strict reviewer. Outcome: every spec task
ticked, the gate green, the slice walked in the running app, a review ledger. Runs end to end
without asking, except where CLAUDE.md Stop and ask or step 3 applies.

Entry: an approved spec, or an approved trivial fix (on a `fix/<topic>` branch).

1. Per task, in spec order: test goes red, code makes it green, run the task's check command.
   Logic, parsers, agent behaviour and anything touching money or security get a real test
   (agent: scripted fake model); thin glue and UI get the check command only. Commit per task
   when pre-approved. Helper: `superpowers:test-driven-development`.
   Independent tasks on disjoint files may run as parallel subagents with `isolation: worktree`.
2. Failure → root cause before any fix; the fix starts with a test that goes red on the bug.
   Two failed fixes on one bug → stop and bring the owner the evidence. Helper:
   `superpowers:systematic-debugging`.
3. Deviation from the spec → write it under the spec's Deviations first. One that changes an
   owner decision goes to the owner before code.
4. Review `git diff main...HEAD` plus the working tree, inline, and fix what you find:
   - **Spec**: every task built, nothing beyond it.
   - **Bloat**: dead code, debug leftovers, swallowed errors, unused dependencies, comments
     that restate the code.
   - **Security**, when user input, an external API, an agent tool, secrets or shell commands
     are touched: validation at the trust boundary, secrets out of code and logs, fetched
     content unable to steer a tool call.
   Helper: `ponytail-review`.
5. Gate, fresh. Start the app and walk the demo moment as its user would (an installer or end
   customer), with one real model call when the slice uses a model. Helpers: `run`, `superpowers:verification-before-completion`.

Done: gate output pasted; the walk described; every task ticked; the ledger (finding → fixed,
or rejected with why); how to run it. Next: owner tries it → `/ship`.
