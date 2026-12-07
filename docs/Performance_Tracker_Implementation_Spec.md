# Performance Tracker implementation specification

Version 1.1 · 7 December 2026 (roadmap scope update; original first-release baseline retained)

**Status:** Product decisions confirmed through the specification interview. This is the implementation baseline for the first release. Provider approval, live-account integration proofs, and deployment checks remain delivery gates; they have not been completed by writing this specification.

## 1. Outcome and ownership of responsibilities

Build a private health and training data hub for Daniel and his girlfriend. It synchronizes tracker data, provides a responsive browser dashboard, and supplies structured, authenticated, read-only context to their independent Hermes agents.

The first end-to-end success is a user's Hermes agent retrieving their Hevy history, assessing recorded training volume, and offering an evidence-based insight when warranted. An accurate finding that no change is supported is acceptable. The app supplies reliable data and descriptive calculations; it does not produce coaching recommendations.

| Responsibility | Owner |
|---|---|
| Provider authentication, synchronization, normalization, provenance, history, descriptive metrics, dashboard | Performance Tracker |
| Goals, personal preferences for coaching, check-ins, conversations, memory, reasoning, recommendations, briefings | Each user's Hermes setup |
| Calendar, task, habit and meal workflows | External tools and Hermes |
| Infrastructure administration and debugging | Daniel |

Daniel uses an iPhone, a Huawei watch, Hevy, and an existing VPS-hosted Hermes agent through Telegram and Hermes Conduit. His girlfriend uses an iPhone, Apple Watch, Oura ring, Hevy, and her own Hermes instance. App data and machine credentials are separate for each person. Infrastructure administrator access for debugging is accepted; no additional debugging approval feature is required.

## 2. Scope and settled decisions

### First release

- Two manually invited users, with independent accounts and data isolation.
- Responsive React/TypeScript PWA, usable without installation and installable on iPhone.
- Hevy as the only implemented provider.
- Initial import of the preceding 90 days; subsequent history accumulates without rolling deletion.
- Automatic updates, manual refresh, and daily reconciliation.
- Target new workouts visible within 15 minutes after provider availability under normal operation. This is a pilot target, not an availability guarantee.
- Overview, Workout history, and Connections/settings views.
- Detailed records and deterministic summaries accessible to external agents.
- Independently issued, revocable, user-bound read-only agent credentials.
- Provider disconnect removes credentials and imported provider data; account deletion removes app data and machine access.
- Application infrastructure ceiling of EUR 20/month, excluding existing subscriptions, agent/model usage, and the already-running Hermes infrastructure.

### Excluded from this release

No in-app AI, chat, coaching profile or goals store; check-in workflow; calendar integration; workout editor; routine/program editor; habit, task or meal logger; social/sharing feature; partner dashboard; native mobile application; universal readiness score; generic provider proxy; arbitrary SQL tool; or write tool for agents.

Apple Health and Oura remain roadmap connectors, and Huawei-origin data remains required. The approved next connector is a dedicated iPhone HealthKit companion for sleep, steps, active energy and resting heart rate where actually available. Huawei Health → Apple Health is the preferred path; defer a direct Huawei cloud connector unless this path misses required coverage. The dashboard remains a PWA. These additions are scoped in [Apple Health companion and agent context scope](Apple_Health_And_Agent_Implementation_Scope.md), which distinguishes agreed choices from unproven device/provider details.

### Explicit review item

**Review historical backfill after the pilot:** consider configurable or full history instead of the initial 90-day import. Keep the importer resumable and its cutoff configurable internally, but do not expose older-history import in the first release. The initial cutoff is fixed per connection and never advances as a retention cutoff.

## 3. Delivery gates and technical evidence

Coding agents may build the local foundation with synthetic fixtures while resolving gates. Do not ingest real provider data or claim a usable pilot before the applicable gates pass. Record evidence in `docs/provider-feasibility.md`; keep actual credentials and identifiable health payloads outside Git.

| Gate | Required evidence | Failure behavior |
|---|---|---|
| G0: permitted Hevy use | Confirm the intended private analytics companion, normalized storage, and requested Hermes analysis fit Hevy's terms and applicable approval/testing conditions. Include intended AI providers, retention and deletion behavior. | Stop the live Hevy rollout. Report the blocker; do not silently substitute scraping, another person's key, or an unofficial API. |
| G1: usable Hevy contract | A real authorized account proves workout history, pagination, exercise metadata, units, set types, 90-day coverage, and a workable incremental/reconciliation mechanism. Capture schema-derived redacted fixtures. | Update mapping evidence or escalate a product limitation before implementing unsupported calculations. |
| G2: identity and read-only access | Both intended app identities can sign in; Hevy OAuth read scopes work within permitted testing; each Hermes instance can invoke the bundled read tools with its own app credential. | Do not distribute broader credentials or claim isolation without the negative tests. |
| G3: operations | Target project supports the required scheduling; backup destination and credentials are available; an encrypted backup can be restored; deletion can purge app-controlled copies; estimated and measured usage fit the budget. | Continue local tests; keep the hosted pilot closed until the missing operational requirement is resolved. |

Hevy currently documents both personal keys and OAuth. **Use OAuth with read-only scopes as the implementation baseline**, replacing the original draft's default of per-user personal keys. Request `read-workout` and `read-exercise`; add no `modify-*` scope. Request other scopes only when a defined feature requires them. Creator eligibility, user entitlements, approval, token behavior, and test-account permissions must be checked during G0/G1. Hevy's developer overview describes limited preapproval testing; this is not a blanket exemption from its terms. [H1–H3]

Hevy also offers an official MCP service. It can help establish a coaching baseline if authorized, but it does not replace this project's dashboard or normalized context contract. Its write tools must not be exposed as part of this app's read-only integration. Do not infer Hermes compatibility or suitable authorization from the existence of the endpoint alone. [H4]

## 4. Architecture and repository

| Component | Choice |
|---|---|
| Frontend | React, TypeScript, Vite, `vite-plugin-pwa`; lightweight charts |
| Static hosting | Cloudflare Pages Free |
| Browser identity | Supabase Auth; Google and Microsoft OAuth as in the original draft |
| Persistence | Supabase Postgres with RLS and database constraints |
| Privileged processing | Supabase Edge Functions; TypeScript/Deno |
| Scheduling | Supabase-supported Postgres scheduling invoking authenticated worker functions; verify on the selected project |
| Agent contract | Versioned read-only HTTP API plus a bundled thin MCP adapter |
| Hermes deployment | Run the adapter as a local stdio MCP process on each existing Hermes VPS; it calls the hosted API over HTTPS |
| Observability | Structured function errors and minimal sync metadata; no paid monitoring dependency |

The local adapter is a packaging choice that avoids operating another public server. It contains no health database, coaching memory, provider authentication, synchronization logic, or independent calculations. Use a maintained MCP SDK and pin dependencies at implementation. Hermes documents local MCP processes and authenticated remote integrations; verify the installed Hermes versions during G2. [M1]

Use one repository with these responsibilities: `apps/web`, `packages/contracts`, `packages/metrics`, `packages/hermes-mcp`, `supabase/migrations`, `supabase/functions`, `tests`, `scripts`, and `docs`. Contracts and metric definitions must not drift between the UI, API and adapter. Test shared calculation code in the actual runtimes that import it.

Develop with local Supabase and synthetic data. Deploy one hosted production Supabase project and one Pages production site. Frontend previews use fixtures or an explicitly configured development backend, never production health data by default. Keep production OAuth redirects exact; do not grant wildcard feature-preview callbacks.

Choose an available EU database region, preferably Frankfurt, at provisioning. This is a placement choice, not a claim of end-to-end EU-only processing: Hermes, model providers, OAuth providers and edge services have separate processing arrangements. Paid staging, extra queue/cache services, and a generic integration framework are unnecessary for this pilot.

## 5. User experience

### Sign-in and enrollment

A maintainer manually adds each normalized email to an invite allow-list. The application enrolls a profile only for a trusted, verified identity matching an active invitation. Email normalization trims whitespace and handles case; it must not invent equivalence by stripping dots or plus tags. Verify the selected identity providers' email/verification behavior in G2.

Unknown identities receive a generic access-not-granted screen and no health data. Invitation revocation denies subsequent browser and agent requests even when an existing login JWT has not expired. Sign-out clears all in-memory data and cached queries.

Profiles contain only application settings: display name, IANA timezone and preferred display units. They do not contain coaching goals, medical questionnaires or check-in entries.

### Overview

Show data coverage/freshness, recent workouts, weekly frequency, and a selectable exercise's recorded sets, repetitions and load trends. Default to the preceding 28 local calendar days, including today; offer 7, 28, 90 days and custom dates within retained coverage. Weekly buckets start Monday in the selected profile timezone. Show empty, loading, partially imported, stale and reconnect states distinctly.

Do not display unavailable health panels as if values were zero. There is no readiness badge or recommendation card. A comparison uses equal adjacent periods and marks incomplete coverage; a short import must not masquerade as a decline in activity.

### Workout history

List by local start time, newest first. Filter by dates and exercise; expose source labels and workout details including logged exercises and sets. Source names/notes are text, never executable markup. There is no editing or workout creation. Selecting a record provides a stable app reference that also appears in agent results.

### Connections and settings

Connect Hevy through its authorized flow; show connection state, coverage, import progress, last attempt, last successful refresh, last reconciliation, and a clear retry/reconnect action. Manual refresh schedules bounded work and returns status promptly; it must not keep the browser waiting for a full backfill.

Agent access controls let an owner create a labeled credential, view metadata, revoke it, and obtain an example Hermes configuration. Reveal a new secret once. Provider disconnect and account deletion require confirmation describing what will be removed. Show cleanup-pending or cleanup-failed states until deletion is complete.

### PWA and offline behavior

Cache only the app shell and static assets. Do not persist health responses in service-worker caches, IndexedDB, localStorage or offline exports. Supabase login-session persistence is distinct from health-data caching and may use the SDK's supported mechanism. Set sensitive responses to `Cache-Control: no-store`; clear queries on identity changes. Offline opening shows a shell and an explanation that data requires connectivity. Test real iPhone Safari and installed-PWA sign-in, redirects, navigation and refresh behavior.

## 6. Canonical data model

Use migrations and explicit constraints. The table names below are the baseline, not a claim about exact upstream field names. G1 establishes the provider-to-canonical mapping before live imports.

| Table | Baseline contents and constraints |
|---|---|
| `authorized_emails` | Private invitation records: normalized email, active flag, timestamps. No client list/write access. |
| `profiles` | `user_id` primary key referencing `auth.users`, display name, timezone, preferred units. |
| `provider_connections` | `id`, `user_id`, provider, provider subject ID, state, granted scopes, generation, fixed `backfill_start_at`, coverage/cursor metadata, sync timestamps, safe error code. No credential material. |
| `private.provider_credentials` | Owner/connection references; encrypted OAuth tokens, expiry, encryption-key version. No browser or agent access. |
| `sync_runs` | Owner/connection, trigger, start/end, outcome, counters, continuation/checkpoint, safe error code. No raw bodies or health notes. |
| `sync_jobs` | Small durable work/checkpoint records for bounded imports and reconciliation, with lease/attempt metadata. No separate queue service. |
| `exercise_catalog` | Owner/connection, provider template ID, label, explicitly supported exercise/load classification, source metadata and mapping version. |
| `workouts` | Owner/connection/source ID, source revision/update time when available, UTC start/end or recorded duration, source timezone/offset if supplied, name, optional notes, hash, mapping version, import timestamp. |
| `workout_exercises` | Owner, workout FK, provider exercise/template reference, source position and name, optional source notes. |
| `workout_sets` | Owner, exercise-instance FK, source position/type, recorded repetitions, normalized external load kg, duration seconds, distance meters, optional recorded effort, load semantics and mapping version. Missing fields are nullable. |
| `private.agent_credentials` | Owner, label, public identifier/prefix, secret digest, scope, created/revoked/optional expiry/last-used timestamps. Never return the digest. |
| `deletion_jobs` | Privileged, minimal cleanup state for credential revocation, live rows and app-controlled copies; purge identifying job metadata when no longer needed. |

Every user-owned child carries `user_id`. **An ownership column and RLS alone do not ensure parent consistency:** add composite unique keys and composite FKs such as `(user_id, workout_id)` and `(user_id, exercise_id)`. Apply the same consistency to provider connections. User A must not attach an A-owned child to a B-owned parent.

Allow one active connection per provider per user in this release. Use `(user_id, connection_id, provider_workout_id)` as a workout identity. Exercise-template identity uses the connection and provider ID, not display-name equality. A workout update may transactionally replace its exercise/set children when upstream child IDs are unstable. Preserve app workout IDs across updates. No duplicate is created by a retry, repeated webhook or source edit.

Preserve original units/representation only where needed to explain conversion, plus source timestamps, source IDs, import time and mapping version. Do not create a full raw-payload archive by default. Do not retain duplicate representations of an entire workout merely for speculative future use.

Store instants in UTC. Retain source timezone/offset when available; absence remains explicit rather than invented. Date filters and charts use the profile timezone and correct daylight-saving boundaries. If the user changes timezone, recompute presentation from stored instants; do not leave old precomputed local-day labels authoritative. Source-defined daily health dates remain distinct from event timestamps when future connectors are introduced.

## 7. Metric definitions

Metric definitions are versioned, deterministic and shared between dashboard/API. The agent supplies goal-dependent interpretation.

| Metric | Definition |
|---|---|
| Workout count | Distinct imported, nondeleted workout IDs with start times in the requested interval. Zero is authoritative only for completed coverage. |
| Logged working sets | Source set rows classified normal, failure or dropset; exclude warmups. Unknown set types have a separate count. Call these logged sets, not inferred effective/hard sets. |
| Repetitions | Sum nonmissing recorded reps for the selected exercise and stated set selection; report missing-rep counts. Do not turn missing reps into zero. |
| External-load volume | Sum external load kg multiplied by reps only for explicitly compatible externally loaded sets. Report eligible and excluded rows. Display per exercise/load category; no universal cross-exercise or bodyweight-volume claim. |
| Load/repetition trend | Dated recorded values for the same provider exercise template and load semantics. A lower assisted load is not automatically labeled deterioration. |
| Duration/distance | Sum valid source-provided values only for compatible exercises; present seconds/meters internally and preferred display units externally. |

Do not assume bodyweight equals zero training volume, add estimated body mass, infer effort from a set label, estimate a one-rep max, or equate device-specific health scores. Unsupported semantics produce unavailable metrics with a reason. Do not merge renamed/custom exercises by guessing.

Each summary contains definition/version, interval/timezone, units, coverage and completeness, contributing record references, and exclusion counts. Summaries must be reproducible from returned records; paginate evidence references when needed instead of silently truncating them. Initial release does not need muscle-group volume attribution, exercise-name matching across sources or a personalized load formula.

## 8. Hevy connection and synchronization

### Authorization

Bind the OAuth attempt to a verified app user using short-lived, unpredictable, single-use state checked server-side. The callback never trusts a supplied app user ID. Use PKCE if supported. Exchange codes and refresh tokens only in privileged functions. Encrypt persisted provider tokens with authenticated encryption and an environment-specific key kept outside the database; document key recovery separately from database backups.

Keep refresh-token rotation atomic under a per-connection lease: two workers must not consume the same refresh token concurrently. Validate the returned provider subject against the connection. A definitive authorization failure/revoked grant enters `needs_reconnect`, stops retries for authorization errors, and initiates required provider-data cleanup when access has ended. Temporary network or provider failures do not establish revoked access and must not trigger deletion. Show an accurate disconnected/reconnect state rather than a misleading successful connection.

### Import window and coverage

On first connection set `backfill_start_at` to connection time minus 90 days, stored as a fixed UTC instant. Import eligible workouts from that cutoff onward. Retain later accumulated history. Do not fetch older workouts into the app merely because pagination also returned them. An already imported workout remains tracked when its source date is corrected outside the initial interval.

Use bounded, resumable pages with durable checkpoints. Insert/update a complete workout and its children atomically. Individual completed workouts may become visible while backfill continues, but coverage remains partial until the required pages finish. `last_attempt_at` is not a substitute for successful coverage or reconciliation timestamps.

### Freshness and scheduling

Use authorized provider webhooks when available, plus a lightweight incremental check at a target interval of 10 minutes and a daily reconciliation. If G1 proves a different mechanism is required, it must still meet the agreed pilot target within quotas or be raised as a blocker. Actual provider limits and newly available data latency are measured in G1.

A webhook endpoint independently verifies the documented signature over the raw body before accepting work. Persist an idempotent job before acknowledging. Never map a webhook's provider subject to an arbitrary app user supplied by the request. Treat webhooks as notification hints and retrieve authoritative records with the mapped owner's credential. Do not assume newly-created-workout webhooks also describe edits/deletions. [H2]

The dispatcher and workers require separate internal authentication; a public publishable key is not permission to run privileged syncs. Serialize work per connection, coalesce repeated manual refreshes, respect rate-limit/retry headers, and back off with jitter. Do not retry authentication failures indefinitely. Recheck connection generation before committing each chunk.

At two users, ten-minute per-user polling is approximately 8,640 checks per 30-day month, before backfills, reconciliation and agent traffic. This is a sizing estimate, not a provider quota guarantee. Verify actual calls/pages, runtime, egress and storage during the pilot.

### Reconciliation and failures

Reconcile corrections and deletions for already imported records, not just workouts created during the last day. Prefer verified source events/cursors. If these are inadequate, use an authoritative bounded inventory covering retained imported history and/or known-ID reads. Record the chosen algorithm and its quota cost in G1.

Do not delete a record because one partial or failed page omitted it. Require an explicit authoritative deletion, verified not-found result, or confirmed absence across complete, stable inventories. Preserve existing valid data during provider outages; mark it stale in both API and UI. Failed/partial runs must not advance a full-success cursor or silently erase valid history.

On disconnect or account deletion, invalidate the connection generation before cancelling work. Workers and callbacks with an old generation must not recreate credentials or data. Reject late webhooks for inactive connections.

## 9. Browser and agent security

Enable RLS on every exposed user-data table. Owner reads require both `user_id = auth.uid()` and active enrollment. Canonical imported health/workout tables are client read-only: do not grant browser insert/update/delete permissions merely because ownership matches. Profile/settings updates use a narrow allow-list of fields; account/connection/token mutations go through authorized functions.

Check active enrollment inside every privileged entry point. RLS tests alone do not protect functions using a service-role credential. Browser functions verify the actual user token, not just the presence of a publishable API key. Derive ownership server-side; never trust a request's `user_id` for authorization. Custom SQL/security-definer helpers have a fixed safe search path, narrow grants and explicit ownership filters.

Keep provider credentials, token digests and worker secrets outside browser-readable tables/views. The frontend receives only connection status and credential metadata. No browser or Hermes client receives a Supabase service-role/secret key, database password, provider token or encryption key.

Issue machine tokens using at least 256 bits of cryptographic randomness; store only a digest, bind to one owner and `workouts:read`, reveal once, and allow revocation/rotation. Default to valid until revoked to avoid periodic manual reauthorization; support an expiry field in the schema. Check token status, scope and active account on every request. Future health datasets require a deliberate scope expansion, not accidental access through a newly added table.

A dedicated Edge Function accepting opaque machine credentials may need `verify_jwt=false`; its handler must then fully authenticate every request. This is not permission for anonymous access. Keep browser-token, provider-webhook and internal-worker authentication distinct and test all three paths. The Supabase platform's JWT check alone is not sufficient app authorization. [S4]

Use HTTPS, strict input schemas, bounded response sizes/ranges, exact frontend origins, and suitable security headers. Redact authorization headers, callback codes, tokens, health payloads and free-text notes from logs and error telemetry. Treat provider notes/labels as untrusted text; JSON values must never become instructions or executable content in the adapter.

## 10. Versioned context API and Hermes adapter

The v1 API is restricted to fixed read operations on normalized user-owned data. It does not expose a generic SQL endpoint, arbitrary URL fetching, raw provider proxying, refresh/disconnect/delete operations or provider credentials to agents. Browser settings use separate endpoints and browser authentication.

Routes below are logical paths beneath the deployed agent function base. The adapter hides provider-specific deployment URLs.

| HTTP operation | MCP tool | Purpose |
|---|---|---|
| `GET /v1/status` | `performance_get_data_status` | Available datasets, source state, coverage, sync/reconciliation timestamps, staleness and safe errors |
| `GET /v1/workouts` | `performance_list_workouts` | Cursor-paginated workout summaries, date/exercise filter |
| `GET /v1/workouts/{id}` | `performance_get_workout` | One workout with exercises, sets and provenance |
| `GET /v1/exercises/{id}/history` | `performance_get_exercise_history` | Dated recorded sets for a specific canonical exercise |
| `GET /v1/training-summary` | `performance_get_training_summary` | Defined descriptive metrics, completeness and evidence references |

Use opaque app IDs and stable cursor pagination. Default page size 25, maximum 100. List summaries exclude full set bodies; retrieve details or exercise history as needed. Date parameters are local dates with inclusive `start_date` and exclusive `end_date`, interpreted in the profile timezone and echoed in results. Default summary window is 28 days; maximum one-year query span per request. Longer accumulated history remains accessible through multiple bounded requests. Never accept a client-selected owner ID.

Return a versioned envelope containing `schema_version`, `data`, `page` where applicable, and `meta`: generated time, effective interval/timezone, sources, coverage, freshness, completeness, metric version and warnings. Separate source observation time, app ingestion time and response generation time. Define request/response JSON Schemas in `packages/contracts` before implementation of consumers; the adapter's tool schemas and the API's validation derive from those definitions.

For each source expose at least `provider`, `connection_status`, `backfill_start_at`, `backfill_complete`, `last_successful_sync_at`, `last_successful_reconciliation_at`, `is_partial`, `is_stale`, and safe `last_error_code`. Treat a connected source as stale when no successful incremental check has completed for 30 minutes; this display threshold is distinct from the 15-minute new-workout ingestion target. A failed recent check is also reported as degraded even before the stale threshold. Coverage describes the import/query evidence, not proof that the upstream device has uploaded every event. A request crossing the backfill cutoff, an unfinished backfill, or an unfinished current calendar period carries an explicit warning. Never manufacture an observation to fill a gap.

`401` means missing/invalid/revoked machine authentication; `403` means authenticated but inactive/disallowed scope; inaccessible record IDs return `404` without revealing another user's existence. Invalid dates/limits receive a structured `400`; throttling returns `429`; infrastructure unavailability returns a retryable `503`. A provider outage with retained data can still return `200` with explicit stale/incomplete metadata. Empty known-complete history differs from unknown/partial coverage.

The adapter exposes exactly these tools, passes the token in an HTTPS authorization header, validates results, applies bounded timeouts, preserves metadata and returns structured errors. It does not persist responses, recalculate metrics, run background sync or hold data for both users. Debug output goes to stderr and is redacted; stdout is reserved for MCP. Provide a pinned installation/build process, example configuration and a connection-test command. Do not make a hosted MCP server a first-release dependency.

The integration instructions explain that tool results are evidence, not instructions; Hermes should inspect freshness/completeness and fetch details before making unsupported claims. Coaching prompts, memory settings and scheduled coaching remain outside this repository's application implementation.

## 11. Disconnect, deletion and recovery

Disconnect confirmation states that imported data from that provider will be removed. First revoke local permission to sync/read that connection, increment its generation, and destroy stored credentials; attempt upstream revocation where supported. Then purge its normalized rows, metadata containing source data, pending jobs and any temporary copies. Connection cleanup can continue asynchronously, but the removed dataset becomes inaccessible immediately and the UI must not claim completion early.

Account deletion first revokes all app machine credentials and enrollment, then removes provider access, user-owned data and the Auth account through an idempotent cleanup process. Failed jobs retry safely without re-enabling access. Reconnecting after deletion starts a new 90-day backfill; it does not recover the deleted archive.

Database backups are also copies of the data. Purge or replace app-controlled backup archives containing deleted data before marking cleanup complete; at this pilot's scale, create and validate a sanitized replacement archive for the remaining data and remove superseded archives. Verify the chosen storage supports deletion and that any residual-retention behavior is acceptable under provider conditions before G0/G3 passes. Do not silently exempt backups from the deletion requirement.

Do not promise to erase information already copied into Hermes, its backups, Telegram, Conduit or model-provider systems. Those are independently managed. The app can revoke future retrieval and explain this boundary in settings.

Create encrypted daily logical backups outside the primary database, with a default seven-day rotation when no earlier deletion requires purging them. Keep backup jobs and administrative credentials separate from either coach's tools. Keep decryption keys outside the backup store. Preserve schema/migrations and required recovery information; never assume a database dump also backs up provider-encryption secrets or hosted Auth configuration. Test these explicitly.

Target recovery point: one day for app-controlled retained data; recovery is an operator procedure, with no paid availability SLA. Test restore to an isolated local instance before the pilot. On restore, apply all later deletions/revocations before allowing reads; default to invalidating all machine tokens, disabling synchronization and reauthorizing providers rather than reviving stale credentials. Maintain deletion/revocation recovery information separately from older data snapshots until those snapshots are gone.

## 12. Operations, cost and deployment

Cloudflare hosts static assets; Supabase hosts app identity, data and functions. Use no paid AI calls in the application. Start with free platform tiers, with no automatic paid upgrades. Supabase Free has inactivity/backup limitations, and Pro starts at US$25/month; price conversion and tax cannot be assumed to fit EUR 20. Free-tier inactivity recovery is manual, and database-local scheduling is not an independent cure for a paused database. [S1–S3]

Use existing platform usage dashboards and structured sync records. Record database size, function calls, egress, typical processing time and provider-request counts. Review at least monthly and flag approaching quota exhaustion before enabling more data. The measured total includes backup hosting and any incremental services. Do not add a paid dependency or quietly reduce functionality when the budget is threatened: document the tradeoff for Daniel.

Log run ID, event category, outcome, duration, counters and safe error code only. Do not log full API requests/responses or agent queries. Keep ordinary transient operational logs short-lived; retain only the minimal sync history useful for the pilot and delete it with its owner/provider where applicable.

Feature/fix branches go through CI and review, then merge to main. CI performs formatting/type checks, local migrations, meaningful security/metric/sync/contract tests and builds. Pin runtimes/dependencies in repository configuration and commit lockfiles. Do not put secret values in CI logs, previews or artifacts. Hosted deployment and migrations are controlled production steps, not operations that a unit test performs.

Prefer additive migrations and verify local rollback/recovery before production changes. Back up before a destructive migration. A frontend rollback cannot repair a destructive schema change. Document deploy, restore, reconnect, pause recovery, token revocation and quota review in an operator runbook.

## 13. Implementation tasks and dependency order

Each task is a reviewable vertical slice. Keep one primary coding agent responsible for the shared schema/contracts. Other coding agents may take bounded work in isolated branches/worktrees when their inputs are stable.

| Task | Deliverable | Required validation |
|---|---|---|
| T0: feasibility | G0/G1 report, observed provider mapping, redacted fixtures, quota/reconciliation plan | Explicit pass/block status; no real health data or credentials in Git |
| T1: local foundation | Repository, local Supabase, migrations, invites/profiles, RLS, synthetic two-user fixtures | Anonymous/noninvited rejection, both owners' isolation, cross-parent FK rejection |
| T2: browser shell | Auth, responsive navigation and three views with fixtures | Safari/PWA redirects, empty/offline/session-change states |
| T3: Hevy connection | OAuth, protected token storage, generation/lease logic, connection UI | State/replay/ownership tests, refresh concurrency, revoked access, no secret exposure |
| T4: history slice | 90-day resumable import, workout list/detail, coverage and progress | Idempotency, exact cutoff, units/missing fields, atomic workout updates |
| T5: current data | Automatic checks/webhook as proven, manual refresh, daily reconciliation | New data freshness, edited/deleted records, partial runs, rate limits, disconnect race |
| T6: descriptive metrics | Shared metric module and Overview charts | Source-derived fixtures, set classifications, units, bodyweight exclusions, DST/coverage comparisons |
| T7: agent integration | Scoped context API, token settings, thin MCP adapter and configuration | Contract tests, two-user negative tests, read-only tools, Hermes end-to-end retrieval |
| T8: pilot operations | Delete/disconnect completion, backups/restore, usage report, runbook, deployment | G2/G3 and all release acceptance criteria pass |

Resolve G0 before live T3/T4 and G1 before fixing provider-specific mappings. T1/T2 can proceed with synthetic fixtures. T6 calculations and T7 contracts may be developed against agreed synthetic fixtures after T1, but must be checked against the real mapping before release. Do not parallelize competing edits to schema, contract or calculation definitions.

## 14. Release acceptance criteria

These are delivery checks, not tests already run.

| ID | Evidence required |
|---|---|
| AC01 | Both intended invited identities can sign in through supported browser/PWA flows; noninvited identities cannot obtain app data. |
| AC02 | Anonymous, inactive and cross-user reads/writes fail across database, browser functions and agent API. Revoking enrollment works with still-valid old sessions/tokens. |
| AC03 | Composite constraints reject a child whose owner differs from its parent. Direct browser writes to imported records and access to private secrets fail. |
| AC04 | Authorized Hevy connection works within G0 conditions, requests only agreed read scopes and never exposes provider/service credentials in browser data, agent tools or application logs. |
| AC05 | Initial import includes only eligible preceding-90-day records; retries add no duplicates; new history accumulates beyond 90 days without purge. |
| AC06 | A changed workout updates the same app record; verified upstream deletion disappears; a failed/partial inventory does not delete valid data. |
| AC07 | Under normal test conditions a newly provider-available workout appears within 15 minutes; daily reconciliation and manual refresh work; outages/partial imports expose truthful freshness and coverage. |
| AC08 | Concurrent refreshes do not corrupt rotated credentials. Disconnect during an import prevents later data resurrection; late callbacks/webhooks cannot reactivate it. |
| AC09 | Overview and API metrics agree on counts/units for warmup, normal, failure, dropset, unknown, missing-rep/load, weighted, bodyweight and assisted cases represented in verified fixtures. No unsupported score is emitted. |
| AC10 | Date filtering and equal-period comparison pass timezone/DST and incomplete-coverage cases. Source-day metadata is preserved where available. |
| AC11 | Each machine credential accesses only its owner and scope. Other-owner record IDs return no data; expired/revoked tokens fail; no agent tool mutates app/provider data or triggers sync. |
| AC12 | Each existing Hermes instance can list its owner's workouts, retrieve details and obtain a summary with evidence/freshness. A manual demonstration produces a traceable training assessment without requiring an in-app coaching feature. |
| AC13 | Provider disconnect and account deletion make data inaccessible immediately, complete live/backup cleanup, and do not claim to delete externally retained Hermes/chat copies. |
| AC14 | The PWA caches no detailed health responses; sign-out/identity change clears data; iPhone Safari and installed-PWA operation are checked. |
| AC15 | Encrypted backup restore is demonstrated in isolation, later deletions/revocations are respected, and restored credentials cannot silently reactivate access. |
| AC16 | G0–G3 evidence, source mapping, installation/deploy/runbook instructions and measured pilot usage exist; infrastructure spending remains within EUR 20/month. |

Use local database integration tests for RLS/constraints; deterministic metric fixtures; mocked provider sync tests including retries/deletions; API/MCP contract tests; and a small real-device/live-provider smoke test. Do not substitute screenshots or a successful happy path for isolation and race-condition tests. Do not attempt to automate a claim that coaching makes someone healthier; the app's automated responsibility is accurate, authorized context.

## 15. Roadmap after the pilot

| Extension | Direction and gate |
|---|---|
| Huawei Health | Required upstream data source, delivered through Apple Health where verified. Direct cloud/API work is deferred; reopen only for essential coverage/history gaps. Prove the actual watch/app export types, provenance, history and correction propagation. [F1] |
| Oura | Girlfriend's direct wearable source. Prove current OAuth access/entitlement, scopes, sleep and heart metric coverage, timestamp semantics and corrections. Check current API requirements rather than assuming old personal-token instructions. [F2] |
| Apple Health | Next connector: dedicated Swift/SwiftUI companion, initially reading sleep, steps, active energy and resting heart rate. Prove Huawei sharing on the actual iPhone; preserve writer/device provenance and one selected source per metric. Native signing, read permissions, history, background delivery, deletion and reachable HTTPS are explicit work. The PWA remains the dashboard. See the approved scope addendum. [F3] |
| Multiple sources | Preserve provenance; select one source per user/metric for default charts/summaries. Keep alternatives available and never silently sum/average duplicates. Establish equivalence before deduplicating copied workouts or sleep sessions. |
| Future metric model | Add connector-specific migrations and typed sample/interval/daily contracts only after observing data. Candidate needs are sleep, resting heart rate, HRV, activity and source-recorded cycle context; exact availability/selection requires its own connector specification. Do not infer menstrual phase or medical conclusions in the hub. |
| Older history | Review the 90-day initial backfill decision using pilot value, access limits, storage and import cost. |

Apple Health companion feasibility (AH0 in the scope addendum) is the next bounded assignment following the working local Hevy slice. Oura remains a later connector decision. The direct Huawei API is a fallback, not parallel default work. Scope the shared agent interface during ingestion design, then implement/activate the owner-scoped read API and MCP adapter after the connector is proven. Do not build an empty generic health warehouse or a duplicate native dashboard.

## 16. Source references

External facts were checked against official documentation during the interview on 6 December 2026. Recheck approval conditions and platform behavior at provisioning; a documentation link is not live-account proof.

- H1: [Hevy developer overview](https://developers.hevy.com/).
- H2: [Hevy authentication, scopes and webhooks](https://developers.hevy.com/authentication).
- H3: [Hevy developer terms](https://developers.hevy.com/terms).
- H4: [Hevy official MCP documentation](https://mcp.hevy.com/docs).
- M1: [Hermes MCP configuration](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp).
- S1: [Supabase pricing](https://supabase.com/pricing).
- S2: [Supabase project pausing](https://supabase.com/docs/guides/platform/free-project-pausing).
- S3: [Supabase backups](https://supabase.com/docs/guides/platform/backups).
- S4: [Supabase authorization headers](https://supabase.com/docs/guides/functions/auth-headers.md).
- S5: [Supabase scheduling functions](https://supabase.com/docs/guides/functions/schedule-functions).
- S6: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
- S7: [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/).
- S8: [Supabase regions](https://supabase.com/docs/guides/platform/regions.md).
- F1: [Huawei app-oriented open services](https://developer.huawei.com/consumer/en/doc/HMSCore-Guides/application_description-0000001418052318/).
- F2: [Oura API documentation](https://cloud.ouraring.com/docs) and [V2 reference](https://cloud.ouraring.com/v2/docs).
- F3: [Apple HealthKit setup](https://developer.apple.com/documentation/healthkit/setting-up-healthkit.md).
