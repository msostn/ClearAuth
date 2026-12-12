# Code0 development log

A running record of every development task where the Code0 VS Code extension was used.
The README's "AI development experience" section cites the strongest 3–5 entries from here.

**How to write an entry** (right after the task, while it is fresh):

- **Task** — what you were trying to do, in one line.
- **Prompt** — what you asked Code0 (paste it, or summarise if long).
- **What Code0 produced** — the code, explanation or test it gave.
- **What I verified or changed** — what you checked yourself (ran tests, read the docs, tested with a REST client,
  rejected a wrong suggestion) and anything you rewrote. This is the part reviewers care about most.
- **Outcome** — the result: merged, rewritten, bug found, test added. Link the commit if there is one.
- **Screenshot** — optional; save under `docs/screenshots/code0-<n>.png`.

Be exact: if Code0 got something wrong, say so and say how you caught it. That shows independent judgment.

## Summary

| # | Phase | Task | Type | Outcome |
| --- | --- | --- | --- | --- |
| 1 | 0 | Understand the scaffold's request flow | Understanding | Caught a false claim about where `assertTransition` is called |
| 2 | | | | |
| 3 | | | | |
| 4 | | | | |
| 5 | | | | |

Types the email names: application understanding, component development, API creation, database integration,
debugging, refactoring, testing.

---

## 1. Understand the scaffold's request flow

- **Phase:** 0 — setup and understanding
- **Task:** Learn how a request travels from the browser to MongoDB and back, and why the workflow rules live in one map.
- **Setup note:** Code0 first answered "Not logged in": it drives the Claude Code CLI installed on the machine, which
  had never been signed in. Fixed by running `claude` → `/login` in a terminal, then reopening Code0's provider menu.
- **Prompts:**
  1. "Explain how assertTransition decides whether a user can perform an action, and list every error it can throw."
  2. "Trace what happens when a doctor sends GET /api/requests/:id for a request from another hospital. Which files
     run, in order, and what is returned?"
  3. "Why does getRequestForUser return 404 instead of 403 for records outside the user's scope?"
- **What Code0 produced:**
  1. A correct description of the rule lookup and the three checks (role, current status, same specialty) and a table
     of the four possible errors: a plain `Error` for an unknown action, 403 `FORBIDDEN_ROLE`, 409
     `INVALID_TRANSITION`, 403 `SPECIALTY_MISMATCH`.
  2. A file-by-file trace: `app.js` → prefix-scoped `authenticate` → `validate(idParams)` → `getOne` controller →
     `getRequestForUser` with `scopeFilter` → `ApiError.notFound` → `asyncHandler` → `errorHandler` → 404
     `NOT_FOUND`. It also pointed out that doctors are scoped by `doctor`, not `hospital`, so a doctor gets the same 404
     for a colleague's request at the same hospital.
  3. The anti-enumeration reasoning: a 403 would confirm the record exists, so out-of-scope and missing both return
     404; it contrasted this with `requireRole`'s 403, which reveals nothing about a specific record.
- **What I verified or changed:**
  - Checked every answer against the code and `docs/WALKTHROUGH.md`; answers 2 and 3 matched both.
  - **Caught a false claim in answer 1:** Code0 said `assertTransition` is already called from `routes/index.js` and
    `request.service.js`. A search showed it is not called anywhere yet: the routes only use `requireRole`, and the
    service has the import commented out until Phase 2. Only `availableActions` calls it today.
  - Answer 1 also said "three checks" and then "if all four hold"; the accurate count is one rule lookup plus three
    checks.
  - Confirmed Code0's point that an unknown action throws a plain `Error`, which `errorHandler.js` turns into a 500
    `INTERNAL_ERROR`. Decision: keep it. Action names are hard-coded by the service, never taken from user input, so
    an unknown action is a programming bug, and a 500 is the right signal for it.
- **Outcome:** Understood the request path and the workflow rules well enough to start Phase 1. No code changed.

---

<!-- Copy this block for each new entry
## N. <task>

- **Phase:**
- **Task:**
- **Prompt:**
- **What Code0 produced:**
- **What I verified or changed:**
- **Outcome:**
-->
