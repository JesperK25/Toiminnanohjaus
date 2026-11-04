# Kotiohjaus — Phase 0 plan

> Working name. Home-care operations system (demo / portfolio project).
> Status: **draft, waiting for approval.** No application code has been written.
> Research date: 2026-11-04. Versions below come from the npm registry on that date unless a source is cited.

**Scope:** this is a demo and portfolio project. It never stores real client or patient data, all seed and test data is fictional, and there is **no field for a Finnish personal identity code (henkilötunnus)**. The system follows health-care security principles (need-to-know access, access logging, immutable records) but does **not** claim to meet the requirements of the Act on the Processing of Client Data in Healthcare and Social Welfare (703/2023).[35] The README will say so.

---

## 1. Research findings

### 1.1 Versions to pin

| Package | Version | Note |
|---|---|---|
| Node.js | 26.x (dev machine: 26.7.0) | Expo tooling requires Node 22.13+, 24.3+ or 26+. Odd-numbered majors are not supported.[1] |
| `next` | 16.4.5 | 16.4 ships React 19.3, and new apps get Cache Components by default.[3] |
| `react` / `react-dom` | **19.3.0 (exact, both apps)** | Expo SDK 58 bundles `react@19.3.0`. Next 16.4 accepts `^19`. One copy in the monorepo. |
| `expo` | 58.0.x (SDK 58) | SDK 58 was released 2026-10-15 and includes React Native 0.88.[1] |
| `react-native` | 0.88.1 | Pinned by SDK 58. |
| `expo-router` / `expo-notifications` / `expo-sqlite` | ~58.0.30 / ~58.1.8 / ~58.0.15 | Install with `npx expo install` so versions match the SDK. |
| `@dnd-kit/react` (+ `@dnd-kit/dom`, `@dnd-kit/helpers`) | 0.5.3 (exact) | See 1.3. |
| `@supabase/supabase-js` / `@supabase/ssr` | 2.119.0 / 0.12.7 | |
| `@supabase/server` (Edge Functions, via `npm:` import) | 1.9.x | Public beta. Used for auth in Edge Functions (see 1.4). |
| `supabase` CLI (devDependency) | **3.0.0 (exact)** | Released 2026-11-02 with breaking changes.[21] |
| `react-onesignal` | 3.5.6 | |
| `jest` / `jest-expo` | 30.5.x / ~58.0.14 | `jest-expo@58` peer: `jest ^29 \|\| ^30`. |
| `typescript` | **6.0.3** | `latest` is now 7.0.2 (native compiler), but `typescript-eslint@8.72` requires `typescript <6.1.0`. The Expo SDK 58 template also uses `~6.0.3`. |

### 1.2 Next.js + Expo in one monorepo

- Expo supports npm workspaces out of the box. Since SDK 52 the Metro config detects the monorepo automatically, and a manual `watchFolders`/`extraNodeModules` setup should be removed.[2]
- Expo does not support duplicate React Native versions in one monorepo, and duplicate React versions in one app cause runtime errors.[2] **Decision:** pin `react@19.3.0` exactly in both apps, check `npm why react` in CI, and group React/Next/Expo upgrades into one PR.
- From SDK 55, `autolinkingModuleResolution` turns on automatically in monorepos, so Metro resolves the same native-module copies that autolinking links.[2]
- Next.js standalone output: in a monorepo, set `outputFileTracingRoot` to the repo root. `server.js` does not copy `public/` or `.next/static`, so the Dockerfile copies them itself.[4]
- Next 16 renamed `middleware.ts` to `proxy.ts`. Proxy runs on the Node.js runtime.[6] Supabase's SSR guide uses `proxy.ts` to refresh the session with `getClaims()`, and warns never to trust `getSession()` in server code.[22]
- Jest + Next: `next/jest` handles the transforms. Jest does not support async Server Components, so we unit-test client components and pure logic only.[5]

### 1.3 dnd-kit: which API?

- dndkit.com now labels `@dnd-kit/core` as **legacy** and recommends the new version (`@dnd-kit/react`).[8] On npm, `@dnd-kit/core` was last published 2024-12-05. `@dnd-kit/react` is at 0.5.3 (2026-10-31).
- The new API registers `PointerSensor` (mouse, touch, pen) and `KeyboardSensor` on every `DragDropProvider` automatically. Activation constraints can depend on the pointer type, for example a longer delay on touch so scrolling still works.[7] This covers the "mouse, touch and keyboard" requirement without custom sensors.
- Multi-column boards: use `useSortable` with a `group` per column, `useDroppable` on each column so empty columns accept drops (`CollisionPriority.Low`), and the `move` helper from `@dnd-kit/helpers`.[10] The `OptimisticSortingPlugin` reorders the DOM during the drag. The final position comes from `source.initialIndex/initialGroup` versus `index/group` in `onDragEnd`.[11]
- Risk: the library is still 0.x, and minor versions break things (v0.4.0, April 2026, redesigned the event type system).[9]
- **Recommendation:** use `@dnd-kit/react@0.5.3` with an exact pin. Keep all move/reorder logic in pure functions in `packages/shared`, so the library is only a thin adapter (`onDragEnd` → `moveVisit`). *Alternative:* the legacy `@dnd-kit/core@6.3.1` + `@dnd-kit/sortable@10`. It is stable, but the docs mark it legacy and it has had no releases for almost two years. **→ Decision needed (D2).**

### 1.4 Supabase: corrections to the spec

| Spec says | Current docs say | Proposal |
|---|---|---|
| "`service_role` key only in Edge Functions" | Supabase is deprecating `anon` and `service_role` by the end of 2026. Use the **publishable** key (`sb_publishable_…`) in clients and the **secret** key (`sb_secret_…`) on servers and in Edge Functions.[15] | Same rule, new names: the publishable key goes in clients, and the secret key exists only in Edge Functions, Vault and CI. |
| "Function called by a Database Webhook checks a shared secret from a header" | The documented pattern: a trigger reads the project URL and secret key from **Vault** and calls the function with `pg_net`, sending the key in the `apikey` header. The function sets `verify_jwt = false` and uses `withSupabase({ auth: 'secret' })`.[17][16] The cron pattern is the same, and the docs say not to use the publishable key there.[18] | Follow the docs. The "shared secret" is the project secret key, read from Vault, so it is never written into migrations. |
| Edge Functions "check JWT and role" | `withSupabase({ auth: 'user' })` validates the user JWT (keep the platform `verify_jwt = true`) and returns an RLS-scoped client plus an admin client.[16] | User-facing functions use `auth: 'user'` and then check the role **in the database** (RPC/RLS), not in TypeScript. |
| Realtime for concurrent editing | Broadcast is recommended over Postgres Changes for scalability and security. `realtime.broadcast_changes()` from a trigger sends to a **private** channel that is authorised by RLS on `realtime.messages`.[19][20] | Use Broadcast with a trigger and private topics (section 7). |
| Supabase CLI | v3 (2026-11-02): commands target the **local** stack by default, hosted changes need `--remote`, and CI needs `--yes`. `[inbucket]` is now `[local_smtp]`.[21] | Pin `supabase@3.0.0` as a root devDependency and pin it in CI too. Fall back to the v2 stable channel if v3 is blocking. |

### 1.5 Phone OTP (Twilio Verify) and test numbers

- `config.toml` has a `[auth.sms.twilio_verify]` provider (`account_sid`, `message_service_sid` = Verify Service SID, `auth_token`). The auth token is read from the environment with `env(...)` and is never committed.[12]
- `[auth.sms.test_otp]` maps phone numbers to fixed codes.[12] **Auth needs an SMS provider enabled even for test numbers**, but placeholder credentials work locally. Write numbers without `+` and with the country code. The resend wait defaults to 5 s (`[auth.sms] max_frequency`).[13]
- ⚠️ `supabase config push` copies `test_otp` to the hosted project with a 10-year expiry.[13] So the hosted config must not include test numbers, or the hosted project must stay demo-only.
- OTPs are 6 digits and must be verified within 60 seconds.[14]
- **Demo/test numbers come from Ofcom's drama range** (`+44 7700 900000–900999`). These numbers are never allocated to real subscribers,[34] so a misconfiguration can never send an SMS to a real person.
- A Twilio trial can only send codes to **verified** numbers, at most five.[33] That is enough for one real-device demo.

### 1.6 Push notifications

**Expo Push → employees (Android first)**
- `getExpoPushTokenAsync({ projectId })` needs the EAS `projectId`, so an Expo account is required. Push works on a physical device or on an emulator with Google Play services.[30]
- Android delivery uses FCM V1. You need a Firebase project, a service-account key uploaded to EAS, and `google-services.json` in the app config.[31]
- One request can carry up to 100 messages, and one receipt request up to 1000 ids. Receipts are cleared after 24 h. Tokens that return `DeviceNotRegistered` must stop receiving pushes. The limit is 600 notifications per second per project. Optional "enhanced security" requires an access token on every send.[29]
- `eas build --local` is not supported on Windows. Either build in the EAS cloud or use `npx expo run:android` with Android Studio.[32]

**OneSignal Web Push → supervisors**
- Use `react-onesignal`. Initialise it in a client component and serve `OneSignalSDKWorker.js` from `public/`, preferably on a sub-path (`/onesignal/`) through `serviceWorkerPath`/`serviceWorkerParam`. React StrictMode makes it initialise twice in development.[25]
- For localhost, use a **separate OneSignal app** with `allowLocalhostAsSecureOrigin: true`.[28]
- ⚠️ **OneSignal Identity Verification does not support the Web SDK.**[26] Any browser can call `OneSignal.login(<someone's uuid>)`, and tags are also set by the client. **Mitigations:** (1) the server targets recipients with `include_aliases.external_id`, using a list computed from **our database** (the API accepts up to 20,000 aliases per request),[27] and never with tag filters; (2) push payloads contain **no client names or health data**, only a time, team and deep link, and the linked page requires login. Tags `org_id`/`team_id` are still set for dashboard segmentation, as the spec asks, but are never used for targeting.

---

## 2. Accounts and keys

| Service | What is needed | MVP? | Where it's stored |
|---|---|---|---|
| **Docker Desktop** (WSL2) | Installed (29.6.1). The engine was **not running** when checked. | ✅ required | — |
| **GitHub** | Repo + Actions | ✅ required | — |
| **Expo / EAS** | Account, EAS project (`projectId`), cloud dev build | ✅ required (push tokens need `projectId`) | `app.config.ts` (projectId is not secret), optional `EXPO_ACCESS_TOKEN` → Supabase secrets |
| **Firebase (FCM V1)** | Project + Android app + service-account JSON (uploaded to EAS) + `google-services.json` | ✅ required for Android push | Service account: only in EAS. `google-services.json`: gitignored, supplied as an EAS file env var. |
| **OneSignal** | 2 web apps (localhost + prod), App ID, App API key | ✅ required (supervisor web push) | `NEXT_PUBLIC_ONESIGNAL_APP_ID` (public), `ONESIGNAL_API_KEY` → `supabase secrets set` / `supabase/functions/.env` |
| **Supabase (hosted)** | Free project | ⚪ recommended, not required. Everything runs locally. A hosted project makes physical-device testing (HTTPS) and a live demo easier. | Publishable key → app env. Secret key → Vault + functions. |
| **Twilio** | Account + Verify Service (Account SID, Auth Token, Verify Service SID) | ⚪ optional. Dev/test/CI use test OTP numbers. Needed only to demo a real SMS. | `TWILIO_*` → `.env` (local) / hosted Auth settings |
| **Apple Developer** | — | ❌ not now (iOS is optional) | — |
| **Android phone** | Developer options + USB debugging | ✅ for the "done" demo | — |

---

## 3. Architecture

```mermaid
flowchart LR
  subgraph Clients
    W["Supervisor web app<br/>Next.js 16 · dnd-kit · OneSignal Web SDK"]
    M["Employee mobile app<br/>Expo SDK 58 dev build · expo-notifications"]
  end

  subgraph Supabase
    AUTH["Auth<br/>phone OTP via Twilio Verify<br/>(test OTP numbers in dev/CI)"]
    PG[("PostgreSQL<br/>RLS on every table<br/>RPCs · triggers · pg_cron · pg_net · Vault")]
    RT["Realtime<br/>private Broadcast channels"]
    EF["Edge Functions (Deno)<br/>publish-list · send-announcement<br/>notify-visit-changed · notify-incident<br/>check-late-visits · check-push-receipts"]
  end

  EXPO["Expo Push API"]
  OS["OneSignal REST API"]
  FCM["FCM"]
  BROWSER["Supervisor's browser<br/>(service worker)"]

  W -- "publishable key + user JWT<br/>PostgREST / RPC" --> PG
  M -- "publishable key + user JWT<br/>PostgREST / RPC" --> PG
  W -- "functions.invoke (user JWT)" --> EF
  M --> AUTH
  W --> AUTH
  PG -- "broadcast_changes()" --> RT
  RT -- "board:{org}:{team}:{date}" --> W
  RT -- "user:{uid}" --> M
  PG -- "pg_net + secret key from Vault<br/>(webhook triggers, pg_cron)" --> EF
  EF -- "secret key (admin client)" --> PG
  EF -- "EXPO_PUSH_API_URL" --> EXPO --> FCM --> M
  EF -- "ONESIGNAL_API_URL" --> OS --> BROWSER
```

**Principles**
1. **The database is the only authority.** All authorisation lives in RLS, RPCs and column grants. Edge Functions call the database **as the user** for anything that needs authorisation, and use the admin client only for fan-out (recipient lookups, logging).
2. **Sensitive reads go through RPCs that write the access log.** RLS can filter reads but cannot log them, so sensitive fields have no direct `SELECT` path (section 5).
3. **Business logic that the UI also needs lives in pure TypeScript** (`packages/shared`): drag moves, validation warnings, workload. The SQL RPCs enforce the same invariants on the server, and tests cover both.
4. **The architecture leaves room for the out-of-scope features:** route optimisation (geocode columns can be added to `clients`), billing and reporting (append-only tables already exist), Kanta and an open API (`org_id` everywhere, versioned RPCs).

### 3.1 Repository layout

```
kotiohjaus/
├─ apps/
│  ├─ web/                 Next.js 16 (App Router), Dockerfile (standalone)
│  └─ mobile/              Expo SDK 58, Expo Router, dev build
├─ packages/
│  └─ shared/              database.types.ts (generated), domain types, validation,
│                          board logic (moveVisit, reorder, validateAssignment,
│                          calculateWorkload, copyPreviousWeek), Helsinki date utils
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/          schema, RLS, RPCs, triggers, cron jobs
│  ├─ functions/
│  │  ├─ _shared/          expo.ts, onesignal.ts, recipients.ts, database.types.ts
│  │  ├─ publish-list/ … check-push-receipts/
│  │  └─ .env.example
│  └─ seed.sql
├─ tests/integration/      Jest (node): RLS, RPC, Edge Functions over HTTP, mock push servers
├─ scripts/                cross-platform Node scripts (local Vault secrets, type gen check)
├─ .github/workflows/ci.yml
├─ jest.config.ts          projects: shared, web, mobile, integration
└─ package.json            npm workspaces
```

Package manager: **npm workspaces** (the spec requires npm scripts that work on Windows). No Turborepo; root scripts use `npm run -ws --if-present`.

---

## 4. Data model (final proposal)

Changes from the spec's starting point are marked **(Δ)** with the reason.

**Conventions**
- `uuid` primary keys (`gen_random_uuid()`) and `created_at timestamptz default now()`.
- Every tenant table has `org_id`. **(Δ) Composite foreign keys** `(org_id, x_id) → parent(org_id, id)` make cross-tenant references impossible at the schema level, not only through RLS.
- All timestamps are `timestamptz`. "Today" means `(now() at time zone 'Europe/Helsinki')::date`, computed by `private.today()`.

**Enums**
- `staff_role` (`supervisor`, `employee`)
- `visit_status` (`planned`, `in_progress`, `done`, `cancelled`, `missed`)
- `incident_type` (`no_answer`, `need_help`, `other`)
- `notification_channel` (`expo`, `onesignal`)
- `notification_status` (`sent`, `delivered`, `error`, `skipped`)

**Tables**

| Table | Columns | Notes |
|---|---|---|
| `organizations` | id, name, time_zone (`'Europe/Helsinki'`) | The time zone is stored per org but MVP uses only Helsinki. |
| `teams` | id, org_id, name | unique (org_id, name) |
| `staff` | user_id (PK → auth.users), org_id, team_id null, role, full_name, title, is_active | **(Δ)** For supervisors, `team_id` means "alerts for this team"; `null` means alerts for every team. The phone number lives in `auth.users`. |
| `qualifications` | id, org_id, name | e.g. *Lääkehoitolupa* (medication permit), *Insuliinin pistäminen* (insulin injections) |
| `staff_qualifications` | org_id, user_id, qualification_id | PK (user_id, qualification_id) |
| `shifts` | id, org_id, user_id, **shift_date** (Δ), starts_at, ends_at | `shift_date` is the local date, set by trigger. unique (user_id, shift_date): one shift per day in MVP. |
| `clients` | id, org_id, team_id, full_name, street_address, postal_code, city, is_active | **Non-sensitive basics** that the list view needs. No henkilötunnus. |
| `client_details` **(Δ)** | client_id (PK), org_id, phone, access_instructions, important_notes, updated_at, updated_by | **Sensitive fields split out.** They are readable only through logging RPCs (section 5), which guarantees every read is logged. |
| `client_visit_plans` | id, org_id, client_id, weekdays smallint[] (ISO 1–7), window_start time, window_end time, duration_min, required_qualification_id, default_instructions, tasks jsonb, valid_from, valid_to, is_active | `tasks` = `[{id, label}]` |
| `visits` | id, org_id, team_id, client_id, plan_id null, visit_date, **window_start timestamptz, window_end timestamptz** (Δ), duration_min, **required_qualification_id** (Δ), instructions, tasks jsonb, assigned_to null, sort_order, status, started_at, ended_at, **late_alerted_at** (Δ), cancel_reason, version, created_at, updated_at | unique (plan_id, visit_date) makes generation idempotent. Windows are absolute instants, computed from the plan's local times, so DST is handled. The qualification is copied onto the visit so extra visits can require one too. |
| `list_publications` | org_id, team_id, visit_date, published_at, published_by | PK (team_id, visit_date) |
| `documentation` | **id (may be generated on the client)** (Δ), org_id, client_id, visit_id null, author_id, body, completed_tasks jsonb, corrects_id null, **client_created_at** (Δ), created_at | Append-only. A client-side UUID makes offline retries idempotent. |
| `incidents` | id, org_id, visit_id, reported_by, type, message, created_at, resolved_at, resolved_by | |
| `announcements` | id, org_id, team_id null (= whole org), created_by, body, created_at | |
| `access_log` | id bigint identity, org_id, user_id, client_id, visit_id null, action, created_at | `action` ∈ `view_client`, `view_documentation`. Append-only. |
| `push_tokens` | id, user_id, expo_push_token unique, platform, created_at, last_seen_at | |
| `notification_log` | id, user_id, channel, kind, status, ticket_id, error, ref_id, created_at, receipt_checked_at | `ticket_id` is used for the Expo receipt check. |

**Visit state machine** (enforced only in the `transition_visit` RPC):

```mermaid
stateDiagram-v2
  [*] --> planned
  planned --> in_progress: start (assignee, published, today)
  in_progress --> done: end (assignee)
  planned --> cancelled: supervisor
  planned --> missed: supervisor
```

**Versioning (`version`):** a trigger increments `version` whenever a **meaningful** column changes (assignee, times, instructions, tasks, status). Renumbering the siblings' `sort_order` inside the same RPC does **not** bump their versions. Otherwise every drag would invalidate the whole column for a concurrent editor. Ordering conflicts are therefore last-writer-wins, and Realtime corrects the view within about a second.

---

## 5. Security model and RLS

### 5.1 Building blocks

- **RLS is enabled on every table in `public`.** Every table has at least one explicit policy. Where no direct access is allowed, that policy is an explicit `restrictive … using (false)` deny. A catalog test asserts both rules (section 10).
- **`anon` has no table privileges** (`revoke all … from anon`). `authenticated` gets only the privileges it needs.
- **Column grants (Δ):** `authenticated` can `UPDATE visits` only on (`instructions`, `tasks`, `window_start`, `window_end`, `duration_min`, `required_qualification_id`). `assigned_to`, `sort_order`, `status`, `started_at`, `ended_at` and `version` change only through `security definer` RPCs.
- **Helper functions live in a non-exposed `private` schema.** All are `security definer`, `stable` and `set search_path = ''`, and policies call them as `(select private.fn())` so Postgres evaluates them once per statement:
  - `private.current_org_id()`, `private.current_role()`, `private.is_supervisor()`, `private.current_team_id()`. Each returns null if the staff row is missing or `is_active = false`, so access is denied.
  - `private.today()` (Helsinki date)
  - `private.is_published(team_id, date)`
  - `private.has_published_visit_today(client_id)`: the caller has a non-cancelled visit to this client today, on a published list.
- **Immutability:** `documentation` and `access_log` have no UPDATE/DELETE policies, have no UPDATE/DELETE privileges, **and** have a `before update or delete` trigger that raises an exception. The trigger also stops privileged roles. Corrections are new rows with `corrects_id`.
- Edge Functions never run unauthorised queries with the admin client. Any admin query that touches a tenant filters by the `org_id` the user-scoped RPC returned.

### 5.2 Policies per table (S = supervisor of the same org, E = employee)

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| organizations | S, E: own org | — | — | — |
| teams | S, E: own org | S | S | — |
| staff | S: org · E: own row | — (seed / later admin function) | S: org (not `org_id`, not own `role`) | — |
| qualifications | S, E: org | S | S | S |
| staff_qualifications | S: org · E: own | S | — | S |
| shifts | S: org · E: own | S | S | S |
| clients | S: org · **E: `has_published_visit_today(id)`** | S | S | — (`is_active = false`) |
| client_details | ⛔ deny all (read via RPC) | ⛔ (RPC `upsert_client_details`, S) | ⛔ | ⛔ |
| client_visit_plans | S: org | S | S | S |
| visits | S: org · **E: `assigned_to = uid` AND published** | S (extra visits) | S: grant-limited columns | — (cancel instead) |
| list_publications | S, E: org | ⛔ (RPC `publish_list`) | ⛔ | ⛔ |
| documentation | ⛔ deny all (read via RPC) | ⛔ (RPC `add_documentation`) | ⛔ + trigger | ⛔ + trigger |
| incidents | S: org · E: own reports | ⛔ (RPC `report_incident`) | S: `resolved_at/by` | — |
| announcements | S: org · E: own team or org-wide | S (via `send-announcement`) | — | — |
| access_log | S: org | ⛔ (only logging RPCs) | ⛔ + trigger | ⛔ + trigger |
| push_tokens | own rows | ⛔ (RPC `register_push_token`) | ⛔ | own rows |
| notification_log | own rows | ⛔ (service role) | ⛔ | ⛔ |
| `realtime.messages` | S: topic `board:{own org}:*` · E: topic `user:{uid}` | — | — | — |

**Need-to-know decision (D5):** the spec says an employee sees client data only on the day of a published visit. So a **future** published list (for example tomorrow, after the "list published" push) shows times, durations and visit count, while the client name and address unlock on the day itself. This is stricter but follows the spec literally. Alternative: show only the name and street address for tomorrow.

### 5.3 RPCs (all `security definer`, `search_path = ''`, explicit checks inside)

| RPC | Caller | What it does |
|---|---|---|
| `assign_visit(visit_id, assignee uuid null, target_index int, expected_version int)` | S | Checks org, version and that the assignee is an active employee. Moves the visit to the target column and index, then renumbers the source and target columns **atomically** (`for update` row locks). Returns the affected rows. A stale version raises `KO409`, a forbidden caller raises `KO403`. |
| `bulk_assign(team_id, visit_date, items jsonb)` | S | Used by "copy previous week". Validates every item and runs in one transaction. |
| `transition_visit(visit_id, to_status, expected_version, reason null)` | E (start/end own visit) · S (cancel/missed) | Enforces the state machine and sets `started_at`/`ended_at` = `now()`. |
| `update_visit_instructions(visit_id, instructions, tasks, apply_to_future bool, expected_version)` | S | If `apply_to_future` is set, also updates the plan's default instructions and future `planned` visits of the same plan. |
| `generate_visits(from date, to date, team_id null)` | S | Builds visits from plans using `insert … on conflict (plan_id, visit_date) do nothing`, which makes it idempotent. Returns the count. |
| `publish_list(team_id, visit_date)` | S | Upserts the `list_publications` row and returns per-employee counts. |
| `get_client_for_visit(visit_id)` | E | Checks own visit + published + today. Returns client + details + documentation from the last 7 days, and **writes `access_log`**. |
| `get_client(client_id)` / `get_client_documentation(client_id, from, to)` | S | Returns the data and **writes `access_log`**. |
| `upsert_client_details(client_id, …)` | S | Writes sensitive fields. |
| `add_documentation(id, visit_id, body, completed_tasks, corrects_id null, client_created_at)` | E: own visit (in_progress/done, today) · S: correction in org | Derives `org_id`/`client_id` from the visit. Idempotent on `id`. |
| `report_incident(visit_id, type, message)` | E: own visit today | |
| `register_push_token(token, platform)` / `unregister_push_token(token)` | any user | Moves a token to the current user if it changed hands. |

---

## 6. Edge Functions and notifications

All functions use `withSupabase` from `@supabase/server`.[16] External API base URLs come from env (`EXPO_PUSH_API_URL`, `ONESIGNAL_API_URL`) so tests can point them at a mock server. Expo sends go in batches of ≤100 and receipt checks in batches of ≤1000.[29]

| Function | Trigger | Auth | Does |
|---|---|---|---|
| `publish-list` | Web "Julkaise lista" (*publish list*) button | `user` (verify_jwt on) | Calls `rpc('publish_list')` **as the user** (the DB checks the role). The admin client then reads the tokens of affected employees, sends Expo pushes ("Listasi huomiselle on julkaistu – 9 käyntiä" / *your list for tomorrow is published – 9 visits*) and writes `notification_log`. |
| `send-announcement` | Web | `user` | Inserts the announcement through the user-scoped client (RLS) and pushes it to the team's employees. |
| `notify-visit-changed` | DB trigger on `visits` → `pg_net`, with the secret key from Vault[17] | `secret` (verify_jwt off) | The trigger fires only if the list is **published** and a meaningful column changed: assignee, times, instructions, or status → cancelled. Plain `sort_order` changes do not push. The function sends to the old and the new assignee. |
| `notify-incident` | DB trigger on `incidents` insert | `secret` | Sends OneSignal web push to the team's supervisors via `include_aliases.external_id`.[27] |
| `check-late-visits` | `pg_cron` every 10 min → `pg_net`[18] | `secret` | Calls `mark_late_visits()`, which finds published, still `planned` visits past `window_end` with no `late_alerted_at`, and sets that column. Then sends OneSignal pushes to the supervisors. |
| `check-push-receipts` | `pg_cron` every 15 min | `secret` | Fetches receipts for tickets between 15 min and 24 h old, updates `notification_log`, and deletes tokens that returned `DeviceNotRegistered`.[29] |

Payload rule: **no client names or health data in any push** (Expo or OneSignal). Notifications carry a time, team, count and deep link.

```mermaid
sequenceDiagram
  participant S as Supervisor (web)
  participant F as publish-list
  participant DB as Postgres
  participant X as Expo Push
  S->>F: invoke(team_id, date) with user JWT
  F->>DB: rpc publish_list (as user, RLS/role check)
  DB-->>F: counts per employee
  F->>DB: admin: push_tokens of those employees
  F->>X: POST /push/send (≤100 per batch)
  X-->>F: tickets
  F->>DB: notification_log (ticket ids)
  Note over DB,X: pg_cron → check-push-receipts → delete DeviceNotRegistered tokens
```

---

## 7. Realtime (concurrent editing)

- A trigger on `visits` calls `realtime.broadcast_changes('board:'||org_id||':'||team_id||':'||visit_date, …)`, plus `'user:'||assigned_to` for published lists.[19]
- Channels are **private**. RLS on `realtime.messages` checks `realtime.topic()`: supervisors may join `board:{own org}:…`, employees only `user:{own uid}`.[20] On a hosted project, "Allow public access" must be turned off.[20]
- The web board subscribes to the topic for the current day and team. An incoming change merges into board state unless the change is our own pending optimistic operation (matched by visit id + version).

---

## 8. Drag-and-drop board (supervisor web)

### 8.1 Component structure

```
app/(supervisor)/schedule/[date]/page.tsx      Server Component: auth check, initial data
└─ <ScheduleBoard initial={…}>                 'use client' – DragDropProvider (@dnd-kit/react)
   ├─ <BoardToolbar>
   │  ├─ <DateNavigator>                       ← / today / →, URL = source of truth
   │  ├─ <TeamFilter>
   │  ├─ <CopyPreviousWeekButton>              confirm dialog → copyPreviousWeek() → bulk_assign
   │  └─ <PublishButton>                       state: unpublished / published at hh:mm
   ├─ <UnassignedColumn>                       useDroppable(group 'unassigned'), sorted by window
   │  └─ <VisitCard>*                          useSortable({id, index, group})
   ├─ <EmployeeColumn>*                        one per employee on shift
   │  ├─ <ColumnHeader>                        name, shift hh:mm–hh:mm, qualifications
   │  ├─ <WorkloadMeter>                       calculateWorkload()
   │  └─ <VisitCard>*                          window · client · duration · <WarningBadges>
   ├─ <VisitInstructionsPanel>                 side sheet: text + task list + "Päivitä myös tulevat käynnit"
   └─ <Toaster> + aria-live announcer
hooks: useBoardState (useReducer over shared pure functions),
       useAssignVisit (optimistic + rollback), useBoardRealtime(topic)
```

### 8.2 Pure functions (`packages/shared/board`) — tested first

| Function | Contract |
|---|---|
| `moveVisit(board, visitId, toColumn, toIndex)` | Returns a new board. Renumbers the source and target columns. Unassigned is always sorted by window, so its index is ignored. Moving to the same place is a no-op. Returns an error for an unknown id or column. |
| `reorder(list, from, to)` | Generic, immutable. |
| `validateAssignment(visit, column, shift, qualifications)` | Returns warnings (never blocks): `overlap` (time windows intersect with another visit in the column), `missing_qualification`, `exceeds_shift` (sum of durations > shift length), `missing_instructions`. |
| `calculateWorkload(visits, shift)` | `{ totalMin, shiftMin, ratio, level: 'ok' \| 'high' \| 'over' }`. Travel time is not modelled (route optimisation is out of scope). |
| `copyPreviousWeek(current, previousWeek, shiftsToday)` | Matches by `plan_id`. Assigns to the same employee **if they are on shift**, keeping their relative order. Touches only currently **unassigned** visits, so existing work is never overwritten. Everything else stays unassigned. |

### 8.3 Optimistic flow

1. `onDragEnd` → if `event.canceled`, do nothing. Otherwise read `initialGroup/initialIndex` and `group/index` from the source.[11]
2. Snapshot the state, then `dispatch(moveVisit(…))` so the UI updates immediately.
3. Call `rpc('assign_visit', { expected_version })`.
4. On success, replace the affected rows with the server rows (new versions).
5. On error, **roll back to the snapshot** and show a visible toast. A version conflict (`KO409`) shows "Toinen esihenkilö muutti tätä käyntiä – näkymä päivitettiin" (*another supervisor changed this visit – the view was refreshed*) and refetches the board.

Keyboard: the default `KeyboardSensor`.[7] Touch: delay-based activation (about 250 ms) so tablets can still scroll.[7]

---

## 9. Employee mobile app (Expo Router)

```
app/_layout.tsx                 session gate, notification handlers, role gate (supervisor → "use the web app")
app/(auth)/phone.tsx, verify.tsx
app/(app)/index.tsx             today's list (published, ordered), pull-to-refresh, user:{uid} realtime
app/(app)/visit/[id].tsx        window, client, address → maps app, instructions, important notes,
                                access instructions, last 7 days of documentation (get_client_for_visit),
                                big "Aloita käynti" / "Päätä käynti" (start / end visit) buttons
app/(app)/visit/[id]/document.tsx   free text + task checkboxes; draft saved locally on every change
app/(app)/visit/[id]/incident.tsx   "Asiakas ei avaa ovea" (client doesn't open the door) / "Tarvitsen apua" (I need help) / other
app/(app)/announcements.tsx
lib/outbox.ts                   expo-sqlite queue; flushes on NetInfo reconnect and app focus;
                                idempotent via client UUID; cleared on logout
```

- Session storage follows Supabase's Expo guide (localStorage polyfill from `expo-sqlite`). A SecureStore-backed encrypted store is optional.
- Offline drafts are not encrypted in MVP. That is acceptable for fictional data and is called out in the README as a production gap.
- Big touch targets (≥ 48 dp), status shown with colour **and** text, Finnish UI strings in one `fi.ts` per app (no i18n library).

---

## 10. Testing (Jest)

**Projects:** `shared` (node), `web` (`next/jest` + jsdom + RTL), `mobile` (`jest-expo` + RNTL), `integration` (node, `--runInBand`, local stack).

**Integration auth:** in `globalSetup`, each test user signs in **once** through the test OTP flow (real JWTs, no mocking), and the sessions are reused. Test org B users are created with the admin API in `globalSetup`, with test numbers in the drama range in `config.toml`. If the stack is not running, `integration` **fails** with a clear message. Nothing is skipped.

**RLS / RPC tests (written before any UI):**
1. A user in org A sees nothing from org B (every table + RPCs).
2. An employee does not see an unpublished list.
3. An employee does not see another employee's visits.
4. An employee does not see a client without a published visit today, and no longer sees them when the visit was yesterday. Time is simulated through data, not clock mocking.
5. Documentation cannot be updated or deleted, not even by its author, and not even with the service role (trigger).
6. An employee cannot document another employee's visit.
7. `get_client_for_visit` writes an `access_log` row, and the log cannot be updated or deleted.
8. `assign_visit` rejects a stale version and rejects a call from an employee.
9. A user sees only their own `push_tokens` rows.
10. **(+)** Catalog test: every `public` table has RLS enabled and ≥1 policy, and every `security definer` function has `search_path=''`.
11. **(+)** An employee cannot change `status/assigned_to` directly (column grants), and invalid state transitions are rejected.
12. **(+)** `anon` reads nothing. An employee cannot call supervisor RPCs (`generate_visits`, `publish_list`).
13. **(+)** `generate_visits` is idempotent, and DST days produce correct windows.

**Edge Functions over HTTP:** `supabase start` serves functions at `localhost:54321/functions/v1`.[24] The Jest integration project starts a **mock HTTP server** for the Expo and OneSignal APIs, and functions reach it through `EXPO_PUSH_API_URL` / `ONESIGNAL_API_URL` (`host.docker.internal`). Tests check batching, `DeviceNotRegistered` token deletion, recipient selection and auth modes (missing or wrong key → 401). No real pushes or SMS are ever sent.

---

## 11. Environment, secrets, CI

- `.env.example` files: root (Twilio placeholders for `config.toml` `env()`), `apps/web`, `apps/mobile`, `supabase/functions`. All `.env*` files except examples are gitignored, and so is `google-services.json`.
- Local Vault secrets (project URL + local secret key) are written by `scripts/setup-local-secrets.mjs`, which reads `supabase status -o json`. They are never in migrations or seed files.
- Types: `supabase gen types typescript` (local by default in CLI v3)[23][21] writes to `packages/shared` and `supabase/functions/_shared`. CI fails if the output differs.
- **CI** (`ubuntu-latest`): checkout → setup-node 26 → setup-cli (pinned 3.0.0) → `supabase start` (without studio/imgproxy and other unused services) → `supabase db reset` → local secrets → `npm ci` → lint → typecheck → types-up-to-date check → Jest (all projects) → `docker build` for `apps/web`. Mobile in CI: lint + typecheck + Jest only. Native builds run manually in EAS.

---

## 12. Risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | Supabase CLI **v3.0.0 is two days old** and has breaking changes; many online examples are v2-style.[21] | Medium | Pin exactly; fall back to v2 stable; follow docs, not blog posts. |
| R2 | `@dnd-kit/react` is 0.x, and minors have broken things.[9] | Medium | Exact pin; logic in pure functions; adapter layer is small. |
| R3 | A duplicate React/RN copy in the monorepo causes runtime errors.[2] | High | React 19.3.0 pinned exactly in both apps; `npm why react` check in CI. |
| R4 | OneSignal web identity can be spoofed (no Identity Verification on web).[26] | Medium (privacy) | DB-computed external_id targeting; no personal data in payloads; login-gated deep links. |
| R5 | Docker → host networking for mock servers differs between Docker Desktop (Windows) and the Linux CI runner. | Medium | Use `host.docker.internal`; fallback: run the mock as a container on the Supabase network. Verified in Phase 1. |
| R6 | A physical Android device can't reach local Supabase (LAN IP, Windows firewall, Android cleartext policy). | Medium | Use a hosted Supabase free project for device testing (HTTPS), or `adb reverse` over USB. |
| R7 | Seeding `auth.users` with SQL depends on Auth internals. | Low–Med | Covered by an integration test (OTP sign-in for seeded users); fallback: Node seed script with the admin API. |
| R8 | Test OTP numbers leak to a hosted project via `config push` (10-year expiry).[13] | Medium | Drama-range numbers; README warning; the hosted project is demo-only. |
| R9 | `enable_signup = false` might block test-OTP sign-in for users who already exist. | Low | Verify in Phase 3; fallback: keep signup on, clients send `shouldCreateUser: false`, and a user without a staff row gets no access at all (RLS). |
| R10 | Windows path length for local Android builds (deep `node_modules`). | Low | Prefer EAS cloud builds; keep the repo path short. |
| R11 | Notification noise from edits after publication. | Low | Only meaningful changes push; `sort_order` changes don't. Add an outbox with 1-minute coalescing if needed. |
| R12 | Time zones and DST in generation, "today" and late checks. | Medium | `timestamptz` windows; `private.today()`; dedicated DST tests (e.g. 2027-03-28 and 2027-10-31). |
| R13 | TypeScript 7 is `latest` but the lint toolchain doesn't support it. | Low | Pin 6.0.3. |
| R14 | Twilio trial: verified numbers only (max 5), 30-day trial.[33] | Low | Test OTP covers dev/CI; Twilio is only for the live demo. |
| R15 | Next 16.4 enables Cache Components by default.[3] | Low | All authenticated pages are dynamic; data is fetched per request. Verified in Phase 1. |

---

## 13. Decisions needed before Phase 1

- **D1 – Location and name:** `C:\Users\jespe\Documents\projektit\kotiohjaus`, npm scope `@kotiohjaus/*`?
- **D2 – dnd-kit:** new `@dnd-kit/react@0.5.3` (recommended) or legacy `@dnd-kit/core@6.3.1`?
- **D3 – Supabase spec corrections (1.4):** new API keys, Vault + secret-key webhook auth, Broadcast Realtime, CLI v3 pinned.
- **D4 – Data model changes:** `client_details` split, timestamptz windows, composite FKs, `private` helper schema, column grants, version semantics.
- **D5 – Need-to-know for future lists:** no client info until the day itself (strict, recommended) or name + street only?
- **D6 – Extra dependencies** (small, standard): `@dnd-kit/helpers`, `@supabase/ssr`, `@supabase/server`, `react-onesignal`, `expo-sqlite`, `@react-native-community/netinfo`, `expo-dev-client`, Testing Library packages, `eslint` + `typescript-eslint` + `prettier`. **Zod** for shared validation, or handwritten validators?
- **D7 – Hosted Supabase project** for device testing and a live demo: yes or later?
- **D8 – Documentation language:** this plan and the README in English (as the spec says for the README), with the UI in Finnish.

---

## Sources

- [1] https://expo.dev/changelog/sdk-58 — Expo SDK 58 changelog
- [2] https://docs.expo.dev/guides/monorepos — Expo: Work with monorepos
- [3] https://nextjs.org/blog/next-16-4 — Next.js 16.4 release
- [4] https://nextjs.org/docs/app/api-reference/config/next-config-js/output — Next.js: output (standalone)
- [5] https://nextjs.org/docs/app/guides/testing/jest — Next.js: Jest setup
- [6] https://nextjs.org/docs/app/api-reference/file-conventions/proxy — Next.js: proxy.ts
- [7] https://dndkit.com/react/guides/sensors — dnd kit: Configuring sensors (React)
- [8] https://dndkit.com/legacy/introduction/installation — dnd kit legacy: Installing @dnd-kit/core
- [9] https://dndkit.com/changelog — dnd kit changelog
- [10] https://dndkit.com/react/guides/multiple-sortable-lists — dnd kit: Multiple sortable lists
- [11] https://dndkit.com/react/guides/sortable-state-management — dnd kit: Managing sortable state
- [12] https://supabase.com/docs/guides/local-development/cli/config — Supabase CLI config reference
- [13] https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/testing-auth-flows.mdx — Supabase docs: Testing auth flows (source)
- [14] https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/phone-login.mdx — Supabase docs: Phone login (source)
- [15] https://supabase.com/docs/guides/getting-started/api-keys — Supabase: API keys
- [16] https://supabase.com/docs/guides/functions/auth — Supabase: Securing Edge Functions
- [17] https://supabase.com/docs/guides/database/webhooks — Supabase: Database Webhooks
- [18] https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/functions/schedule-functions.mdx — Supabase docs: Scheduling Edge Functions (source)
- [19] https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/realtime/subscribing-to-database-changes.mdx — Supabase docs: Subscribing to database changes (source)
- [20] https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/realtime/authorization.mdx — Supabase docs: Realtime authorization (source)
- [21] https://supabase.com/changelog/supabase-cli-v3 — Supabase CLI v3 breaking change
- [22] https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/auth/server-side/creating-a-client.mdx — Supabase docs: Creating an SSR client (source)
- [23] https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/api/rest/generating-types.mdx — Supabase docs: Generating types (source)
- [24] https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/functions/development-environment.mdx — Supabase docs: Edge Functions dev environment (source)
- [25] https://documentation.onesignal.com/docs/en/react-js-setup.md — OneSignal: ReactJS and NextJS setup
- [26] https://documentation.onesignal.com/docs/en/identity-verification.md — OneSignal: Identity verification
- [27] https://documentation.onesignal.com/reference/push-notification.md — OneSignal API: Create push notification
- [28] https://documentation.onesignal.com/docs/en/web-push-custom-code-setup.md — OneSignal: Custom code web push setup
- [29] https://docs.expo.dev/push-notifications/sending-notifications — Expo: Send notifications with Expo Push Service
- [30] https://docs.expo.dev/push-notifications/push-notifications-setup.md — Expo: Push notifications setup
- [31] https://docs.expo.dev/push-notifications/fcm-credentials.md — Expo: FCM V1 credentials
- [32] https://docs.expo.dev/build-reference/local-builds.md — Expo: Local builds
- [33] https://www.twilio.com/docs/usage/trials/try-out-verify.md — Twilio: Try out Verify (trial)
- [34] https://www.ofcom.org.uk/phones-and-broadband/phone-numbers/numbers-for-drama — Ofcom: Numbers for drama
- [35] https://www.finlex.fi/en/legislation/2023/703 — Finlex: 703/2023
