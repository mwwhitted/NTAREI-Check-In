# NTAREI Check-In — Claude Code Project Instructions

## Project purpose

Build and maintain **NTAREI Check-In**, a progressive web app (PWA) that replaces the paper clipboard used for attendee check-in at NTAREI events.

Optimize for a fast, obvious, reliable check-in experience on shared tablets. The Check-In app is intentionally small. Do not turn it into a broader event-management platform.

## Current status and release boundaries

- **Release 1 of the Check-In app is implemented and deployed.** `main` is production: pushing to it redeploys the live app through GitHub Pages (https://mwwhitted.github.io/NTAREI-Check-In/). Do not rebuild the app or replace the working offline release.
- The **Management/database release** (see "Next release" below) is separate work. Develop it on its own feature branch (discussed name: `feature/attendee-database`). Never deploy database or Management changes over Release 1 without the user's explicit instruction.
- App updates must **never clear IndexedDB or browser site data** to refresh assets.
- Keep `APP_SHELL` in `service-worker.js` synchronized with the versioned entry URLs in `index.html` / `app.js` (for example `src/app.js?v=…`), and bump the cache name whenever any cached file changes — otherwise installed tablets never receive the update.
- `CLAUDE-HANDOFF.md` records what was delivered, the limits of the testing, and the open design decisions for the next release. `README.md` holds operating and acceptance procedures.

## Release 1 product requirements (as delivered)

- Works **offline** after it has been installed or loaded for use. **Local-only**: each tablet is an independent device with its own data.
- Attendee records live in **IndexedDB** (database `ntarei-checkin`, version 1, object store `attendees`, keyed by `record_id`). `localStorage` is used only for small non-record preferences (currently the active meeting). Do not bump the database version or run a destructive migration without an explicit, reviewed migration plan.
- Form fields: first name, last name, email, ZIP code, first-time attendee, how the attendee learned about the meeting (with free text for Other). All but first-time and the Other text are required. Email must look like `name@domain.ext` (format check, always). **When online**, the app also asks Cloudflare DNS-over-HTTPS whether the email's domain has a mail server (an MX record is required; no MX, a null MX, or a nonexistent domain fails, so look-alike typo domains such as mgail.com that only host a website are blocked) and **blocks review until fixed** if it clearly cannot. Offline, a timeout, or any inconclusive answer falls back to the format check alone. This cannot confirm the mailbox itself exists; full mailbox verification was considered and not approved (approved 2026-11-13). **Never request or store a phone number.**
- Portrait-oriented tablet UI (the manifest requests portrait; iPadOS cannot be forced, so staff use Rotation Lock). Large touch targets, clear states, minimal typing friction.
- No accidental exposure of a previous attendee's information to the next attendee.

## Required flow (approved, supersedes the original "save first" flow)

1. Staff has set the active meeting name (see "Meetings"). Registration is blocked until a meeting name exists.
2. The attendee completes the form. A persistent cue (`MORE QUESTIONS BELOW ↓`) stays visible until the end of the form is on screen, and sits above the on-screen keyboard.
3. The attendee presses **REVIEW MY INFORMATION →**. Required-field validation runs first.
4. The review screen shows name, email, ZIP, first-time status, and how the attendee learned about the meeting (including Other text). **Reviewing does not save.**
5. **EDIT** returns to the form with every answer preserved.
6. **FINISHED** is the **only** action that saves an attendee record to IndexedDB. It guards against repeated clicks and, if saving fails, stays on the review screen so the attendee can retry.
7. The completion screen shows `You’re All Done!`, a saved confirmation, and `Please hand this tablet to the staff.`
8. Staff selects **Next Attendee**, which clears the previous attendee's visible and transient data (including any open staff lookup) and returns to a blank form. The saved IndexedDB record is retained.

Do not save before FINISHED, skip the review step, or automatically return to the form before staff acts. The scroll position resets to the top on every screen change.

## Meetings

- The active meeting is a small `localStorage` preference, key `ntarei-active-meeting`, JSON `{ id, name }`. It persists across reloads, offline restarts, and midnight. There is **no calendar-day reset**.
- A missing or blank meeting name prompts staff and blocks registration until a name is saved.
- **Start New Meeting** (staff) opens a blank name prompt. Cancel keeps the current meeting. A registration in progress must be finished and Next Attendee selected before switching. Each start generates a fresh meeting ID, even when a name is reused.
- Saved records carry `meeting_id` and `meeting_name`. Records saved before this feature have no meeting assignment: they are excluded from the active-meeting list but remain in all-record CSV exports and in View Last Entry. **No date-based backfill was performed or authorized.**
- Clearing attendee records does not clear the active meeting preference. There is no UI to rename a meeting or edit a saved record.

## Staff tools

The Staff panel is the existing expandable control — **not** an authenticated role. Do not add a password or permissions system.

- Record count.
- **Meeting Registrations**: search saved registrations for the active meeting by name or email and open any one **read-only**. It is separate from the working attendee draft, never assigns a record to it, renders with `textContent` (never HTML interpolation), and clears when Staff closes.
- **View Last Entry**, **Export CSV**, **Start New Meeting**.
- **Clear All Data**: requires an explicit confirmation, and **Delete all** stays disabled until **Download Backup CSV** has been tapped and succeeded.

## Out of scope for the Check-In app

Do not design, scaffold, partially implement, or add placeholders for any of the following unless the user explicitly changes the scope:

- Phone-number collection
- QR codes or scanning
- Payments, invoicing, or transaction processing
- Preregistration
- Returning-attendee warnings or prior-attendance lookup on the tablet in Release 1 (now **approved for the Management/database release only** — see "Decisions recorded" below; build it only on the feature branch)
- Accounts, authentication, login, roles, or permissions systems
- Cloud storage, a remote database, an API, or a backend
- Cross-device or server synchronization, or merging data between tablets inside the Check-In app
- Real-time dashboards or centralized reporting
- Features justified only as preparation for a future phase

The staff lookup of **this tablet's own saved registrations for the active meeting** is approved and is not "attendee lookup" in the sense above. Multiple tablets may be used at the same event but remain fully independent; their CSV files are combined outside the Check-In app.

## Architecture constraints

- Prefer a small, maintainable client-only application. Plain HTML/CSS/JavaScript; no framework.
- The core check-in workflow must not depend on a network connection, remote asset, third-party API, analytics service, or CDN at runtime. The only network call is the optional, online-only email-domain lookup above; check-in must keep working without it. Custom brand fonts are referenced by name only, with system-font fallback — do not link a font CDN.
- Cache the application shell and required static assets for offline use through the PWA service worker, refreshing it with `cache: 'reload'` requests so versions are never mixed.
- Treat IndexedDB as the durable source of truth. Do not store attendee records only in component state or `localStorage`.
- Generate CSV exports entirely on-device.
- Dependencies are **development-only** (`fake-indexeddb`, `jsdom`, `@playwright/test`). Add no runtime dependency, and keep dev dependencies minimal.
- Preserve saved records across refreshes, app restarts, and ordinary offline use.

## Privacy and data handling

- Collect only fields that are explicitly required by the product specification or requested by the user.
- Never add a phone-number field. Do not transmit attendee data off the tablet. The email-domain lookup sends only the domain (the part after `@`), never the full address or any other field.
- Do not add telemetry, analytics, error-reporting services, tracking, or network logging that could disclose attendee data.
- Do not print attendee data to the browser console.
- Clear the prior attendee's visible and transient form data when **Next Attendee** is selected, while retaining the saved IndexedDB record.

## CSV export

- Exports **all** attendee records stored on the current tablet (not just the active meeting), with a header row and stable, human-readable names.
- Exact column order (eleven columns):

  ```text
  record_id,created_at,first_name,last_name,email,zip,first_time,source,source_other,meeting_id,meeting_name
  ```

- Legacy records export blank meeting fields. Never remove or reorder existing columns; append new ones.
- Escape commas, quotes, and line breaks. `created_at` is the locally generated ISO submission timestamp.
- Unsaved drafts are never exported. Do not upload the CSV or its contents anywhere.

## Next release: Management/database (requirements recorded, NOT implemented)

Everything in this section is a recorded requirement for future work on a separate branch. **Do not implement or scaffold any of it in the deployed Check-In app.** Open design decisions are listed in `CLAUDE-HANDOFF.md` and must be reviewed with the user before building.

**Reviewed assignment of legacy meetings.** The user requires a way to add meeting information to existing historical Check-In records when loading them into the Management app:

1. Accept actual historical Check-In CSVs — the old nine-column format (no `meeting_id` / `meeting_name`) and the eleven-column format.
2. For legacy records without an assignment, staff selects or creates the correct meeting for the source file / import group, with an affected-record preview shown before confirmation.
3. Add the assignment while preserving original record IDs, submission timestamps, and attendee answers. Preserve the raw source as import evidence.
4. Never silently overwrite an existing meeting assignment. Leave unresolved records explicitly unassigned until staff resolves them.
5. Do not infer a meeting solely from a calendar date; meetings can cross midnight. A file containing several meetings needs explicit resolution.
6. Do not mistake a contact-import date for a check-in timestamp or attendance date.

**Constant Contact imports are contacts only.** An export may populate People/contact records and should retain the original date added when supplied (never invent one). Being in Constant Contact **never** proves attendance and must **never** create attendance history, a first-attendance date, or a previous-attendee classification. Only actual historical Check-In records are evidence that particular people attended particular meetings. Linking a contact to a person must not turn the contact row into attendance evidence.

### Decisions recorded for the Management/database release (user-approved 2026-11-15)

Design only — nothing below is implemented. Build it on `feature/attendee-database`, never on `main`, until the user says to deploy.

- **Offline prior-attendance lookup on the tablet is approved.** Before each meeting, staff load a prepared copy of the attendance data onto each tablet; at the meeting every lookup uses that copy with no network. Each tablet stays independent: same-night check-ins on other tablets are not visible (caught at import).
- **First-time status is decided at check-in and determines payment: a person's first NTAREI meeting is free; anyone who has attended before pays.** The Check-In app shows staff the status; it still never takes or processes payment.
- **Matching at check-in:**
  - Email matches a past attendee (case and surrounding spaces ignored) → returning; skip the first-time question and record "not first time" as determined by lookup.
  - Same first and last name as a past attendee but a different email → **staff decide at handoff**: the completion screen shows a staff-facing note asking them to confirm with the attendee, and staff record the answer before Next Attendee. The attendee never sees another person's details.
  - Email matches a Constant Contact contact with no attendance → still ask, worded: "We have you on our email list. Have you attended a meeting before?" The answer is the attendee's self-report, never attendance evidence.
  - No match → ask the first-time question as today.
- **Staff see the result on the handoff (completion) screen**, e.g. "Returning: pays" / "First time: free".
- Record how first-time status was decided (asked, lookup, staff-confirmed) in an appended CSV column; never reorder existing columns.
- **The Management app is a separate web app at `meeting-management.ntarei.proposed.site`, hosted on the user's DreamHost account**, **not a WordPress plugin** — it must not run inside or affect the WordPress site. The user and Roger share one server-side database through it. This reverses the no-server/no-login rules **for the Management app only**; DreamHost shared hosting implies PHP on the server with a MySQL database (confirm the plan type first; Node.js is generally not available on shared plans). **Login: a built-in app login** for the user and Roger (passwords stored only as secure hashes, lockout after repeated failures, sign-out; HTTPS required) — not DreamHost folder protection alone. How tablets download their prepared copy (a restricted tablet key is proposed) is still open. The Check-In app itself stays offline-first.

## Scope-control rules for Claude Code

- Implement only the requested behavior and the smallest supporting code necessary.
- Before adding a feature, dependency, service, data field, screen, or abstraction, verify that it directly supports a requirement in this file or a later explicit user request.
- If a request conflicts with these instructions, identify the conflict and ask for confirmation before broadening scope.
- Do not infer later-phase requirements from possible future needs. Do not add speculative extension points, dormant integrations, placeholder buttons, or "coming soon" UI.
- Do not introduce a backend merely to simplify local implementation.
- Prefer straightforward code over generalized frameworks or premature abstractions.
- Keep attendee-facing choices and copy concise. Do not invent business rules, form fields, consent language, or validation rules that have not been specified.
- When requirements are ambiguous, preserve the local-only/offline model and choose the smallest reversible implementation; ask before making a consequential product decision.
- Commit or push only when the user asks. Fetch `origin/main` before pushing; other tools also commit to it.
- Update this file only when the user explicitly changes the project's requirements or scope.

## Quality bar

- Run the checks: `npm install`, `npm test`, and `npm run test:browser` (Playwright; run `npx playwright install chromium` first if needed, or set `NTAREI_CHROME_PATH`). **Use Node 22 or newer** — `tests/flow.test.js` relies on the global `navigator`, which Node 20 lacks.
- Verify the complete attendee → review → edit → finish → staff → next-attendee flow, and that an unfinished draft is never saved or exported.
- Test offline startup and saving after the app has been prepared for offline use, and persistence after refresh and restart.
- Test multiple sequential attendees without data leaking between sessions, and meeting separation (including identical names and crossing midnight).
- Test CSV output with punctuation, quotes, commas, and line breaks in allowed text fields.
- Test empty-state and validation behavior (including email format, the online domain check with its offline fallback, and blank meeting names). Tests must fake the DNS service, never call it.
- Test on common tablet viewport sizes. The automated keyboard test only simulates a visual viewport; real on-screen-keyboard, offline cold-start, and sequential-attendee behavior still need a physical-tablet acceptance run (see `README.md`).
- Keep accessibility fundamentals intact: associated labels, visible focus, usable contrast, touch-friendly controls, and status messages that do not rely on color alone.

## Definition of done for Release 1

An attendee can check in on an offline tablet; the record is saved only on that tablet, and only after the attendee presses FINISHED; staff can look up saved registrations read-only and start a clean next-attendee flow; registrations are grouped by an explicitly named, persistent meeting; and staff can export that tablet's records to a valid CSV — without login, synchronization, preregistration, QR codes, payments, phone-number collection, or any backend service. This is delivered. The Management/database release has no definition of done until its open design decisions are resolved with the user.
