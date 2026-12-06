# Performance Tracker

Private training data hub for two invited users. React/TypeScript/Vite PWA, Supabase and Cloudflare Pages; external Hermes instances own coaching and calendar workflows.

The [implementation specification](docs/Performance_Tracker_Implementation_Spec.md) is the baseline. Read the [decisions](docs/Performance_Tracker_Decisions.md) and [agent handoff](docs/Performance_Tracker_Agent_Handoff.md) with it. These replace the old architecture and README scope.

First release: Hevy OAuth with read-only scopes, a fixed initial 90-day backfill with accumulating history, three dashboard views and owner-scoped read-only agent access. Huawei, Oura and Apple Health follow later.

Current slice: local schema, synthetic fixtures and authorization checks. The browser remains a scaffold; no working Hevy connector or hosted pilot is claimed. See [provider gates](docs/provider-feasibility.md), [development](docs/local-development.md) and [runbook](docs/runbook.md).

```sh
npm ci
npm test
npm run build
npm run test:db # requires Docker
```

Use feature/fix branches and review before merging to main. One hosted production environment; no automatic deployment or paid upgrades. Never commit credentials or real health records.
