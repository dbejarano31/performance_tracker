# Performance Tracker decisions

Updated 7 December 2026 with the approved next-connector scope, following the 6 December specification interview. This is the compact decision record. The detailed implementation baseline is [Performance Tracker implementation specification](Performance_Tracker_Implementation_Spec.md).

## Purpose and responsibilities

Build a private health and training data hub for Daniel and his girlfriend. The app integrates tracker data, normalizes it, provides a browser dashboard, and gives independently configured agents authenticated read-only access.

Goals, personal context, check-ins, conversations, memory, coaching, recommendations, and proactive workflows remain in each user's Hermes setup. They are outside the app. No in-app AI or chat is required. Google Calendar integration is removed from the app; calendar context belongs in Hermes.

The first successful end-to-end use is Hermes assessing imported Hevy training data and providing a supported, useful insight if the evidence warrants one. The app supplies context; Hermes owns interpretation. Success does not require inventing a recommendation when none is supported.

## Users and devices

| Person | Phone | Wearables | Workout logging | Agent |
|---|---|---|---|---|
| Daniel | iPhone | Huawei watch | Hevy | Existing Hermes instance on a VPS; Telegram and Hermes Conduit |
| Girlfriend | iPhone | Apple Watch and Oura ring | Hevy | Her own Hermes instance |

The dashboard should be accessible from a browser and as an installable web app. Each user has separate data and separately configured agent access. No cross-user access is provided through normal app or agent use. Daniel retains infrastructure administrator access for debugging, which his girlfriend accepts; no additional debugging approval feature is required.

## Initial scope

- Hevy integration and read-only access for external agents.
- Import detailed workout records, expose descriptive metrics and exercise-specific trends where supported, and show data freshness.
- Agents can retrieve individual records and calculated summaries, including date-filtered workouts and exercises, with supporting record references.
- Metric definitions, units, source provenance, and missing-data limitations are explicit.
- No universal readiness or training-load score. External weight multiplied by repetitions must not be presented as a universal measure for bodyweight or assisted exercises.
- No arbitrary SQL access or disclosure of provider credentials to agents.
- Automatic updates, a manual dashboard refresh, and daily reconciliation. Target new workouts visible within 15 minutes after provider availability under normal operation. Exact provider mechanisms require verification.
- Overview, Workout history, and Connections/settings views. Health-specific views arrive with proven connectors.
- No workout logging, coaching writes to systems of record, habit/meal/task logging, or saved check-ins in the app.

## Historical coverage and review item

**Initial Hevy backfill: the preceding 90 days.** Do not import older workouts automatically in the initial release.

**Review after the pilot:** whether to extend historical backfill beyond 90 days, including configurable or full history. Preserve an implementation path for a later backfill without committing to it now.

The 90-day limit applies only to initial backfill. Subsequently imported history accumulates without rolling deletion. Hevy remains authoritative: source edits and deletions should eventually be reflected without treating failed/partial imports as deletion evidence.

## Future data sources

The next connector is Apple Health through a dedicated iPhone companion; the dashboard remains a PWA. Initial types are sleep, steps, active energy and resting heart rate where actually supplied. Daniel approved this scope and chose a dedicated companion rather than an exporter. Huawei-origin data remains required, but a separate Huawei API connector is deferred in favor of Huawei Health → Apple Health, subject to real-device coverage proof. Oura remains a later required roadmap source whose access/coverage must still be established.

See [Apple Health companion and agent context scope](Apple_Health_And_Agent_Implementation_Scope.md) for AH0–AH5 and the following read-only agent layer. Design the shared contracts alongside ingestion; configure real Hermes retrieval after the owner-scoped API, credential and adapter slices work.

When multiple sources contain the same metric or copied activity, preserve provenance and use one selected source per user/metric for default presentation. Do not silently average devices or double count records.

## Budget

Application infrastructure must remain within EUR 20 per month. Existing wearable/service subscriptions and agent/model usage are accounted for separately. Prefer low-maintenance operation over an absolute zero-cost requirement.

## Hosting and lifecycle

The accepted pilot stack is React/TypeScript, Cloudflare Pages and Supabase Free, developed locally with one hosted production environment. Free-tier availability limitations are accepted for the pilot, with encrypted backups and a tested restore procedure. Revisit hosting if interruptions become a problem.

Disconnecting a provider removes its credentials and imported data, with a confirmation explaining the consequence. Account deletion removes app data and revokes agent access. Purge app-controlled backup copies as part of cleanup. Information previously retrieved into independently managed Hermes/chat systems remains outside the app's deletion control.

During provider failures retain valid stored data, mark its age/status, and expose the same freshness information to Hermes.

## Delivery checks and deferred work

- Confirm permitted Hevy analytics/agent use, OAuth scope and testing/approval conditions before real ingestion.
- Prove actual provider fields, pagination, units, incremental reads, edit/deletion reconciliation and rate limits.
- Validate both Hermes connections, isolation tests, backup/restore/deletion and measured hosting usage.
- Specify future connector coverage/order after feasibility work; review older-history backfill after the pilot.

The final specification defines the read-only API, thin MCP adapter, schema/security requirements, task sequence and acceptance criteria. These are engineering defaults implementing the agreed product decisions. The original architecture draft is historical context. Provider permission and live-account feasibility remain gates, not claims of completed validation.
