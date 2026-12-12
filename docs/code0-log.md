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
| 2 | 1 | Review the request service | Debugging / code review | 3 real issues fixed, 3 recorded as known limitations |
| 3 | 1 | Explain a bug that tests could not catch | Database integration | Explanation confirmed; the line is now documented |
| 4 | 1 | Find and fill a test gap | Testing | Race-condition test added; proved it fails without the guard |
| 5 | 2 | Explain the concurrency guard in `applyTransition` | Application understanding | Explanation correct; confirmed with a mutation test |
| 6 | 2 | Explain the Zod 4 urgency bug | Debugging | Cause correct; caught a false claim about Zod 3 and an out-of-date code quote |
| 7 | 2 | Review submit for idempotency edge cases | Testing / code review | Finding accurate; rejected the proposed fix and locked the behaviour with a test |
| 8 | 4 | Explain how the action panel picks buttons and handles a 409 | Application understanding | Accurate; its one flag judged correct but needing no change |
| 9 | 4 | Explain why hints sit outside a `<label>` | Component development | Accurate; found a gap it missed and fixed it |
| 10 | 5 | Find error cases `errors.test.js` misses | Testing | Half right: 2 of 4 gaps were already tested elsewhere; 2 real gaps closed, dead code removed |
| 11 | 5 | Explain why the rate-limit test has its own file | Testing | Accurate, and it corrected its own earlier wrong claim |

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

## 2. Review the request service for bugs and security problems

- **Phase:** 1 — request listing, drafts and role-based views
- **Task:** Get a second opinion on the Phase 1 service code before building the workflow on top of it.
- **Prompt:** "Review `server/src/services/request.service.js` (listRequests, createDraft, updateDraft, toView). Find
  bugs, missing edge cases and security problems."
- **What Code0 produced:** Six findings, plus a list of things it checked and found fine:
  1. Hospital admins could open other doctors' unsubmitted drafts (their scope had no `submittedAt` condition,
     unlike reviewers and patients).
  2. `createDraft` / `updateDraft` crash with a 500 if `getService` returns `null` for an unknown service code.
  3. Creating a request and writing its audit event are two separate writes, so a crash between them leaves a
     request with no `create` event.
  4. `requestNo` collisions are not retried; the doctor would get a confusing 409 `DUPLICATE`.
  5. A PATCH with `evidence` replaces the whole list instead of merging.
  6. Skip/limit pagination slows down on very large collections.
- **What I verified or changed:**
  - Checked each finding against the code; all six describe the code accurately.
  - **Fixed #1:** admins now see a request only once it is submitted, the same rule we chose for patients. Updated the
    scoping test.
  - **Fixed #2:** added `serviceOrThrow`, which returns 400 `UNKNOWN_SERVICE`. The route validator already blocks
    unknown codes, so this only protects direct callers such as the seed script.
  - **Fixed #4:** checked the maths first. `requestNo` has 16.7M values; by the birthday bound a collision is
    expected after roughly 10,000 requests, so this is real, not theoretical. Added a retry (up to 3 attempts) that
    only retries on a duplicate `requestNo`, and a test that forces a collision. Confirmed the test fails when
    retries are disabled.
  - **Kept #3 as a known limitation:** a real fix needs a MongoDB transaction, which needs a replica set; the local
    install is a single server. Recorded for the README.
  - **Kept #5 by design:** the edit form (Phase 4) will always send the full evidence list, so replace is the intended contract.
    Recorded in the API notes.
  - **Kept #6:** fine at demo scale; recorded as a known limitation.
- **Outcome:** Three fixes and two new tests. Three items moved to the README's known limitations.

## 3. Explain why the tests passed while the real server failed

- **Phase:** 1
- **Task:** Understand the bug found during the manual test: listing requests returned 500 on the real server
  ("Schema hasn't been registered for model Hospital") while every test passed.
- **Prompt:** "Why do the tests pass but the real server fails without `require('../models/Hospital')` in
  request.service.js?"
- **What Code0 produced:** `ref: 'Hospital'` is only a name looked up at populate time. The model is registered only
  when `models/Hospital.js` is required. The test helper `tests/helpers/factories.js` requires it, so every test run
  registers it by accident; nothing in the server's own `app → routes → controllers → services` chain did.
- **What I verified or changed:** Searched for every `require` of `models/Hospital`. The only two are
  `scripts/seed.js` and the line in `request.service.js`, as Code0 said. Its explanation matches what I saw: the
  error appeared on the first populate, not at start-up.
- **Outcome:** Explanation confirmed. The `require` line carries a comment saying why it must stay. Lesson for the
  README: passing tests did not prove the server worked; the manual run caught it.

## 4. Find a missing test and add it

- **Phase:** 1
- **Task:** Find gaps in `server/tests/drafts-and-views.test.js` and close the most important one.
- **Prompt:** "Which cases in `server/tests/drafts-and-views.test.js` are missing?" Pick one real gap and we'll add it
  together.
- **What Code0 produced:** Five gaps. It picked the most important: nothing tested the guard in `updateDraft` that
  returns 409 `STATUS_CONFLICT` when the draft is submitted between the read and the write. It wrote a test that
  spies on `PriorAuthRequest.findOne` so the read returns the draft while the stored copy becomes `SUBMITTED`.
- **What I verified or changed:**
  - Code0's first version used `jest.spyOn`, but this project uses Vitest. Running it with `npx jest` timed out. Code0
    noticed and switched to `vi.spyOn`.
  - Code0 temporarily removed the `status: DRAFT` condition from the update to prove the test fails without it, then
    restored it. Checked with `git diff` that the service file was back to its original state and the test file was
    the only change.
  - Repeated the check myself: without the condition the test fails (200 instead of 409); with it, it passes.
- **Outcome:** One new test proving the concurrency guard works. The other four gaps (changing the patient on a draft,
  evidence replace, the status/overdue/specialty/p2p list filters, and the patient view's `p2p` field) are listed for
  Phase 5.

## 5. Explain how two reviewers are stopped from deciding the same request

- **Phase:** 2 — workflow actions
- **Task:** Make sure I can explain the most important safety rule in the workflow code.
- **Prompt:** "Explain how applyTransition in request.service.js stops two reviewers from both deciding the same
  request. What would go wrong without `status: request.status` in the update filter?"
- **What Code0 produced:** `assertTransition` checks a copy of the request that can go out of date between the read
  and the write. The real guarantee is the conditional `findOneAndUpdate`: MongoDB applies it atomically to one
  document, so only one of two simultaneous writes still finds the old status; the other gets `null`, which becomes
  409 `STATUS_CONFLICT`. Without the status condition both writes succeed, the last one silently wins, the first
  caller is told something that is no longer true, and the timeline records two decisions from the same state. The
  same applies to two reviewers claiming at once.
- **What I verified or changed:** Read `applyTransition` and `decide` alongside the answer; the description matches
  the code. Ran the check Code0 described: with the status condition removed, 4 tests in `workflow.test.js` fail
  (simultaneous submit, claim and decision, and the forced conflict); with it restored, all pass.
- **Outcome:** Explanation accepted with no changes. I can now explain why the safety comes from the conditional
  write, not from `assertTransition`.

## 6. Explain why draft edits reset urgency

- **Phase:** 2
- **Task:** Understand bug 6 in `docs/bug-log.md`: editing a draft turned urgent requests into standard ones.
- **Prompt:** "Why did `createRequestBody.partial()` reset urgency to 'standard' on draft edits in Zod 4?"
- **What Code0 produced:** It reproduced the behaviour with the installed Zod 4.6.7: `.partial()` makes each field
  optional but keeps its `.default()`, so a PATCH without `urgency` was parsed as `urgency: 'standard'`, and the
  `validate` middleware replaces `req.body` with the parsed result. It proposed a fix using `.extend()`.
- **What I verified or changed:**
  - The cause is correct and matches what we found.
  - **Caught a false claim:** Code0 said this "isn't a v4 regression… it's how default+partial have always composed
    in Zod". Zod's own migration guide (zod.dev/v4/changelog, "defaults applied within optional fields") shows that
    Zod 3 left a missing optional key absent and Zod 4 fills in the default. It is a Zod 4 change, which is why our
    upgrade from Zod 3 created the bug.
  - **Caught an out-of-date answer:** Code0 quoted `createRequestBody.partial()` as the current code and offered
    to apply a fix, but that line had already been replaced in commit `d04b125` with a separate field list.
    Checked the file to confirm; its fix was not needed.
- **Outcome:** No code change. Lesson: check the AI is reading the current file, and check claims about library
  versions against the library's documentation.

## 7. Review submit for idempotency edge cases

- **Phase:** 2
- **Task:** Look for gaps in how `submit` handles retries with an `Idempotency-Key`.
- **Prompt:** "Review the submit function in request.service.js for idempotency edge cases."
- **What Code0 produced:** It tested the cases with a temporary test file, which it deleted afterwards. It confirmed
  sequential retries, simultaneous retries and key reuse across requests all behave correctly. It retracted
  one suspicion itself: Node strips spaces around header values, so padded keys are not a problem. It found one gap:
  the key is never cleared, so a late retry of the original submit after an information-request cycle returns
  200 with the request's current state. It proposed clearing the key in `respond`.
- **What I verified or changed:**
  - Confirmed with `git status` that the temporary test file was gone and nothing else changed.
  - Confirmed the finding: `respond` never clears `idempotencyKey`.
  - **Rejected the fix:** with the key cleared, the same late retry would get 409 "Cannot submit a request that
    is SUBMITTED", telling the client its submit failed when it had succeeded. Returning 200 is the honest answer,
    because that submit did happen. Retries arrive within seconds; an information-request cycle takes days.
  - Wrote the reason as a comment in `submit` and added a test that runs the full cycle and checks that the late
    retry gets 200 and that there is still exactly one submit event.
- **Outcome:** Behaviour kept on purpose, documented and locked in by a test.

## 8. Explain how the action panel decides what to show and handles a 409

- **Phase:** 4 — React screens
- **Task:** Make sure I can explain the most important client component.
- **Prompt:** "Review client/src/components/ActionPanel.jsx: how does it decide which buttons to show, and what
  happens on a 409?"
- **What Code0 produced:** The panel does no business logic: `can(name)` only checks the server's
  `request.availableActions`, which already includes role, status, specialty and assignment. On
  `STATUS_CONFLICT` or `INVALID_TRANSITION` it calls `onDone(null, notice)`; the page shows the notice and bumps
  `version`, which reloads the request and remounts the panel. That is why the notice lives in the page, not the
  panel. Other errors stay inline and keep the user's typing. It flagged that the third 409,
  `IDEMPOTENCY_KEY_REUSED`, is not in the reload list.
- **What I verified or changed:**
  - Checked every line it cited (`can` and `nothing` at 229-230, the 409 list at 38, `onDone` and the panel
    `key` in `RequestDetailPage.jsx` at 42 and 170); all match.
  - **Judged the flag correct but not worth a change:** a reused key is a client bug, not a stale page, so
    reloading would not fix it; the inline message is the right handling. It also cannot happen today, because
    the key is a fresh random UUID for each panel. Code0 reached the same conclusion about reachability.
- **Outcome:** Explanation accepted; no code change.

## 9. Explain why hint text must sit outside a `<label>`

- **Phase:** 4
- **Task:** Understand bug 8 in `docs/bug-log.md` (hints inside labels) well enough to explain it.
- **Prompt:** "Why must hint text sit outside a `<label>`?"
- **What Code0 produced:** Label content becomes the field's accessible name; `aria-describedby` gives a separate
  description that screen readers read after the name. A label is also a click target, and an error inside it
  would change the field's name every time validation changes.
- **What I verified or changed:**
  - Checked the explanation against `Field` in `ui.jsx` and bug 8; it is correct.
  - **Found a gap Code0 did not mention:** `aria-describedby` is read when a field gets focus, not when an error
    appears. Server errors were announced through the form's `role="alert"` banner, but the form's own check
    before submitting showed field errors with no banner, so a screen-reader user heard nothing. The form now
    also shows "Fix the N highlighted fields before continuing." in the alert banner, and the form test checks it.
- **Outcome:** Explanation accepted; one accessibility fix and a test assertion added.

## 10. Find error cases the error-handling tests miss

- **Phase:** 5 — testing
- **Task:** Check the new `server/tests/errors.test.js` for missing cases.
- **Prompt:** "Review server/tests/errors.test.js: are there error cases it misses?"
- **What Code0 produced:** Four gaps: a malformed `:id`, the unknown-route 404, the duplicate-key → 409
  `DUPLICATE` mapping, and the Mongoose `ValidationError` → 400 mapping. It noted that `ApiError.notImplemented`
  is now dead code. It also wrote a temporary test (I approved the file) to see what the rate limiter really
  returns, found its guess that the limiter broke the error shape was wrong, and deleted the file.
- **What I verified or changed:**
  - **Two of the four gaps were wrong.** The malformed id is tested in `requests.test.js:54` and the unknown
    route in `auth.test.js:75`. Code0 looked only inside `errors.test.js` for the first, and read
    `auth.test.js` but still missed the second.
  - **Two were real**, plus a third it rated low: the duplicate-key, Mongoose-validation and cast-error branches
    of the error middleware had no test. No route reaches them today, so a test forces each error through a
    mocked service and checks the exact response. Breaking the duplicate-key mapping makes its test fail.
  - Checked that `notImplemented` has no callers, and removed it.
  - Checked that the temporary test file is gone (`ls server/tests`, `git status`).
- **Outcome:** 3 new tests, one dead helper removed. A reminder that "not in this file" is not the same as
  "not tested".

## 11. Explain why the rate-limit test is in its own file

- **Phase:** 5
- **Task:** Understand bug 12 and the test that guards it.
- **Prompt:** "Why is the rate-limit test in its own file?"
- **What Code0 produced:** The limiter is created once when the routes module loads, so its counter is shared
  by every test in a file. Vitest loads modules fresh for each test file. `errors.test.js` already sends two
  logins (bad JSON, injection attempt), which would use up part of the 50-attempt budget. In its own file the
  count starts at zero. It also admitted that its previous answer had wrongly said the limiter was untested,
  because it never searched for this file.
- **What I verified or changed:** Checked against `routes/index.js` and both test files; correct. I hit exactly
  this while writing the test: inside `errors.test.js` the 50th attempt already got 429.
- **Outcome:** Explanation accepted; no change.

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
