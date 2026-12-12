# ClearAuth

Prior authorization (PA) and peer-to-peer (P2P) review for US Medicare Advantage and Medicaid plans as one tracked workflow shared by doctors, hospital admins, plan reviewers and patients.

> Built for the Frigga Cloud Labs Software Developer Intern assessment. Simulation with fictional data only; not HIPAA compliant.

<!-- TODO: one-paragraph problem statement with the key numbers (AMA, KFF, CMS-0057-F) and links -->

## Features

<!-- TODO: fill from the PRD feature table once built -->

- Evidence checklist that blocks incomplete submissions
- 72-hour / 7-day decision deadlines with an overdue job
- Same-specialty rule for denials and P2P outcomes
- Idempotent submit and race-safe reviewer decisions
- Append-only audit timeline visible to every role
- Plain-language patient view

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
  components/   layout, route guard, StatusBadge, DeadlineChip
  pages/        one folder per role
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

<!-- TODO: screenshots or a GIF of: submit → request info → deny → P2P → approved -->

## AI development experience (Code0)

<!-- TODO: how you used Code0 overall, then 3–5 entries:
### 1. <task>
- What I asked:
- What Code0 produced:
- What I verified or changed myself:
- Outcome:
-->

## Known limitations

- Simulation with fictional data; not HIPAA compliant.
- No real payer connection (X12 278 / FHIR Da Vinci PAS are future work).
- Evidence is text notes, not file uploads.
- Screens refresh on a timer, not with live sockets.
- P2P outcome is recorded after the call; there is no scheduling.
- Answering an info request restarts the deadline clock (simplification).
- Creating a request and its first audit event are not one transaction (needs a replica set).
- Sending `evidence` on an edit replaces the whole list; lists page with `skip`, not cursors.
- The login rate limit counts per server process.

Details and reasons: [docs/testing.md](docs/testing.md#known-limitations).
