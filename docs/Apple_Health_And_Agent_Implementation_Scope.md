# Apple Health companion and agent context scope

7 December 2026 · scoped next work, not an implemented connector or approved deployment.

## 23 December 2026 — unified iOS cockpit (T2, T5, AH3)

Daniel requested one installed iOS app that displays activity and health together, with automatic updates and per-metric source settings. The existing native target now presents the React cockpit in an in-app web view and uses the existing Keychain-backed native authentication and HealthKit ingestion. The web view obtains short-lived session access tokens from the native owner session on the exact private origin; refresh/device credentials stay native. Health responses use no-store requests and an ephemeral browser data store. Source choices are saved in owner-specific protected storage on the phone. Connections includes Health permission management and source selection.

The local process checks Hevy connections every 30 seconds, using existing owner/enrollment/generation/lease checks and bounded provider pages. A newest-page check can run every ten minutes independently of the historical cursor. A daily inventory scan retains the original cutoff; deletion reconciliation and verified coverage remain open. The local scheduler uses a generated runtime-only secret and the private proxy does not expose its route. The hub must remain reachable for sync. HealthKit foreground and background observers use acknowledged anchors; iOS delivery and upstream writer availability still determine when new measurements are readable.

This iteration retains the existing four HealthKit metrics and Hevy. Oura direct authorization/ingestion remains setup pending. No new provider permissions, hosted deployment or agent access are included.

## Agreed direction

Daniel reports that Huawei Health can share data into Apple Health. He approved a **dedicated iPhone companion**, starting with **sleep, steps, active energy and resting heart rate**, where the source actually supplies them. The browser dashboard remains the React PWA. Defer a direct Huawei cloud connector; revisit it only if required metrics/history cannot reach the hub through Apple Health. This changes the roadmap, not the existing Hevy import behavior.

Huawei's [privacy statement](https://privacy-dre.dbankcdn.com/agreement/scope/huawei/health/privacy-statement/hkgroup_b0_20260910_0/default/privacy-statement-en-us.htm?bgmode=white&ctype=huawei&timestamp=2026100317) confirms an authorized fitness/sleep sharing path. It does not establish exact type coverage, historical backfill, cadence or deletion propagation for Daniel's watch, region and installed apps. Preserve that distinction. Huawei-origin data is still required; an independent Huawei API integration is no longer the default delivery mechanism.

```mermaid
flowchart LR
  HW[Huawei watch / Huawei Health] --> AH[Apple Health on iPhone]
  AH --> IOS[Small SwiftUI + HealthKit companion]
  IOS --> INGEST[Authenticated device ingestion]
  HEVY[Existing Hevy importer] --> DB[Owner-scoped Supabase records]
  INGEST --> DB
  DB --> WEB[Browser dashboard]
  DB --> API[Versioned read-only context API]
  API --> MCP[Thin stdio MCP adapter on each VPS]
  MCP --> HERMES[Each user's Hermes]
```

Implement and prove ingestion before activating real health retrieval by Hermes. Define the read contracts while building the connector so consumers agree on sources, units and missing data. The agent interface reads normalized server records; it never reaches into HealthKit, calls provider APIs directly, or holds ingestion credentials.

## First connector slice

| Dataset | Initial HealthKit type | Representation and limits |
| --- | --- | --- |
| Sleep | `sleepAnalysis` | Source intervals and category labels. Calculate asleep duration only from supported asleep categories; keep in-bed, awake and unspecified stages distinct. No invented stages. |
| Steps | `stepCount` | Recorded count intervals, source and dates; a defined source-specific daily total after overlap behavior is proven. |
| Active energy | `activeEnergyBurned` | Explicit kcal conversion, source intervals and daily aggregation definition. Do not mix active and basal energy. |
| Resting heart rate | `restingHeartRate` | Source-recorded bpm observations and their timestamps. Do not substitute the minimum of raw heart-rate samples when unavailable. |

Request only these read types, with no HealthKit writes. Initial proposed backfill is a fixed 90-day cutoff, consistent with the hub's current history policy; retain subsequent history without rolling deletion. Actual readable history can be shorter and must be reported. The app needs native [HealthKit setup/entitlements and per-type authorization](https://developer.apple.com/documentation/healthkit/setting-up-healthkit); the PWA remains the viewer, not a HealthKit reader.

Out of this slice: raw continuous heart rate, HRV, SpO2, temperature, cycle/reproductive data, clinical records, nutrition, GPS routes, body measurements and HealthKit workouts. Hevy remains the detailed strength-workout source. Do not import its mirrored Apple Health workout and count it again. Oura remains a separate roadmap decision until its Apple Health coverage is evaluated; Huawei's sharing path proves nothing about Oura coverage.

## AH0 — coverage, signing and delivery proof

Before freezing data mappings, demonstrate on Daniel's actual iPhone:

- Which of the four types has Huawei-origin readable records, how much history exists and whether sleep stages survive the transfer. Record source/writer attribution and limitations without copying real measurements into Git/chat/test snapshots.
- Whether changes in Huawei appear as additions, replacements or deletions in Apple Health. Distinguish propagation Huawei → Apple Health from the companion's Apple Health → hub synchronization. The hub cannot detect a Huawei correction that never reaches Apple Health.
- How app versions, iOS version, watch and regional Huawei variant affect delivery. A newer companion cannot recover data the upstream app never writes.
- Whether the intended Apple account can sign the HealthKit/background-delivery entitlements; select the initial device installation and ongoing distribution route.
- A reachable, trusted HTTPS development endpoint for the phone. The Mac's `127.0.0.1` endpoint is not the phone's localhost. Use synthetic data for networking proof; a public tunnel or hosted real-data deployment is a separate controlled step.

Local readiness already checked: active developer tools are `/Library/Developer/CommandLineTools`; `xcodebuild` reports that full Xcode is required. Full Xcode is not currently configured. No SDK, paid membership or app was installed for this scoping task.

Apple documents periodic re-signing for [Personal Team device testing](https://developer.apple.com/help/account/basics/about-your-developer-account), while the Developer Program is [99 USD/year, with regional pricing](https://developer.apple.com/help/account/membership/program-enrollment/). Verify entitlements and actual local cost before choosing a route. [TestFlight builds expire after 90 days](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/), so it needs an update/renewal procedure. Do not silently add an Apple fee outside the EUR 20/month project budget; record any approved budget treatment before paying.

AH0 exits with a per-type coverage matrix and a signing/network plan. If resting heart rate or stages are absent, implement an unavailable state rather than treating them as zeros or substituting another metric. Missing essential Huawei data triggers a product choice about source/fallback, not an automatic new integration.

## AH1 — small native companion

Add `apps/ios-companion` using Swift/SwiftUI and HealthKit, with pinned supported Xcode/iOS baselines at implementation. Scope the UI to sign-in, Health access, enabled types, source visibility, sync-now/progress, last successful server acknowledgment, retry and disconnect. Keep charts, workout history and coaching in their existing owners.

Use the existing invited Supabase identity through a supported native SDK and system-browser OAuth/PKCE. Register exact native callbacks when the signing/domain setup is known. Store session/device credentials in Keychain; never embed an administrator key. Start with one active phone installation per owner. A replacement installation invalidates the old generation and cannot upload its old queue into another identity. Account switching clears pending data and requires explicit pairing to the newly signed-in account before any upload; do not silently reuse the previous owner's authorization context.

Apple deliberately does not reveal whether read permission was denied, and a completed authorization prompt is not proof of readable data. [Authorization behavior](https://developer.apple.com/documentation/healthkit/authorizing-access-to-health-data) requires the UI to distinguish permission requested, records observed, limited readable history and no readable data. Do not label an empty read as verified absence of activity or confirmed permission revocation.

## AH2 — ingestion contract, schema and ownership

Define JSON Schemas in `packages/contracts` before native/server consumers. Add a dedicated device-write interface, separate from browser settings and agent reads. Its envelope contains schema version, stable batch ID, stream/type, device generation, ordered changes and checkpoint identity; the server derives owner from authentication. Enforce bounded batches/bytes, explicit metric/category/unit allowlists and no free-form raw HealthKit archive.

After AH0 proves shapes, add connector-specific migrations for:

- Apple Health connection/device enrollment and per-type sync checkpoints/coverage.
- Writer/source identities, source revision/version, optional device information and per-user metric-source selection.
- Quantity samples and sleep intervals with opaque app IDs and HealthKit UUIDs. Include start/end UTC, unit or category, source timestamps where available, ingestion time and mapping version.

Every child has owner/parent composite constraints and RLS. Browser access is read-only. Source credentials, upload credentials and agent-token digests remain separate. Existing provider constraints currently allow only Hevy and must be expanded deliberately; Hevy page cursors must not become HealthKit anchors.

Use `(owner, connection, HealthKit UUID)` as the initial source-record identity, with separate device/stream generation and replay control. Preserve the writer bundle identity and source revision; the original watch may be unknown if the writer/exporter omitted device provenance. Do not relabel an exporter-written record as a directly observed Huawei sensor record.

## AH3 — resumable sync and lifecycle

Use [anchored queries](https://developer.apple.com/documentation/healthkit/hkanchoredobjectquery) for additions/deletions and [observer/background delivery](https://developer.apple.com/documentation/healthkit/hkobserverquery) as a notification mechanism. Commit an anchor only after acknowledgment of the exact durable batch; lost acknowledgments, repeated uploads, partial server commits and crashes must replay safely. A bounded protected outbox, if needed, is native-only, excluded from app-controlled cloud backups, and purged after acknowledgment/sign-out/disconnect. Test ordering when a sample is deleted while its addition is being retried.

First prove reliable foreground sync-now. Background delivery is best effort, not a new fixed 15-minute promise: [Apple limits delivery frequency](https://developer.apple.com/documentation/healthkit/hkhealthstore/enablebackgrounddelivery(for:frequency:withcompletion:)) and [locked-device protection can prevent reads](https://developer.apple.com/documentation/healthkit/protecting-user-privacy). Retry after unlock/network recovery without advancing the checkpoint. Measure source-to-store, store-to-companion and companion-to-server freshness separately.

Only explicit deletion events or completed validated reconciliation may remove a known record. An empty query, failed page or unreadable type is not deletion evidence. Already tracked records remain addressable if corrected outside the initial cutoff. Reinstall/anchor reset requires an idempotent rescan, never a rolling purge.

Explicit hub disconnect first revokes device upload permission/generation, then removes imported Apple Health rows, checkpoints, pending work and protected temporary copies. Server cleanup cannot erase Huawei's or Apple's original stores. Because read revocation may be unobservable, the app must explain how to disconnect/delete the server copy; it must not promise instant detection of every Settings permission change. Account deletion and backup-copy cleanup inherit the existing lifecycle requirements. [Apple privacy rules](https://developer.apple.com/documentation/healthkit/protecting-user-privacy) also need to be checked for local caches/distribution; do not assume an app's health-data outbox belongs in iCloud backup.

## AH4 — source-aware summaries and dashboard

Add a Health view only for proven available data, plus per-type/source status in Connections. Keep Hevy's volume/duration/frequency definitions intact.

Select one explicit source per owner/metric for default summaries, e.g. Huawei-written step samples rather than summing Huawei, iPhone and Apple Watch copies. Preserve alternatives and source provenance. Do not use a generic cross-device average or timestamp/name matching as deduplication.

Prove step/energy interval overlap behavior before declaring daily totals. Duplicate UUIDs are idempotent; different IDs can still describe overlapping observations. Ambiguous overlaps need a documented HealthKit/source aggregation method or an incomplete/unavailable result, not a naive sum. Do not promise to reproduce Apple Health's merged totals.

Sleep summaries use supported asleep-interval unions from the selected source, excluding in-bed/awake overlap, with a stated night/day convention (proposed: local wake date). Store UTC instants and compute local calendar presentation with DST support; retain source-defined day metadata if supplied. Resting-heart-rate summaries remain source-specific and never synthesize HRV, readiness or medical conclusions.

Each shared summary includes definition/version, interval/timezone, units, source selection, contributing app references, exclusions, coverage and freshness. A missing night/day or unavailable resting-heart-rate type remains unknown. HealthKit read-window limitations and current partial days/nights remain explicit.

## Agent layer — design alongside ingestion, activate afterward

The existing T7 specification remains the baseline. This repository currently has no working agent API, token settings or MCP adapter; configuration alone cannot connect Hermes yet. Reuse shared calculation code on the server and test it in Deno when that consumer is added.

| Slice | Deliverable | Acceptance |
| --- | --- | --- |
| AG1 | Request/response JSON Schemas and safe envelopes | UI/server/MCP agree on dates, units, evidence and missing data; no real records in fixtures. |
| AG2 | Labeled, reveal-once, revocable per-owner machine credentials | At least 256-bit randomness, digest-only storage, active enrollment and scope checked on every request; revoked/expired/other-owner access fails. |
| AG3 | Fixed read-only context endpoints | Original five workout/status operations plus narrowly scoped health reads; no provider proxy, SQL, sync trigger or mutation route. |
| AG4 | Pinned thin stdio MCP package | Runs on each Hermes VPS; validates envelopes, preserves metadata, applies timeouts and uses only that user's app credential. |
| AG5 | Two independent live demonstrations and operational checks | Each owner retrieves only their records and traces a supported assessment to evidence; revocation, source failures, deletion and network reachability work. |

Preserve the five existing tool names: `performance_get_data_status`, `performance_list_workouts`, `performance_get_workout`, `performance_get_exercise_history`, `performance_get_training_summary`.

Proposed health additions: `performance_get_health_summary`, `performance_list_sleep_intervals`, `performance_get_health_record`. Freeze exact paths/schemas after the connector contract is proven. Use an allowlist of the four initial health metrics. Proposed grants are `workouts:read`, `health:sleep:read`, `health:steps:read`, `health:active-energy:read` and `health:resting-heart-rate:read`; health grants are explicit additions, not an expansion hidden inside the existing workout grant. Status metadata must also be filtered to authorized datasets. A summary request for an explicitly disallowed metric is rejected; default summaries contain only granted metrics. Adding HRV or raw heart rate later must not enlarge the existing resting-heart-rate grant.

Keep the original bounds: stable opaque cursors, page size 25/default and 100/max, local inclusive start/exclusive end, 28-day default summary, one-year maximum interval, opaque app IDs and no client-selected owner. Return version, generated time, effective interval/timezone, source observation/ingestion freshness, coverage/completeness, metric definitions, warnings and evidence references. Retained stale data can still be returned with truthful metadata. Token failures and other-owner IDs must not leak data/existence.

[Hermes supports stdio MCP processes](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp). Package the adapter locally on each VPS; no hosted MCP server is needed. It must not store health responses, calculate its own totals, hold both owners' credentials, or receive provider/admin/device-write secrets. Treat source labels/notes as untrusted evidence, never executable content or model instructions; reserve stdout for MCP and keep stderr redacted. [Secret references](https://hermes-agent.nousresearch.com/docs/reference/mcp-config-reference) go into the owner's Hermes configuration/environment at implementation, never a committed token value.

Live agent access needs an approved reachable HTTPS backend; the VPS cannot reach the Mac's localhost. Use a reviewed private network path or pass the existing hosted-pilot gates first. No public real-data deployment is authorized by this scope. Before real Hevy-to-Hermes activation, resolve the previously deferred Hevy AI-use/recipient/retention evidence; HealthKit-derived data also needs explicit per-user disclosure/consent for the chosen agent/model recipients. Synthetic API/adapter development can proceed meanwhile. Coaching memory, prompts and scheduled workflows stay outside the application.

## Reviewable implementation order

| Task | Working result | Required proof |
| --- | --- | --- |
| AH0 | Coverage/signing/network report | Real-device type/source/history availability; no measurement dumps; Xcode and distribution route known. |
| AH1 | Companion signs in and reads one selected type | Invited owner only, no write permissions, readable-data/empty/limited states. |
| AH2 | One synthetic type uploads through the contract | Schema bounds, owner/parent constraints, cross-user and revoked-device negatives. |
| AH3 | Fixed-window backfill and incremental sync | Retry/idempotency, exact cutoff, deletes, anchor reset, lost ack, disconnect race, offline and locked-device cases. |
| AH4 | Four selected datasets appear truthfully | Source overlap policy, sleep/steps/energy/RHR definitions, units, DST and missing coverage tests. |
| AG1–AG4 | Fixture-backed read API and installed adapter | Contract/security tests, shared calculations, scope filtering and no write tools. |
| AH5 / AG5 | Controlled real-device/agent pilot | Both owners, actual background cadence, deletion/restore, permission boundaries and measured costs. |

Do not front-load a generic health warehouse or rewrite the Hevy importer. Keep shared contracts/schema under one accountable implementation sequence. AH0 is the next bounded assignment. Backend/contract work can start with synthetic data while Xcode or signing is unavailable. Actual agent configuration follows the read-only API/credential implementation, not before it.

This scope did not install software, enroll an Apple account, create an app, deploy an endpoint, access the phone's records or configure Hermes.
