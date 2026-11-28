---
name: ship
description: Use when the owner has tried a built branch and said ship, or on a request to merge a branch.
---

# Ship — branch to main

Outcome: one squash commit on `main`, pushed; the branch gone locally and remotely; durable
decisions promoted.

Entry: the owner said ship. That go is the merge, push and branch-delete approval CLAUDE.md
asks for; finish every step without re-asking.

1. Promote, committed on the branch: each durable decision in the spec → a D-entry in
   `docs/decisions.md`; a changed stack, component or gate → `docs/ARCHITECTURE.md`; a changed
   working rule → CLAUDE.md. The spec freezes here: an open question still live becomes a
   D-entry marked open. Nothing durable → say so.
2. Gate, fresh, on the branch.
3. `git switch main && git pull --ff-only` (skip the pull while `main` has no upstream);
   `git merge --squash <branch>`; `git commit` with a conventional-commit message saying what
   it delivers and how it was verified; gate on `main`; `git push origin main` (no remote →
   skip and say so).
4. `git branch -D <branch>` once
   `[ "$(git merge-tree --write-tree main <branch>)" = "$(git rev-parse 'main^{tree}')" ]`
   passes (a squash is never an ancestor, so `-d` refuses); `git push origin --delete <branch>`
   if it was pushed.

Done: the squash commit reported; `git status -sb` in sync with `origin/main`; the branch
absent from `git branch -a`.
