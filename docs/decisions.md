# Implementation decisions

The approved product decisions are in [Performance_Tracker_Decisions.md](Performance_Tracker_Decisions.md).

- 6 December 2026: start with T0/T1 as instructed by the handoff. Retain the existing Google authentication setup and historical migration; correct security through an additive migration. Provider-specific mapping, secrets, jobs and machine handlers are deferred to their slices.
- Older-history backfill remains a post-pilot review item. No live access or deployment is authorized by feasibility documentation.

## Codebase design guidance

Daniel requested Matt Pocock's [codebase-design skill](https://github.com/mattpocock/skills/blob/main/skills/engineering/codebase-design/SKILL.md) for repository setup. Read and applied on 6 December 2026. Use small module interfaces, concentrate implementation knowledge, and test through the caller's interface. Keep the specification's shared contracts, deterministic metrics and thin Hermes adapter responsibilities; introduce no generic provider framework or speculative adapter layers. Existing reserved package directories are delivery locations, not implemented modules.

## Local database validation

6 December 2026: Docker-backed tests revealed that the catalog reference could block a cascading connection/account deletion. Migration `20261206100000_catalog_cleanup_cascade.sql` makes catalog-to-instance deletion cascade while preserving composite ownership checks. Importers must update catalog metadata in place rather than delete and recreate templates. The suite now passes all 31 assertions, including six cleanup regression checks. Full deletion/revocation and backup cleanup remain later delivery tasks.

## T2 browser workspace — 7 December 2026

Default every local/build preview to synthetic data. A small browser-backend interface has two actual implementations: in-memory fixtures and explicitly configured Supabase. It owns identity/enrollment and data loading; views receive the same browser projection. Fixture mode clearly labels invented records and exposes test scenarios, without imitating live provider authorization. Do not mix the fixture identity controls with Supabase mode.

The browser exposes read-only records and source metadata. Hevy/agent/deletion mutations stay disabled with an explanation until their delivery slices. Lightweight weekly record counts are a UI projection; complete deterministic metrics/trends and agent JSON Schemas remain T6/T7. No coaching features were added.

## Hevy OAuth preparation — 7 December 2026

Use Infisical's authenticated HTTP API from a Node helper rather than requiring an absent CLI. Retrieve only the named credentials, do not log values, and pass Edge Function settings through a private temporary file. The local token-encryption key is separately generated and retained outside Git/database state.

The Hevy browser start and callback are separate handlers. The start authenticates the real Supabase user and exact origin; state is hashed in private storage and bound to an HttpOnly browser cookie. Callback finalization atomically rechecks enrollment/generation. The agreed redirect is unchanged. Live exchange defaults off until permitted-use and read-only scope evidence are recorded. Provider mapping/import and refresh rotation remain separate unfinished work.

## Approved local real-data test — 7 December 2026

Daniel explicitly authorized testing his own Hevy account locally, with Hermes/AI access deferred. This narrows the first live test; it is not authorization for a hosted pilot or external AI disclosure. He reported app scopes `read-workout`, `read-routine`, `read-exercise`, `read-body-measurement`, `read-profile`. For this local test record this actual read-only grant accurately; code calls only workout and exercise-template endpoints. This is a local-test exception to the two-scope baseline. Reduce unused app scopes before the hosted pilot; do not silently claim the grant has only two scopes.

Use Hevy's published preapproval testing allowance for this single owner's dashboard-only experiment. Full Hermes permission, second-user validation and operational gates stay open. The live test uses the fixed initial 90-day cutoff, bounded manual batches and partial coverage. Initial scan completion is not proof of reconciliation or complete source history. Provider-specific mapping is a strict, provisional implementation of the published OpenAPI schema and must still be checked against authorized live responses. Original source load is preserved separately; no external-load classification or volume is guessed.

## Workout volume, time and date frequency — 7 December 2026

Daniel requested workout volumes in kg, workout times and frequency by date after confirming the local Hevy connection. Interpret time as elapsed session duration and retain local start/end timestamps in detail. Define volume transparently as eligible external kg × recorded reps, with working sets as the default and an explicit warmup toggle. Add per-workout/interval totals alongside per-exercise breakdowns, source exclusions and exercise-mix caveats; do not treat these totals as universal workload scores or estimate body mass for bodyweight/assisted sets. This adds the requested descriptive workout totals without adding coaching.

Use the source template's explicit `weight_reps` category to interpret previously unclassified recorded kg; unknown or unsupported metadata remains excluded. Keep source records unchanged and compute in the shared versioned module. The browser reads the catalog relationship under the existing RLS policies and generated public-schema types. No real records are printed, snapshotted or sent into coding/AI context.

Browser tests now use `.local/fixture-build` on port 5174, separate from the real-data dashboard/build on 5173. Test runs cannot replace the live build or share its authentication/service-worker origin. Existing live records were not reset or migrated for this change.

## Approved Apple Health companion scope — 7 December 2026

Daniel requested scoping Apple Health as the next connector because Huawei Health can share data into it, followed by the layer consumed by his agent. He confirmed sleep, steps/activity energy and resting heart rate as the initial set, and chose a dedicated native companion. The detailed deliverables and gates are in [Apple Health companion and agent context scope](Apple_Health_And_Agent_Implementation_Scope.md).

Defer a direct Huawei API connector and retain it only as a coverage-gap fallback. This does not claim that every Huawei metric/history/correction already reaches Apple Health. Keep the PWA as the dashboard, preserve separate writer/source provenance, request only the four initial HealthKit read types, and keep Hevy as the detailed workout source. Design the API contract alongside ingestion; real Hermes configuration follows implementation of owner-bound read credentials, fixed read endpoints and the thin MCP adapter. Future health scopes must be explicit, not inherited from `workouts:read`.

This turn is scoping only. No app, migration, paid account, deployment, actual phone data read or Hermes configuration was created. Full Xcode is not currently configured (`xcodebuild` reports Command Line Tools only). Native signing/distribution costs, real-device coverage and a phone/VPS-reachable trusted HTTPS endpoint are remaining prerequisites; they do not prevent synthetic backend/contract development.

## Apple Health implementation start — 7 December 2026

Daniel authorized implementation of the dedicated companion, confirmed iOS 26.6.2, and is installing Xcode/creating a developer account. Added a provisional foreground SwiftUI/HealthKit companion, dependency-free durable sync journal, closed upload contract, disabled-by-default native Edge endpoint and additive connector-specific database migration. Synthetic database checks run the new schema and fixtures inside a rolled-back transaction; the current local Hevy database has not been migrated by those checks. Replacing a device invalidates its generation while retaining already imported history and its fixed cutoff. No background cadence, complete coverage, daily health dashboard, real-device success or Hermes access is claimed. AH0 coverage/signing/network evidence remains required before enabling real ingestion. See `apple-health-device-checklist.md`.
