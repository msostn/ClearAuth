# Bug log

Bugs found while building ClearAuth: how each showed up, the cause, the fix, and the test that now guards it.
The README's "Testing and debugging" section summarises this file.

| # | Phase | Bug | Found by | Guarded by |
| --- | --- | --- | --- | --- |
| 1 | 0 | Unknown `/api` routes returned 401 instead of 404 | API test | `auth.test.js` (unknown route returns 404) |
| 2 | 0 | MongoDB driver failed inside Jest after the dependency upgrade | Test run | Moved the server tests to Vitest |
| 3 | 1 | Listing requests returned 500 on the real server while every test passed | Manual smoke test | Comment on the `require` line; Code0 log entry 3 |
| 4 | 1 | Hospital admins could open other doctors' unsubmitted drafts | Code0 review | `drafts-and-views.test.js` (scoping test) |
| 5 | 1 | A random `requestNo` collision would return a confusing 409 | Code0 review | `drafts-and-views.test.js` (collision retry) |
| 6 | 2 | Editing a draft silently reset an urgent request to standard | Manual smoke test | `drafts-and-views.test.js` (keeps urgency) |
| 7 | 4 | Dashboard "Overdue" said 2 but its link listed 3 | Browser check | `dashboard.test.js` (overdue count matches list) |
| 8 | 4 | Field hints were read as part of the field's name | Client test | `ActionPanel.test.jsx` (fields found by label) |
| 9 | 4 | A 502 while the server restarted logged the user out | Browser check | `AuthContext.test.jsx` (keeps the token) |
| 10 | 4 | Patients could see the reviewer's name in the timeline | Browser check | `drafts-and-views.test.js` (Your health plan) |
| 11 | 5 | Some forms showed Zod's raw wording ("Too small: expected string…") | Manual end-to-end run | `errors.test.js` (readable validation messages) |
| 12 | 5 | A blocked login returned plain text instead of the error shape | Error-handling test | `rate-limit.test.js` |
| 13 | 5 | Decision and P2P forms preselected "Approve" / "Overturn" | Manual end-to-end run | `ActionPanel.test.jsx` (preselects no decision) |
| 14 | 6 | Dashboard tables overflowed their cards on narrow screens | Browser check | Manual: checked card widths in the browser |

## 1. Unknown routes returned 401

- **Symptom:** `GET /api/does-not-exist` answered 401 `UNAUTHENTICATED` instead of 404.
- **Cause:** `router.use(authenticate)` ran for every path under `/api`, including ones with no route.
- **Fix:** authentication is applied only to the path prefixes that need it.

## 2. MongoDB driver failed under Jest

- **Symptom:** after upgrading to the MongoDB 7 driver, every database test failed with "Missing required
  sub-document 'driver' in the client metadata document". The same code worked in plain Node and against the
  real database.
- **Cause:** the driver's handshake metadata came out empty inside Jest's module sandbox (same with Jest 29).
- **Fix:** moved the server tests to Vitest, which runs them as ordinary Node modules. The test files were unchanged.

## 3. 500 on the real server, green tests

- **Symptom:** `GET /api/requests` returned 500 "Schema hasn't been registered for model Hospital" on the
  running server. All tests passed.
- **Cause:** `populate('hospital')` needs the Hospital model to be registered, which happens only when
  `models/Hospital.js` is required. The test helpers required it; the server's own code never did.
- **Fix:** `request.service.js` requires the model, with a comment explaining why the line must stay.
- **Lesson:** passing tests do not prove the server works; run it.

## 4. Admins could read drafts

- **Symptom:** a hospital admin's list included other doctors' drafts, with their unfinished notes.
- **Cause:** the admin scope filtered by hospital only; reviewers and patients already excluded drafts.
- **Fix:** every role except the author sees a request only once it is submitted.

## 5. requestNo collisions

- **Symptom (predicted):** `requestNo` is `PA-` plus 3 random bytes (16.7M values). By the birthday bound, a
  collision is expected after about 10,000 requests, and the doctor would get 409 `DUPLICATE` on a field they
  never sent.
- **Fix:** creation retries up to 3 times, only when the duplicate is the `requestNo`. The test forces a collision
  and fails if retries are disabled.

## 6. Edits downgraded urgent requests

- **Symptom:** an urgent request created by the doctor came out due in 7 days instead of 72 hours after
  submission. Found by running the whole workflow on the real server; the unit tests created their drafts
  directly and never went through an edit.
- **Cause:** the edit validator was `createRequestBody.partial()`. In Zod 4, `.partial()` keeps a field's default,
  so a PATCH that did not mention `urgency` was parsed as `urgency: 'standard'`.
- **Fix:** the edit validator is built from the plain field list, with no defaults. The regression test fails on
  the old validator and passes on the new one.

## 7. Overdue count and overdue list disagreed

- **Symptom:** the dashboard's Overdue tile showed 2; clicking it listed 3.
- **Cause:** the tile counted open requests past their deadline, but the list filter `overdue=true` also matched
  requests decided late, which keep `overdue: true` as a record.
- **Fix:** one definition in `constants.js` (`OPEN_STATUSES`), used by both: overdue means open and past the
  deadline. Requests decided late are reported separately as "Decided late".

## 8. Hints inside labels

- **Symptom:** client tests could not find "Criteria applied" by its label.
- **Cause:** the `Field` component put the hint text inside the `<label>`, so the field's accessible name was
  "Criteria applied The policy or guideline used…". Screen readers would read all of it as the name.
- **Fix:** the hint and error now sit outside the label and are linked with `aria-describedby`.

## 9. Network error logged users out

- **Symptom:** reloading a page while the API was restarting sent the user to the login page.
- **Cause:** on page load the app checks the saved token with `/auth/me`, and deleted the token on any failure,
  including a 502.
- **Fix:** only a 401 ends the session. Other failures show "Cannot reach the ClearAuth server" with a retry
  button, and the user stays signed in.

## 10. Reviewer names visible to patients

- **Symptom:** a patient's timeline showed "Dr. Alan Brooks · Plan reviewer", although the request view hides the
  assigned reviewer from patients.
- **Fix:** for patients, the events API shows reviewer actions as "Your health plan".

## 11. Raw Zod messages in forms

- **Symptom:** an empty peer-to-peer reason showed "Too small: expected string to have >=5 characters" under the
  field, and the banner said "Request validation failed".
- **Cause:** bug 6's fix gave the denial form custom messages, but three other forms (answer, P2P request, P2P
  outcome) still used Zod's defaults, and a missing field gave "expected string, received undefined".
- **Fix:** one `text(min, max, prompt)` helper in `validators/common.js` sets readable messages for missing,
  too-short and too-long text, and every free-text field uses it. The banner now says "Some fields need
  attention". A test checks five forms for any Zod wording; it fails on the old validators.

## 12. Rate-limited logins broke the error shape

- **Symptom:** the 51st login attempt returned `429` with a plain-text body, so the client could not show it.
- **Cause:** `express-rate-limit` sends its own response unless given a handler.
- **Fix:** its handler passes a `RATE_LIMITED` `ApiError` to the error middleware, like every other error. The
  test lives in its own file because the limiter's counter is shared by everything that imports the routes.

## 13. Decisions were preselected

- **Symptom:** the reviewer's decision form opened with "Approve" selected, and approval needs no notes, so one
  click on the button approved a request. The P2P form preselected "Overturn" the same way.
- **Fix:** nothing is preselected. Submitting without a choice shows "Choose a decision" (announced with
  `role="alert"`) and sends nothing.

## 14. Dashboard tables overflowed on narrow screens

- **Symptom:** in an 800px-wide window, the dashboard's number column headers ran together ("TOTALOPENOVERDUE")
  and the By specialty table spilled past its card, cutting off the Refused column. Found while testing Add doctor.
- **Cause:** right-aligned number columns had no padding, and the tables had no scroll container.
- **Fix:** padding between number columns, and each table scrolls sideways inside its card. Checked in the browser
  that neither card overflows. No automated test: jsdom does not lay out pages.
