# ClearAuth

Prior authorization (PA) and peer-to-peer (P2P) review for US Medicare Advantage and Medicaid plans as one tracked workflow shared by doctors, hospital admins, plan reviewers and patients.

> Built for the Frigga Cloud Labs Software Developer Intern assessment. Simulation with fictional data only; not HIPAA compliant.

## The problem

Before many treatments, a doctor must ask the patient's health plan for approval: **prior authorization**.
Physicians complete about **39 of these requests a week**, and they and their staff spend about **13 hours a week**
on them ([AMA 2024 survey](https://www.ama-assn.org/system/files/prior-authorization-survey.pdf)). In 2024,
Medicare Advantage plans made **nearly 53 million** prior authorization decisions and denied **7.7%**. Only
**11.5%** of denials were appealed, but **80.7%** of appeals were partly or fully overturned
([KFF](https://www.kff.org/medicare/issue-brief/medicare-advantage-insurers-made-nearly-53-million-prior-authorization-determinations-in-2024/)).
Since January 2026, CMS rule CMS-0057-F requires Medicare Advantage and Medicaid plans to decide within
**72 hours for urgent** and **7 calendar days for standard** requests
([CMS](https://www.cms.gov/initiatives/burden-reduction/overview/interoperability/frequently-asked-questions/improving-prior-authorization-processes)).

Today this runs on fax, phone and portals that do not talk to each other. ClearAuth puts the whole process in one
place: the doctor submits a complete request, the plan reviewer decides against the deadline, a denied doctor can
ask for a peer-to-peer call with a reviewer of the same specialty, the hospital sees where requests are stuck,
and the patient can follow their own request in plain language.

## Features

| Role | What they can do |
| --- | --- |
| **Doctor** | Create a request from a service catalog that lists the evidence the plan expects; save drafts; submit (blocked until every evidence item and the justification are filled in); answer information requests; ask for a peer-to-peer review after a denial; appeal; withdraw. |
| **Plan reviewer** | Work a queue filtered to their specialty, overdue first; claim a request; approve, ask for more information, or deny with a reason, the criteria used and an explanation; record the outcome of a peer-to-peer call. |
| **Hospital admin** | Dashboard of open, overdue and due-soon requests, approval rate, time to decision, denial reasons and peer-to-peer results; tables by specialty and by doctor; a filterable list of every submitted request. |
| **Patient** | See their own requests with plain-language status and next step; no clinical notes, reviewer names or internal codes. |

Rules the server enforces, whatever the client sends:

- **Deadlines:** 72 hours for urgent, 7 days for standard. The clock stops while the plan waits for the doctor and
  starts again when they answer. A job flags overdue requests every 15 minutes.
- **Same specialty:** only a reviewer of the request's specialty can deny it or decide a peer-to-peer call.
- **One decision:** two reviewers clicking at once get one decision and one `409`, never two decisions.
- **Safe retries:** submit accepts an `Idempotency-Key`, so a retried click submits once.
- **Audit trail:** every change writes one event to a timeline that cannot be edited.
- **Privacy by role:** each role gets its own view of a request; patients never see drafts.

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 18, Vite 8, React Router 7, Tailwind CSS 4, Axios |
| Backend | Node.js, Express, Zod 4 validation, JWT auth, node-cron |
| Database | MongoDB with Mongoose 9 |
| Testing | Vitest, Supertest, mongodb-memory-server, Testing Library |

## Architecture

```
client (React)  ──/api──▶  Express routes ─▶ validate (zod) ─▶ controllers ─▶ services ─▶ Mongoose models ─▶ MongoDB
                                  │                                      │
                           authenticate + requireRole        domain/ (transitions, deadlines, catalog)
```

```
server/src
  config/       env validation, DB connection
  domain/       constants, service catalog, workflow transitions, deadlines (pure logic)
  models/       User, Hospital, PriorAuthRequest, Event (append-only)
  validators/   zod schemas per route
  middleware/   auth, validate, error handler
  services/     business logic (request, auth, event, dashboard)
  controllers/  thin HTTP layer
  routes/       all /api routes in one file
  jobs/         overdue cron job
client/src
  api/          axios client + one function per endpoint
  context/      AuthContext
  hooks/        useApi (loading, errors, reload)
  components/   layout, route guard, ActionPanel (next step), Timeline, RequestTable, ui kit
  utils/        server errors → form field errors
  pages/        shared request page + one folder per role
```

## Setup

Requirements: Node.js 20+, and MongoDB (local, or a free MongoDB Atlas cluster).

```bash
npm run install:all
cp server/.env.example server/.env   # then set MONGODB_URI and JWT_SECRET
npm run seed                          # demo hospital + users
npm run dev                           # API on :5000, web on :5173
```

Open http://localhost:5173 and use a demo account button on the login page.

## Tests

```bash
npm test            # server then client, both on Vitest
```

The server tests start an in-memory MongoDB, so no database is needed to run them. 103 server and 23 client
tests; [docs/testing.md](docs/testing.md) lists what they cover, the manual end-to-end run, and which tests were
checked by breaking the code on purpose.

## Screenshots

Demo data from `npm run seed`, captured at 1440×900.

**Doctor: their requests.** Overdue rows are marked with an icon, not just colour; "Action needed" shows what is waiting on them.
![Doctor's request list](docs/screenshots/02-doctor-requests.png)

**Doctor: new request.** Choosing a service lists the evidence that plan expects.
![New request form](docs/screenshots/03-new-request.png)

**Reviewer: queue.** Their own specialty by default, overdue first.
![Review queue](docs/screenshots/04-reviewer-queue.png)

**Reviewer: deciding.** Nothing is preselected; a denial needs a reason, the criteria used, and an explanation.
![Reviewer decision](docs/screenshots/05-reviewer-decision.png)

**A denied request in peer-to-peer review**, with its full timeline.
![Request in peer-to-peer review](docs/screenshots/06-request-detail-p2p.png)

**Hospital admin: dashboard.**
![Hospital dashboard](docs/screenshots/07-admin-dashboard.png)

**Patient: plain-language status.**
![Patient view](docs/screenshots/08-patient-authorizations.png)

## AI development experience (Code0)

### How I used AI

- **Code0 (VS Code extension)** for understanding, review and testing: tracing how a request moves through the
  code, reviewing services for bugs, explaining failures, and finding missing tests. Every answer was checked
  against the code, the tests or the library's documentation before I acted on it.
- **Claude Code** as a pair programmer for implementation, phase by phase, with a test run and a check in the
  browser after each phase.
- **What I did not delegate:** deciding what the workflow should be, accepting or rejecting each suggestion, and
  checking each claim. Several AI answers were wrong (below); several suggested fixes were rejected.

**How I checked AI output:** read the code it cited; ran the tests; for important tests, broke the code on
purpose to make sure the test fails ([docs/testing.md](docs/testing.md#do-the-tests-actually-catch-bugs)); checked
library claims against official docs; used `git status`/`git diff` after any AI edit.

All 11 Code0 tasks are in [docs/code0-log.md](docs/code0-log.md), and every bug found is in
[docs/bug-log.md](docs/bug-log.md). Five of them:

### 1. Understand the request flow (Phase 0)

- **Asked:** how `assertTransition` decides whether a user may act, and what happens when a doctor opens another
  hospital's request.
- **Code0:** a correct file-by-file trace ending in `404`, and the reason: a `403` would confirm the record exists.
- **Checked:** every step against the code. **Caught a false claim**: it said `assertTransition` was already called
  from the routes and service; a search showed it was not called anywhere yet.
- **Outcome:** understood the request path before building on it. No code changed.

### 2. Add a missing test, and prove it works (Phase 1)

- **Asked:** which cases the draft tests miss.
- **Code0:** five gaps; it wrote a test for the most important one: a draft submitted while someone is editing it
  must return `409`, not be overwritten.
- **Checked:** its first version used Jest in a Vitest project and failed; it fixed that. I removed the guard the
  test protects and confirmed the test fails, then restored it and checked with `git diff`.
- **Outcome:** a race-condition test that is known to catch the bug. The other four gaps were closed in Phase 5.

### 3. Explain the Zod 4 urgency bug (Phase 2)

- **Asked:** why editing a draft turned urgent requests into standard ones.
- **Code0:** correct cause: in Zod 4, `.partial()` keeps a field's default, so a missing `urgency` became
  `'standard'`.
- **Checked:** **caught two errors.** It said this "isn't a v4 regression", but Zod's migration guide shows Zod 3
  behaved differently, which is exactly why the upgrade caused it. It also quoted code that had already been
  replaced, and offered a fix that was no longer needed.
- **Outcome:** no change needed; lesson: make sure the AI is reading the current file.

### 4. Review submit for retry edge cases (Phase 2)

- **Asked:** for idempotency edge cases in `submit`.
- **Code0:** tested the cases with a temporary test file, then deleted it; found that a retry arriving after an
  information-request cycle returns `200`. It proposed clearing the key.
- **Checked:** the finding was accurate. **Rejected the fix:** clearing the key would make that late retry return
  `409`, telling the client a submit that succeeded had failed.
- **Outcome:** behaviour kept on purpose, explained in a code comment, and locked in by a test.

### 5. Find gaps in the error-handling tests (Phase 5)

- **Asked:** which error cases `errors.test.js` misses.
- **Code0:** four gaps, plus a note that one helper was now dead code.
- **Checked:** **two of the four were already tested** in other files (`requests.test.js`, `auth.test.js`); it
  had only looked in one file. The other two were real.
- **Outcome:** three new tests for the error middleware's database mappings, one dead helper removed.

## Known limitations

- Simulation with fictional data; not HIPAA compliant.
- No real payer connection (X12 278 / FHIR Da Vinci PAS are future work).
- Evidence is text notes, not file uploads.
- Screens refresh when you act or reload, not live.
- P2P outcome is recorded after the call; there is no scheduling.
- Answering an info request restarts the deadline clock (simplification).
- Creating a request and its first audit event are not one transaction (needs a replica set).
- Sending `evidence` on an edit replaces the whole list; lists page with `skip`, not cursors.
- The login rate limit counts per server process.

Details and reasons: [docs/testing.md](docs/testing.md#known-limitations).
