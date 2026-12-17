# Kotiohjaus

A home-care operations system: supervisors plan and publish each day's visits on a
drag-and-drop board, and employees work through their list on a phone.

> **Demo / portfolio project.** It never stores real client or patient data. All seed and
> test data is fictional, and there is deliberately **no field for a Finnish personal
> identity code (henkilötunnus)**. The system follows health-care security principles
> (need-to-know access, access logging, immutable records), but it does **not** claim to
> meet the requirements of the Finnish Act on the Processing of Client Data in Healthcare
> and Social Welfare (703/2023). Do not put real data into it.

|                         |                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| **Supervisor web app**  | Next.js 16 (App Router), drag-and-drop board with `@dnd-kit/react`, OneSignal web push             |
| **Employee mobile app** | Expo SDK 58 (React Native 0.88), Expo Router, Expo push, offline outbox                            |
| **Backend**             | Supabase: Postgres with row level security, RPCs, Realtime Broadcast, Edge Functions, `pg_cron`    |
| **Tests**               | Jest: 57 shared, 16 web, 60 mobile unit tests and 229 integration tests against a real local stack |

The UI is in Finnish. Code, comments and this README are in English. The original design
document is [PLAN.md](PLAN.md).

## Contents

- [Quick start](#quick-start)
- [Demo sign-in](#demo-sign-in)
- [What it does](#what-it-does)
- [Architecture](#architecture)
- [Security model](#security-model)
- [Repository layout](#repository-layout)
- [Commands](#commands)
- [Testing](#testing)
- [Roster integration](#roster-integration)
- [Push notifications and accounts](#push-notifications-and-accounts)
- [Running the mobile app](#running-the-mobile-app)
- [Deployment notes](#deployment-notes)
- [Differences from the plan](#differences-from-the-plan)
- [Known gaps](#known-gaps)

## Quick start

You need **Node.js 22.13+ or 24.3+** (the repo is developed on Node 24) and
**Docker Desktop** running. No accounts are needed for local development.

```bash
npm install
```

```bash
npm run env:local
```

```bash
npm run db:start
```

```bash
npm run env:local
```

```bash
npm run dev:web
```

Then open <http://localhost:3000>.

What the steps do:

1. `npm install` installs every workspace, including the pinned Supabase CLI.
2. The first `npm run env:local` creates `supabase/.env` and `supabase/functions/.env`
   from their examples (placeholders are enough locally).
3. `npm run db:start` starts the local Supabase stack, applies the migrations, seeds the
   demo data and stores two Vault secrets that database triggers need. Run it again after
   restarting the computer or Docker Desktop: Docker brings most of the stack back by
   itself but leaves the Edge Functions stopped, and this command starts them.
4. The second `npm run env:local` writes `apps/web/.env.local` and
   `apps/mobile/.env.local` with the local API URL and the **publishable** key.

The local stack uses ports **553xx** (API `55321`, database `55322`, Studio `55323`), not
Supabase's default 543xx, so it can run next to another local Supabase project.

To see the notifications the system would send, run the mock push server in a second
terminal. Locally, nothing ever sends a real push or SMS.

```bash
npm run mock:push
```

## Demo sign-in

Sign-in is phone OTP. Every demo number uses the fixed code **`123456`**. The numbers
are from Ofcom's drama range, which is never allocated to real subscribers.

| Phone             | User            | Role                                    |
| ----------------- | --------------- | --------------------------------------- |
| `+44 7700 900001` | Aino Virtanen   | Supervisor, alerts for all teams        |
| `+44 7700 900002` | Mikael Lahtinen | Supervisor, Itäinen tiimi               |
| `+44 7700 900003` | Elina Korhonen  | Employee, Itäinen tiimi                 |
| `+44 7700 900004` | Juho Mäkinen    | Employee, Itäinen tiimi                 |
| `+44 7700 900005` | Sanna Nieminen  | Employee, Itäinen tiimi (evening shift) |
| `+44 7700 900006` | Timo Heikkinen  | Employee, Läntinen tiimi                |
| `+44 7700 900007` | Laura Koskinen  | Employee, Läntinen tiimi                |

Supervisors use the web app. Employees use the mobile app; on the web they get a page
that points them to it. A second organisation (`+44 7700 900101`, `+44 7700 900102`)
exists so the tests can prove tenant isolation.

The seed is relative to the day you run it: the last eight days are assigned, done and
documented, today is published with the evening visits still unassigned, and tomorrow
onwards is unassigned and unpublished.

## What it does

**Supervisor (web)**

- Schedule board per team and day: an unassigned column plus one column per employee on
  shift. Visits are moved by mouse, touch or keyboard.
- Warnings that never block: overlapping time windows, missing qualification, shift
  exceeded, window outside the shift, missing instructions. A workload meter per employee.
- Optimistic moves with rollback. Each visit has a version; if another supervisor changed
  it first, the move is rejected, the board is reloaded and a message explains why.
- Other supervisors' changes arrive over Realtime within about a second.
- "Copy previous week", "Create visits" from visit plans, and "Publish list", which
  pushes "your list is published" to the affected employees.
- "Lisää käynti": a one-off visit for a client of the team, for today or a later day,
  unassigned or straight to an employee. Each visit's panel ("Muokkaa") edits its time
  window, duration and required qualification while it is planned and not in the past,
  and its instructions and task list, optionally for all future visits of the plan. On a
  published list the employee gets a push about the new visit or the new time.
- Clients (sensitive details behind an access-logged RPC), incidents with live updates,
  and announcements.
- Client records, one tab each: Hoitosuunnitelma (goals plus need and actions per area;
  every save is a new version), Lääkkeet (add, or end with a reason; a dose change is a
  new row), Riskien arviointi (level and measures per risk; a new assessment each time)
  and Liitetiedostot (upload PDF, JPEG or PNG up to 10 MB, open, archive). Each tab is
  its own logged read.
- Integraatiot: shifts come from a workforce-scheduling system, connected with OAuth.
  The page shows the connection, every sync run with its counters, the latest webhook
  events, and the provider's employees with a link to each Kotiohjaus employee. See
  [Roster integration](#roster-integration).

**Employee (mobile)**

- "Minun päiväni": a summary of the day at the top (date, team, shift, visits done, and
  reported versus planned time, plus the next visit or "all visits done"), then the visits
  as cards in the supervisor's order, with pull-to-refresh and live updates. Arrows move
  between today and tomorrow. Tomorrow's published list shows the client's name and
  address and the visit instructions, so the employee can prepare. Phone, access
  instructions, important notes and documentation unlock on the day.
- Visit screen: a coloured header with the client, day, time window and status; started,
  duration and ended; "Kaikki tehtävät tehty!" or how many tasks are done; important
  notes; the client's notes ("muistilaput"); address (opens the maps app), phone,
  access and the visit instructions with ticked tasks. Start, end and document stay at
  the bottom of the screen.
- Client menu, from the client's name on the day of the visit: Perustiedot, Kalenteri
  (the client's visits for 30 days and who is coming; "Lista julkaistaan 21.12." while a
  day is not published), Päiväkirja (documentation from 30 days), Muistilaput (add a
  note) and Poikkeamaraportit (every report about the client from 30 days); then the
  care records, read-only: Hoitosuunnitelma, Lääkkeet (regular and "tarvittaessa"),
  Riskien arviointi (highest risks first, the level written out) and Liitetiedostot
  (opens the file in the phone's viewer through a one-minute link).
- Start and end a visit, write documentation with task checkboxes, report an incident.
- "Toisten hoitajien käynnit": a read-only list of what the rest of the own team is doing
  today, with the time, the status, the colleague and the client's name. Nothing else.
- Drafts are saved on every keystroke. Documentation is queued in an on-device outbox
  and sent when a connection is available; a client-generated UUID makes retries safe.

**Notifications**

| Event                                                                                   | Recipient                   | Channel                                      |
| --------------------------------------------------------------------------------------- | --------------------------- | -------------------------------------------- |
| List published                                                                          | Employees with visits on it | Expo push                                    |
| Visit added, moved away, retimed, instructions changed or cancelled on a published list | Old and new assignee        | Expo push                                    |
| Announcement                                                                            | The team's employees        | Expo push (no announcement text in the push) |
| Incident reported                                                                       | Supervisors of that team    | OneSignal web push                           |
| Published visit not started by the end of its window (checked every 10 min)             | Supervisors of that team    | OneSignal web push                           |
| Roster sync failed (first failure in a row), or the roster system must be reconnected   | All supervisors of the org  | OneSignal web push                           |

No push ever contains a client name or health data: only a type, a time, a team, a count
and a deep link to a page that requires sign-in.

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    W["Supervisor web app<br/>Next.js 16 · dnd-kit · OneSignal Web SDK"]
    M["Employee mobile app<br/>Expo SDK 58 · expo-notifications"]
  end

  subgraph Supabase
    AUTH["Auth<br/>phone OTP"]
    PG[("PostgreSQL<br/>RLS · RPCs · triggers<br/>pg_cron · pg_net · Vault")]
    RT["Realtime<br/>private Broadcast channels"]
    EF["Edge Functions<br/>publish-list · send-announcement · attachment-url<br/>notify-visit-changed · notify-incident<br/>check-late-visits · check-push-receipts<br/>roster-oauth · roster-sync · roster-webhook"]
    ST[("Storage<br/>private bucket client-attachments")]
  end

  EXPO["Expo Push API"]
  OS["OneSignal REST API"]
  DS["DemoShift roster system<br/>(fictional, local mock)"]

  W -- "publishable key + user JWT" --> PG
  M -- "publishable key + user JWT" --> PG
  W -- "functions.invoke (user JWT)" --> EF
  W --> AUTH
  M --> AUTH
  PG -- "broadcast" --> RT
  RT --> W
  RT --> M
  PG -- "pg_net + secret key from Vault" --> EF
  EF -- "secret key" --> PG
  W -- "upload (supervisors)" --> ST
  EF -- "60 s signed link" --> ST
  EF --> EXPO --> M
  EF --> OS --> W
  W -- "OAuth consent" --> DS
  EF -- "OAuth tokens · REST with retries" --> DS
  DS -- "signed webhooks" --> EF
```

Principles:

1. **The database is the only authority.** Authorisation lives in RLS policies, RPCs and
   column grants. Edge Functions call the database _as the user_ for anything that needs
   authorisation and use the admin client only for fan-out (recipient lookups, logging).
2. **Every read of client data goes through an RPC that writes the access log.** RLS can
   filter a read but cannot log it, so `client_details` and `documentation` have no direct
   `SELECT` path, and employees cannot read `visits` or `clients` directly either.
3. **Logic the UI also needs is pure TypeScript** in `packages/shared` (moving visits,
   warnings, workload, copy previous week). The SQL RPCs enforce the same rules on the
   server, and tests cover both.

## Security model

- **RLS on every table**, with at least one explicit policy each. Tables with no direct
  access have a restrictive `using (false)` policy. A catalog test asserts this.
- **`anon` has no privileges at all.** `authenticated` gets only what each policy needs.
- **Column grants**: a signed-in user can update only a visit's instructions, tasks and
  times. Assignee, order, status and version change only inside `SECURITY DEFINER` RPCs.
- **Tenant isolation at the schema level**: every tenant table carries `org_id`, and
  composite foreign keys make a cross-tenant reference impossible even without RLS.
- **Need-to-know**: an employee sees a client only through a published visit that is
  assigned to them. The name, address and visit instructions show from the day before,
  so the employee can prepare; phone, access instructions, important notes and
  documentation unlock on the day. After the day the client is no longer shown.
  One deliberate, narrow exception: the team list shows
  the client's **name** for colleagues' visits in the own team today, so the team can
  coordinate. It comes from one function with a fixed set of columns. The address, phone,
  instructions, notes and documentation stay with the visit's own assignee.
- **Client menu**: opens only for a supervisor of the organisation or for an employee with
  a published visit to the client today. Within it an employee sees, by decision, the
  client's visits for 30 days with the nurse's name on published days, documentation and
  incident reports from 30 days, and the notes.
- **Every employee read is logged**: the `visits` and `clients` tables are readable by
  supervisors only. Employees go through `get_my_day` (today or tomorrow), `get_my_visit`
  (yesterday to tomorrow; yesterday's visit only for documentation, without the client),
  `get_team_visits`, `get_client_for_visit` and the client menu (`get_client`,
  `get_client_calendar`, `get_client_journal`, `get_client_notes`,
  `get_client_incidents`, `get_client_care_plan`, `get_client_medications`,
  `get_client_risks`, `get_client_attachments`), and each call writes the access log,
  also when the same list is refreshed. Supervisors' reads of these are logged the same
  way.
- **Care records are never edited in place**: `care_plans`, `medications`,
  `risk_assessments` and `client_attachments` have no direct read or write path. Only
  a supervisor of the client's organisation writes, through RPCs. Care plans and risk
  assessments are append-only versions; a medication can only be ended once and an
  attachment only archived once, enforced by triggers for every role including the
  service role. **The demo medications are fictional and not medical guidance.**
- **Attachments**: files are in a private bucket at `<client_id>/<attachment_id>`. A
  storage policy lets a supervisor of that client's organisation upload there and
  nobody read, overwrite or delete. `add_client_attachment` takes the type and size from
  storage, not from the browser. Opening a file goes through the `attachment-url`
  function: it calls `open_client_attachment` as the user (access check plus an
  `open_attachment` log row) and only then signs a link that works for 60 seconds.
- **Notes are never edited**: `client_notes` has no direct read or write path; notes are
  added with `add_client_note`, and a trigger rejects every change except a supervisor
  archiving a note once, for every role including the service role.
- **Append-only records**: `documentation` and `access_log` reject `UPDATE`, `DELETE`
  and `TRUNCATE` through a trigger, for every role including the service role.
  Corrections are new rows that point at the original.
- **Integration secrets**: the roster system's OAuth tokens and webhook signing secret
  are only in Vault and are decrypted only inside service-role functions. The table keeps
  their ids, and even those columns are not granted to signed-in users. Supervisors read
  the connection, runs, events and mirrored records of their own organisation; nothing
  writes to them through the API. Imported shifts are read-only (a trigger), and the
  OAuth `state` is stored only as a hash.
- **Keys**: clients use the publishable key. The secret key exists only in Edge
  Functions, Vault and CI. It is never in a migration, the seed or a client bundle.
- **Realtime**: private Broadcast channels, authorised by RLS on `realtime.messages`.
- **OneSignal**: Identity Verification does not cover the Web SDK, so a browser could
  claim another user's id. Recipients are therefore always computed from the database
  (`include_aliases.external_id`), never from tags, and payloads carry no personal data.

Error codes raised by the RPCs (readable as `error.code`): `KO401` not staff, `KO403`
forbidden, `KO404` not found, `KO405` append-only, `KO409` version conflict, `KO422`
invalid input or state.

## Repository layout

```
apps/
  web/                 Next.js 16 supervisor app, Dockerfile (standalone output)
  mobile/              Expo SDK 58 employee app (Expo Router, dev build)
packages/
  shared/              database types (generated), domain types, validation,
                       board logic, Helsinki date helpers
supabase/
  config.toml          local stack (ports 553xx, test OTP numbers)
  migrations/          schema, RLS, RPCs, triggers, Realtime, cron jobs
  functions/           Edge Functions (Deno) and their shared helpers
  seed.sql             fictional demo data
tests/integration/     Jest against the local stack: RLS, RPCs, Edge Functions, Realtime
scripts/               cross-platform Node scripts (env files, Vault secrets, types, mock push
                       and mock roster servers)
.github/workflows/     CI
```

## Commands

Run from the repository root. They all work on Windows, macOS and Linux.

| Command                        | What it does                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `npm run dev:web`              | Supervisor web app on <http://localhost:3000>                                                           |
| `npm run dev:mobile`           | Expo dev server for the mobile app (development build)                                                  |
| `npm run dev:mobile:go`        | Expo dev server for trying the mobile app in Expo Go                                                    |
| `npm run env:lan`              | Point the mobile app at this computer's local network address                                           |
| `npm run db:start` / `db:stop` | Start or stop the local Supabase stack, including any part Docker left stopped                          |
| `npm run db:reset`             | Recreate the database from migrations and seed, store the Vault secrets and upload the demo attachments |
| `npm run db:types`             | Regenerate TypeScript types from the local schema                                                       |
| `npm run env:local`            | Create the local `.env` files                                                                           |
| `npm run mock:push`            | Mock Expo / OneSignal server that prints every push                                                     |
| `npm run mock:roster`          | Mock DemoShift roster system: OAuth, REST API, signed webhooks, random 429 / 503 answers                |
| `npm run lint` / `typecheck`   | ESLint and TypeScript for every workspace                                                               |
| `npm run test:unit`            | Shared, web and mobile unit tests                                                                       |
| `npm run test:integration`     | Integration tests (needs the local stack)                                                               |
| `npm test`                     | Unit tests, then integration tests                                                                      |

Studio for the local database is at <http://127.0.0.1:55323>.

## Testing

```bash
npm run test:unit
```

```bash
npm run test:integration
```

The integration tests need the local stack. If it is not running they **fail** with a
clear message; nothing is skipped. They sign each test user in once through the real
test-OTP flow, so every assertion runs with a real JWT against real RLS.

What they cover:

- A user of one organisation sees nothing of another, in every table and RPC.
- An employee does not see an unpublished list, another employee's visits, or a client
  without a published visit today (yesterday's visit no longer counts).
- Documentation and the access log cannot be changed by the author, a supervisor or the
  service role.
- Adding and editing visits (`create_visit`, `update_visit_details`): supervisors of the
  client's organisation only, today to a year ahead, a window that ends after it starts
  and holds the duration, qualifications and assignees of the own organisation, version
  conflicts, the board order, and the employee's push on a published list.
- `assign_visit` rejects a stale version and a call from an employee; reordering does
  not bump versions.
- The visit state machine, column grants, visit generation (idempotent, correct on DST
  change days), and a catalog check that every table has RLS and every `SECURITY
DEFINER` function pins an empty `search_path`.
- Edge Functions over HTTP with a mock Expo / OneSignal server: auth modes, batches of
  100, `DeviceNotRegistered` token removal from tickets and receipts, recipient
  selection, and that no payload contains a client name.
- Realtime: who may join which private channel.
- The team list: it shows a colleague's visit with the client's name and nothing more,
  only for the own team, today and a published list, and the tables behind it stay closed.
- The client menu: who may open it (not tomorrow, not with a cancelled visit, not another
  organisation), one log row per read, the calendar's 30 days and published-day names,
  the 30-day journal and incidents, and notes that can only be added and archived.
- Care records: the same access rules and one log row per read for each of the four
  sections, writes by supervisors of the organisation only, validation, new versions
  instead of edits, triggers that stop changes and deletes, storage upload rules (role,
  organisation, path, file type), no direct download for anyone, and `attachment-url`
  over HTTP (signed link and log row, 404 without a visit today, 401 without a user).
- The roster integration against the DemoShift mock: the OAuth flow (PKCE, a state that
  belongs to one user and works once, a refused code, tokens only in Vault), idempotent
  full syncs, 429 with Retry-After, 5xx backoff, a run that keeps failing (cursor kept,
  nothing removed, one push, then resumed from the same page), token refresh and a
  refused refresh token, signed webhooks (redelivery, a late older version, a bad
  signature, an old timestamp, an unknown account, a delete), linking employees,
  read-only imported shifts, isolation and disconnecting.

"Time travel" in tests is done with data (a visit dated yesterday), never by mocking the
clock. The tests create fixture visits on today's and future lists and remove or cancel
them afterwards; run `npm run db:reset` for pristine demo data.

Jest cannot run async Server Components, so the web unit tests cover client components
and pure logic. Native mobile builds are not part of CI.

## Roster integration

Shifts can come from a workforce-scheduling system. **No real system was available for
this project**, so the provider, _DemoShift_, is fictional: a local mock
(`scripts/lib/mock-roster-server.cjs`) implements its OAuth server, REST API and webhooks
with fictional data. The integration talks to it over HTTP exactly as it would to a real
provider; only the URLs come from `supabase/functions/.env`.

To try it, run the mock in a second terminal, then open **Integraatiot** in the web app
and click **Yhdistä**:

```bash
npm run mock:roster
```

By default 10 % of the mock's API answers are random 429 or 503 errors, so retries show
up in the sync log. `MOCK_ROSTER_FAULTS=0` turns them off.

```mermaid
sequenceDiagram
  participant B as Supervisor's browser
  participant F as roster-oauth / roster-sync
  participant D as Database + Vault
  participant P as DemoShift (mock)
  B->>F: start
  F->>D: hash(state), PKCE verifier (10 min, this user)
  F-->>B: consent URL with S256 challenge
  B->>P: approve
  P-->>B: redirect with code and state
  B->>F: callback(code, state)
  F->>D: use up the state (same user, once)
  F->>P: code + verifier, then subscribe to webhooks
  F->>D: tokens and webhook secret into Vault, start the first sync
  loop each page (employees, then shifts)
    F->>P: GET page (cursor)
    F->>D: apply the page and save the next cursor, one transaction
  end
  P-)F: shift.updated (signed webhook)
```

How it holds up when things go wrong:

- **Tokens**: the access token is refreshed a minute before it expires, or after a 401.
  Refresh tokens rotate, so the new pair is saved before it is used. If the provider
  refuses the refresh token, the connection becomes "Yhdistettävä uudelleen" and the
  supervisors get one push.
- **Full sync** (`roster-sync`): employees, then shifts from 7 days back to 28 ahead, 100
  per page. Every request is retried: after a 429 it waits `Retry-After` (at most 30 s);
  after a 5xx or a network error it backs off exponentially with full jitter; at most 5
  attempts. A run that still fails keeps its cursor, and the next attempt (after 5, 15
  and 45 minutes, or "Synkronoi nyt") resumes it from the same page. One run per
  connection at a time, guarded by a heartbeat.
- **Deletes**: a shift the provider no longer lists is removed only after a run has read
  every page, never after a partial one.
- **Webhooks** (`roster-webhook`): an HMAC-SHA256 signature over the timestamp and the
  raw body, compared in constant time; a request older than 5 minutes is refused. The
  event id is stored in the same transaction as the change, so a redelivery changes
  nothing. Every shift has a version: a late, older version is ignored, and a deleted
  shift stays as a tombstone so it cannot come back. If applying fails, the endpoint
  answers 5xx and the provider retries.
- **Nightly reconciliation**: a `pg_cron` job every 15 minutes runs whatever is due:
  the night's full sync after 02:00 (Helsinki time), a retry after a failure, or a run
  whose worker stopped. Every run is logged with its counters (pages, shifts, created,
  updated, removed, skipped, retries, 429s) and shown on the page. On the first failure
  in a row the supervisors get a web push with no names in it.
- **Employees**: a provider employee is linked automatically when exactly one active
  staff member has the same name. The rest are linked on the page, and their waiting
  shifts move at once. An imported shift takes over a manual one on the same day (one
  shift per employee per day). Disconnecting revokes the token, removes the webhook
  subscription, deletes the Vault secrets and keeps the imported shifts as ordinary ones.

## Push notifications and accounts

Local development and the tests need **no accounts**. These are needed to see real
notifications on real devices:

| Service           | Needed for                                                 | Where the values go                                                                                                              |
| ----------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Expo / EAS        | Push tokens need an EAS project id; cloud dev builds       | `EAS_PROJECT_ID` when building; optional `EXPO_ACCESS_TOKEN` in function secrets                                                 |
| Firebase (FCM V1) | Android push delivery                                      | Service account key uploaded to EAS; `google-services.json` beside `apps/mobile/app.config.ts` (gitignored)                      |
| OneSignal         | Supervisor web push                                        | `NEXT_PUBLIC_ONESIGNAL_APP_ID` in `apps/web/.env.local`; `ONESIGNAL_APP_ID` and `ONESIGNAL_API_KEY` in `supabase/functions/.env` |
| Twilio Verify     | A real SMS code (optional)                                 | `supabase/.env`                                                                                                                  |
| Supabase (hosted) | A public demo, or testing on a phone over HTTPS (optional) | Publishable key in the app env files; secret key in Vault                                                                        |

To send real pushes from the local stack, edit `supabase/functions/.env`:

```
EXPO_PUSH_API_URL=https://exp.host/--/api/v2
ONESIGNAL_API_URL=https://api.onesignal.com
```

then restart the stack. Use a **separate OneSignal app for localhost**.

## Running the mobile app

### Quick try with Expo Go (iPhone or Android, no build)

Everything except push notifications can be tried in the free Expo Go app. The phone and
the computer must be on the same network.

1. Install **Expo Go** on the phone.
2. Point the mobile app at this computer's address on the local network (a phone cannot
   use `127.0.0.1`). Run it again if the computer's address changes:

   ```bash
   npm run env:lan
   ```

3. Start the dev server in Expo Go mode and scan the QR code with the phone:

   ```bash
   npm run dev:mobile:go
   ```

If the app says there is no connection, open `http://<computer-address>:55321/auth/v1/health`
in the phone's browser. If that does not load, the computer's firewall is blocking the
phone; allow Node.js and Docker on private networks.

### Development build (needed for push notifications)

Push notifications need a **development build**, not Expo Go. An iPhone build also needs
a paid Apple Developer account; Android does not.

1. Create an Expo account and an EAS project (`npx eas-cli init` in `apps/mobile`). The
   project id is in `app.config.ts`; `EAS_PROJECT_ID` overrides it.
2. Build a development client. `eas build --local` is not supported on Windows, so either
   build in the cloud:

   ```bash
   npx eas-cli build --profile development --platform android
   ```

   or build locally with Android Studio installed:

   ```bash
   npm run android -w @kotiohjaus/mobile
   ```

3. Start the dev server:

   ```bash
   npm run dev:mobile
   ```

Reaching the local Supabase stack from a device:

- **Android emulator**: set `EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:55321`.
- **Android phone over USB**: run `adb reverse tcp:55321 tcp:55321` and keep `127.0.0.1`.
- **Phone on the same network**: `npm run env:lan`, as in the Expo Go steps above.
- **Anywhere else**: use a hosted Supabase project.

## Deployment notes

- **Web**: `apps/web/Dockerfile` builds a standalone image from the repository root.
  `NEXT_PUBLIC_*` values are build arguments because Next.js inlines them at build time.
- **Database**: `supabase db push --remote` applies the migrations. Then create two Vault
  secrets by hand, `project_url` and `secret_key`, so triggers and cron jobs can call the
  Edge Functions. Turn off "Allow public access" for Realtime.
- **Do not run `supabase config push`** with this `config.toml` against a real project:
  it would copy the test OTP numbers to it. A hosted project that has them must stay
  demo-only.
- **Edge Functions**: `supabase functions deploy`, and set the push variables with
  `supabase secrets set`.
- **Roster integration**: set the `ROSTER_*` variables and `WEB_APP_URL` with
  `supabase secrets set`, and register `<WEB_APP_URL>/integrations/callback` as the
  redirect URI at the provider. Without them the page says the integration is not
  configured. There is no real provider to point them at; DemoShift is a mock.

## Differences from the plan

Decisions D1–D8 in [PLAN.md](PLAN.md) were taken as recommended. Other changes:

| Plan                                          | Implemented                                               | Why                                                            |
| --------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------- |
| Supabase CLI 3.0.0, Next 16.4.5               | CLI 3.1.0, Next 16.4.6                                    | Newer patch releases were out                                  |
| Node 26                                       | Node 24                                                   | Matches the development machine; Expo supports both            |
| Default Supabase ports                        | Ports 553xx                                               | Another local Supabase project uses 543xx on the same machine  |
| `shifts.shift_date` set by a trigger          | Generated column                                          | Cannot go out of sync with `starts_at`                         |
| `notification_log` columns as listed          | Added `expo_push_token`                                   | A failed receipt has to identify which token to delete         |
| Documentation only for today's visit          | Yesterday's visit is accepted too                         | A note written offline just before midnight must not be lost   |
| Realtime topics `board:` and `user:`          | Also `org:{org}:incidents`                                | Live updates on the incidents page                             |
| Four warning types                            | Also `outside_shift` and `not_on_shift`                   | Cheap and useful on the board                                  |
| —                                             | Nightly `pg_cron` job generates the coming visits         | The demo keeps working after the seeded range                  |
| Zod or handwritten validators                 | Handwritten                                               | A few small checks did not justify a dependency                |
| Custom drag sensors                           | The library's defaults                                    | They already do what the plan asked (touch delay, keyboard)    |
| Employees see only their own visits           | Plus a read-only team list with the client's name only    | Added after the first version so a team can coordinate         |
| Client data only on the day                   | Name, address and instructions from the day before        | Employees prepare for tomorrow; details still wait for the day |
| Employees read visits and clients through RLS | Through logged RPCs only                                  | Every read of client data is in the access log                 |
| Documentation (7 days) on the visit screen    | A client menu with journal, calendar, notes and incidents | The visit screen stays short; history is one tap away          |
| Nightly job generates 14 days ahead           | 31 days ahead                                             | The client calendar shows a month                              |

## Known gaps

- **Not verified end to end**: the native Android build and real push delivery (they need
  Expo, Firebase and OneSignal accounts). The CI workflow has since passed on GitHub Actions:
  lint, typecheck, unit and integration tests and the build run on every push to `main`
  and on pull requests.
- **Mouse and touch dragging** were checked through the keyboard path and unit tests;
  the automated browser used during development cannot produce a real pointer drag.
- **No UI yet** for managing staff, shifts, qualifications, visit plans or new clients.
  The database, RLS and RPCs support them; the seed provides the data. A visit's day
  cannot be changed; cancel it and add a new one.
- **Care records**: the web shows the latest care plan and risk assessment; earlier
  versions are kept in the database but there is no history view yet. If registering an
  upload fails, the file stays in the bucket without a row (supervisors cannot delete
  from storage); it is never listed or opened. Medications are a list for reading, not a
  medication administration record.
- **Realtime cold start**: right after the Realtime service has started, the first
  subscriber can miss a change made in the first moments. The board still cannot overwrite
  anything by mistake: every move carries a version, and a conflict reloads the board.
- **Offline**: only documentation is queued. Starting or ending a visit and reporting an
  incident need a connection. The session and drafts are stored unencrypted on the phone.
- **Edge Function hot reload on Windows**: file changes are not always picked up by the
  running container. After editing a function, run
  `docker restart supabase_edge_runtime_kotiohjaus`.
- **Roster integration**: tested only against the mock, since no real provider was
  available. A connection that must be reauthorised is fixed by disconnecting and
  connecting again. If the provider rotates a refresh token but its answer is lost on
  the way, the next refresh is refused and a supervisor has to reconnect. The board does
  not yet mark which shifts were imported.
- Travel time between visits is not modelled; route optimisation, billing, reporting and
  Kanta integration are out of scope.
