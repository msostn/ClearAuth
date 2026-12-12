# Testing

How ClearAuth was tested, what the tests cover, and what they do not.

## Running the tests

```bash
npm test                 # server then client
cd server && npm test    # 109 tests, starts an in-memory MongoDB (no database needed)
cd client && npm test    # 26 tests, jsdom
```

## What the automated tests cover

### Server (Vitest + Supertest + mongodb-memory-server), 109 tests

| File | What it proves |
| --- | --- |
| `auth.test.js` | Login, `/auth/me`, the role guard, and 404 (not 401) for unknown routes. |
| `domain.test.js` | The transition table: right role, right starting status, same specialty for deny; 72-hour and 7-day deadlines. |
| `drafts-and-views.test.js` | Creating and editing drafts (urgency regression, service change, `requestNo` retry, edit race); who can see what in lists; list filters and reviewer queues; what each role sees in a request and its timeline; patients never see drafts, clinical notes or reviewer identity. |
| `workflow.test.js` | Every workflow action: submit (evidence gate, idempotency keys, races), claim races, decisions (specialty, assignment, races), information requests, peer-to-peer, withdraw, and one test that walks the full path and checks one event per transition. |
| `requests.test.js` | Scoping across hospitals, malformed ids, the overdue job, events cannot be edited. |
| `dashboard.test.js` | Every dashboard number from known data, empty hospitals (zeros, not NaN), the Overdue tile matches its list, the doctors table, and the demo seed. |
| `errors.test.js` | Malformed JSON, oversized bodies, NoSQL-injection-shaped input, unknown query parameters, forged/unsigned/expired tokens, deleted users, a token that claims the wrong role, 500s that hide internals, database errors mapped to the standard shape, security headers, and readable validation messages. |
| `hospital-staff.test.js` | Admins add doctors: the new doctor can sign in; a role or hospital in the body is refused; a taken email (any case) gets `409 EMAIL_TAKEN` on the field, also when two admins add it at once; password rules; admins only. |
| `rate-limit.test.js` | The 51st login attempt in 15 minutes gets 429, even with the right password. |

### Client (Vitest + Testing Library), 26 tests

| File | What it proves |
| --- | --- |
| `ActionPanel.test.jsx` | Only server-allowed actions are shown; no decision is preselected; a denial sends reason, criteria and notes; server errors land on the right field; a 409 reloads the page with a notice; withdraw asks first. |
| `NewRequestPage.test.jsx` | Missing evidence is flagged before anything is sent (and announced to screen readers); only the current service's evidence is sent; a failed submit keeps the saved draft and its errors. |
| `AddDoctorForm.test.jsx` | Every field is checked before sending (and announced); the body is trimmed; a taken email lands under the Email field. |
| `AuthContext.test.jsx` | A saved session is restored; a 401 signs out; a 502 keeps the user signed in. |
| `helpers.test.jsx`, `badges.test.jsx` | Deadline wording ("Due in 2d 23h", "Clock paused", "Overdue"), server errors mapped onto form fields. |

### Do the tests actually catch bugs?

A test that passes whatever the code does proves nothing. For the most important guards I removed or broke
the code on purpose, confirmed the test failed, and restored the code:

| Guard | Broken how | Result |
| --- | --- | --- |
| Conditional update in `applyTransition` | Removed `status: request.status` | 4 workflow tests fail |
| Edit-draft race (Code0 log entry 4) | Removed `status: DRAFT` | Test fails (200 instead of 409) |
| `requestNo` collision retry | `attempts = 1` | Test fails |
| Zod 4 urgency regression | Old validator | Test fails |
| Patient P2P redaction | Removed the redaction line | Test fails |
| Readable validation messages | Old validators | All 5 cases fail |
| No preselected decision | Old action panel | Both tests fail |
| Duplicate-key mapping | Disabled the `11000` branch | Test fails |
| Simultaneous add-doctor race | Removed the duplicate-key catch in `createDoctor` | Test fails (generic `DUPLICATE` instead of `EMAIL_TAKEN`) |

## Manual end-to-end run

Run in the browser against seeded demo data (`npm run seed`), during Phases 4 and 5. Every step passed after the
fixes noted.

| Role | Flow | Result |
| --- | --- | --- |
| Doctor | New urgent request: empty submit, then a complete one | Client errors first; then submitted, due in 72 hours |
| Doctor | Submit an incomplete draft from its page | "Add the missing evidence" with each missing item marked |
| Doctor | Withdraw a draft | Asks to confirm; closed; timeline updated |
| Doctor | Answer an information request | Back in the unclaimed queue, deadline restarted, reviewer cleared |
| Doctor | Request a peer-to-peer review on a denial | Empty reason refused with a readable message (**bug 11**); then sent |
| Doctor | Appeal a denial upheld after P2P | Asks to confirm; "Appeal filed" |
| Reviewer | Queue defaults to own specialty, overdue first; claim | Correct order; claimed request opens |
| Reviewer | Deny with nothing filled in, then properly | Messages next to each field; decision and timeline updated |
| Reviewer | Record a P2P outcome | Nothing preselected (**bug 13**); overturn approves the request |
| Hospital admin | Dashboard numbers; Overdue tile → list | Numbers match the seed; tile and list agree (**bug 7**) |
| Patient | List and detail | Plain language; no evidence, notes, deadline after a decision, or reviewer names (**bug 10**) |
| Hospital admin | Add a doctor: empty form, a taken email in other letter case, then a new one; sign in as them | Field errors; taken email flagged on its field; doctor listed and can sign in (**bug 14** found here) |
| Any | API stopped while the app is open | "Cannot reach the server" with Try again; still signed in (**bug 9**) |

Not tested manually: screen readers (only checked through accessible names and `role="alert"` in tests),
mobile layouts, and browsers other than Chromium.

## Known limitations

These are deliberate trade-offs for a 72-hour build, not oversights. Each one is small to fix.

- **Creating a request and writing its first event are two writes, not a transaction.** If the server stops
  between them, a draft exists with no "Draft created" event. Transactions need a MongoDB replica set, which the
  in-memory test database and a default local install do not have.
- **Sending `evidence` on an edit replaces the whole list.** The form always sends every item, so the app is
  safe; another API client must do the same. A test documents this.
- **Lists use page numbers (`skip`), not cursors.** Fine for thousands of requests; slow for millions.
- **Idempotency keys are kept after the doctor answers an information request**, so a late retry of the
  original submit returns the request instead of failing. Explained in Code0 log entry 7.
- **The login rate limit is per server process.** Several server instances would each allow 50 attempts.
- **Answering an information request restarts the full deadline**, rather than resuming the paused clock.
- **Screens refresh when you act or reload**, not live.
