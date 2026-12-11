# ClearAuth code walkthrough

A guided tour of the codebase: what each layer does, one request traced end to end, the design decisions behind it,
and self-check questions. Read it with the code open side by side.

## 1. The big picture

```
Browser (React)                         Server (Express)                                   MongoDB
───────────────                         ────────────────                                   ───────
pages/  ──► api/index.js ──► axios ──►  routes/index.js
                 (client.js adds         │  authenticate + requireRole   (middleware/auth.js)
                  the token,             │  validate(zod schema)         (middleware/validate.js)
                  normalises errors)     ▼
                                        controllers/  thin: read req, call service, send res
                                         ▼
                                        services/     business logic
                                         │  uses domain/  (pure rules: transitions, deadlines, catalog)
                                         ▼
                                        models/       Mongoose schemas + indexes   ──────────►  collections
                                         ▲
                       any thrown error ─┴─► middleware/errorHandler.js ─► { error: { code, message, details } }
```

Each layer only talks to the one below it. That is what makes the code testable: `domain/` has no database or HTTP
at all, so its rules are unit-tested in milliseconds (`server/tests/domain.test.js`).

## 2. Reading order

Read in this order; each file builds on the ones before it.

| # | File | What to notice |
| --- | --- | --- |
| 1 | `server/src/domain/constants.js` | Every enum (roles, statuses, specialties) lives here once. Models, validators and rules all import it, so a status name can never be misspelled in one place. |
| 2 | `server/src/domain/serviceCatalog.js` | Static data, not a collection: it changes with policy, not with user activity. `requiredEvidence` drives the submit check. |
| 3 | `server/src/domain/transitions.js` | **The heart of the app.** The workflow is data: each action lists allowed `from` statuses, the `to` status, the role, and whether the same specialty is required. `assertTransition` throws the right error; `availableActions` tells the UI which buttons to show. |
| 4 | `server/src/domain/deadlines.js` | 72 hours urgent, 7 days standard (CMS-0057-F). Pure functions. |
| 5 | `server/src/models/*.js` | Schemas plus indexes. Note `passwordHash` has `select: false`; `Event` blocks every update hook (append-only); `PriorAuthRequest` has an index for each main query. |
| 6 | `server/src/utils/ApiError.js`, `asyncHandler.js` | Known errors carry status + code. `asyncHandler` forwards rejected promises to Express, which Express 4 does not do by itself. |
| 7 | `server/src/middleware/` | `auth.js` (JWT → `req.user`, role guard), `validate.js` (zod → 400 with field list), `errorHandler.js` (one response shape for every error). |
| 8 | `server/src/validators/` | One zod schema per route body or query. `decisionBody` is a discriminated union: deny needs reason, criteria and notes; approve does not. |
| 9 | `server/src/routes/index.js` | The whole API on one screen: path → role guard → validation → controller. |
| 10 | `server/src/controllers/` | Deliberately thin. |
| 11 | `server/src/services/request.service.js` | `scopeFilter` and `getRequestForUser` work; the rest are Phase 1–2 TODOs with the rules written above each. |
| 12 | `server/src/app.js` vs `server.js` | `app.js` builds the app without listening or connecting, so tests can import it. `server.js` connects, starts the cron job, listens, and shuts down cleanly. |
| 13 | `server/tests/helpers/` | In-memory MongoDB and small factories: each test creates only the users it needs. |
| 14 | `client/src/api/client.js`, `api/index.js` | One axios instance; the token is added automatically; every error becomes an `ApiClientError` with the server's `code`. |
| 15 | `client/src/context/AuthContext.jsx` | Holds the logged-in user, restores the session from a saved token, logs out on any 401. |
| 16 | `client/src/App.jsx`, `components/ProtectedRoute.jsx` | Routes nested by role. The UI guard is for convenience; the server enforces the same rules. |

## 3. One request traced end to end: logging in

1. **`LoginPage.jsx`** — clicking a demo button calls `signIn(email, password)`.
2. **`AuthContext.login`** → **`api.login`** → `http.post('/auth/login')`. The axios base URL is `/api`.
3. **Vite dev server** forwards `/api/*` to `http://localhost:5000` (`vite.config.js` proxy), so there is no CORS
   problem in development and no hard-coded API URL.
4. **`app.js`** — `helmet` adds security headers, `cors` allows the client origin, `express.json` parses the body
   (max 100 KB).
5. **`routes/index.js`** — `loginLimiter` (50 tries per 15 minutes) → `validate({ body: loginBody })` (email format,
   password present; on failure → 400 `VALIDATION_ERROR` with the field list) → `auth.login`.
6. **`auth.service.login`** — finds the user *with* `+passwordHash`, compares with bcrypt. A wrong email and a wrong
   password give the same 401 `INVALID_CREDENTIALS`, so attackers cannot discover which emails exist.
7. A JWT is signed with `{ sub: userId, role }`, valid for `JWT_EXPIRES_IN` (8 h).
8. Back in the browser, the token is saved, `user` is set, and the router sends the user to their role's home page
   (`ROLE_HOME`).

## 4. A protected request: opening a request someone else owns

`GET /api/requests/<id>` from a doctor at another hospital:

1. **`authenticate`** reads `Authorization: Bearer <token>`, verifies it, and re-loads the user from MongoDB (so a
   deleted user's old token stops working).
2. **`validate({ params: idParams })`** — a malformed id is a 400 here, before any query runs.
3. **`getRequestForUser`** runs `findOne({ _id: id, ...scopeFilter(user) })`. For a doctor the filter adds
   `{ doctor: user._id }`, so the query simply finds nothing.
4. It throws `ApiError.notFound()` → **404**, the same answer as for an id that does not exist. The API never
   confirms that someone else's record exists. (A 403 would leak that.)
5. **`errorHandler`** writes `{ "error": { "code": "NOT_FOUND", "message": "Request not found" } }`.
6. In the browser the axios interceptor turns that into an `ApiClientError` with `status: 404, code: 'NOT_FOUND'`.
   On a **401** instead, it also clears the token and fires `auth:expired`, which logs the user out.

## 5. What Phase 2 adds: a reviewer's decision

`POST /api/requests/<id>/decision` with `{ "outcome": "deny", ... }`:

```
requireRole(reviewer) → validate(decisionBody) → controller.decide → service.decide
   → assertTransition('deny', request, user)      403 wrong role · 409 wrong status · 403 wrong specialty
   → findOneAndUpdate({ _id, status: 'IN_REVIEW', assignedReviewer: me }, { $set: { status: 'DENIED', decision } })
        returns null if another request changed it first → 409 STATUS_CONFLICT
   → recordEvent({ action: 'deny', from: 'IN_REVIEW', to: 'DENIED' })
```

The conditional update is what makes two simultaneous decisions safe: MongoDB applies a single-document update
atomically, so only one of them can still match `status: 'IN_REVIEW'`.

## 6. Design decisions to be able to defend

| Decision | Why |
| --- | --- |
| Workflow as a transitions map | One place to read and test every rule; anything not listed is rejected. Adding a status is a one-line change. |
| 404, not 403, for out-of-scope records | Does not reveal that a record exists. |
| Atomic conditional update instead of locks or transactions | A single-document update is atomic in MongoDB; transactions need a replica set and are heavier than needed. |
| Idempotency key on submit | A retried submit (double-click, network retry) returns the same result instead of an error or a duplicate. |
| Append-only `Event` collection | Grows without limit, so it is not embedded; never edited, so the timeline can be trusted. |
| Embedded `decision`, `p2p`, `evidence` | Always read with the request, bounded in size. |
| Static service catalog | Policy data, not user data; no queries needed. |
| zod validation at the edge | Bad input never reaches the service layer; errors list every bad field at once. |
| `app.js` separate from `server.js` | Tests import the app without a port or a real database. |
| Vitest for both halves | The MongoDB 7 driver fails its handshake inside Jest's sandbox; Vitest runs it normally (see commit `8a1595c`). |

## 7. Self-check questions

<details><summary>1. A patient calls POST /api/requests/:id/submit. Which line stops them, and with what status?</summary>

`requireRole(DOCTOR)` in `routes/index.js` → 403 `FORBIDDEN_ROLE`. If it were missing, `assertTransition` would also
reject it, because `submit` requires the doctor role.
</details>

<details><summary>2. Why does a malformed id return 400, but a valid id for someone else's request returns 404?</summary>

The first fails validation before any query (`idParams`). The second is a valid query scoped by `scopeFilter` that
finds nothing, and the API deliberately answers as if it does not exist.
</details>

<details><summary>3. A cardiology reviewer opens an orthopedics request in review. What can they do?</summary>

Approve or request more info. Deny and P2P outcomes require the same specialty (`sameSpecialty: true`), so
`assertTransition` throws 403 `SPECIALTY_MISMATCH`.
</details>

<details><summary>4. Why is `passwordHash` never in an API response?</summary>

`select: false` keeps it out of queries unless asked for with `+passwordHash`, and the `toJSON` transform deletes it
even when it was loaded (as in login).
</details>

<details><summary>5. What marks a request overdue, and how often?</summary>

`jobs/overdue.job.js` runs every 15 minutes and sets `overdue: true` on requests in SUBMITTED or IN_REVIEW whose
`dueAt` has passed. It is one `updateMany`, safe to run repeatedly.
</details>

<details><summary>6. What happens in the browser when a token expires mid-session?</summary>

The next API call returns 401; the axios interceptor clears the token and fires `auth:expired`; `AuthContext` sets
`user` to null; `ProtectedRoute` redirects to `/login`.
</details>
