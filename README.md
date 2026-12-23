# Performance Tracker

Private training data hub for two invited users. React/TypeScript/Vite PWA, Supabase and Cloudflare Pages; external Hermes instances own coaching and calendar workflows.

The [implementation specification](docs/Performance_Tracker_Implementation_Spec.md) is the baseline. Read the [decisions](docs/Performance_Tracker_Decisions.md) and [agent handoff](docs/Performance_Tracker_Agent_Handoff.md) with it. These replace the old architecture and README scope.

First release: Hevy OAuth with read-only scopes, a fixed initial 90-day backfill with accumulating history, three dashboard views and owner-scoped read-only agent access. Huawei, Oura and Apple Health follow later.

Current slice: local schema and a responsive, fixture-backed browser workspace with Overview, Workout history and Connections/settings. The Supabase browser authentication path is implemented with mocked contract coverage; live provider sign-in and real iPhone validation remain open. Local Hevy OAuth and bounded manual import paths are implemented; live-account validation is pending and no hosted pilot is claimed. See [provider gates](docs/provider-feasibility.md), [development](docs/local-development.md) and [runbook](docs/runbook.md).

```sh
npm ci
npm test
npm run build
npm run test:db # requires Docker
```

Use feature/fix branches and review before merging to main. One hosted production environment; no automatic deployment or paid upgrades. Never commit credentials or real health records.

To explore without credentials, run `npm ci` and `npm run dev`, then open the printed local URL and choose **Open demo workspace**. The preview controls switch between two invented identities and empty, partial, stale, reconnect, denied and error states. See [local development](docs/local-development.md) for the production PWA preview and live-auth setup.

The current local setup is explicitly configured for the owner's real-data test. Open `http://127.0.0.1:5173`, sign in with the invited Google account, then use **Connections & settings → Connect Hevy**. After consent, the local backend checks connected Hevy accounts automatically in bounded batches. The dashboard reloads records automatically while open. Coverage remains partial until reconciliation is validated. Hermes/AI access is disabled. See the runbook for limitations and the independent synthetic test mode.

Overview shows recorded workout volume (eligible kg × reps), elapsed workout time, health metrics and the calendar/heat map. Individual workout history opens externally in Hevy. Integration freshness, coverage and metric settings are available in Connections. Definitions and limitations are in [the metrics module](packages/metrics/README.md).

The [Apple Health and agent context scope](docs/Apple_Health_And_Agent_Implementation_Scope.md) now includes a unified iOS app. It starts with sleep, steps, active energy and resting heart rate; Huawei-origin data will come through Apple Health where coverage is verified. Direct Huawei API work is deferred.

Apple Health implementation has started: [native companion setup and device proof](docs/apple-health-device-checklist.md). Open `apps/ios-companion/Companion.xcodeproj` for the signed Performance Tracker iOS app. It embeds the same private cockpit and runs HealthKit synchronization within the app. Start the private hub with `npm run cockpit`. Configure preferred Health writers in Connections; the native app saves these choices per signed-in owner. Synthetic upload/security tests run with `npm test`; `bash scripts/test-apple-health-db.sh` checks the provisional migration in a rolled-back local Docker transaction. Native journal tests use `swift test --package-path apps/ios-companion --scratch-path .local/swift-health-build` with full Xcode configured. The endpoint stays disabled until coverage/network validation; no real Apple Health data or agent access is enabled by default.
