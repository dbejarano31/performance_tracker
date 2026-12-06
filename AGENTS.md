# Performance Tracker

Read docs/Performance_Tracker_Implementation_Spec.md before changing behavior.
Use its task IDs, acceptance criteria and provider gates as the delivery contract.

This is a private health/training data hub. Coaching, goals, check-ins, memory,
calendars and proactive coaching belong in external Hermes instances.

Use the agreed React/TypeScript/Vite PWA, Supabase and Cloudflare architecture.
Develop locally with synthetic data. Keep credentials and real health data out
of Git, test snapshots, logs, screenshots and frontend preview deployments.

Keep ownership, active enrollment and scope checks in every privileged path.
RLS alone does not secure service-role functions. Parent/child ownership needs
composite database constraints. Canonical imported data is browser read-only.
Do not expose provider credentials, database administrator access, arbitrary SQL
or mutation tools through the agent interface.

Initial backfill is 90 days; subsequent history accumulates. Never silently
change this to all-history import or rolling deletion. Edits/deletions, partial
runs, revocation races, source provenance and missing data must remain explicit.

Definitions and schemas are shared between the API, UI and MCP adapter.
Do not guess bodyweight/assisted volume, rename source metrics, fill missing
values with zero or claim a universal readiness/training-load score.

Implement small vertical slices. Run meaningful security, metric, sync and
contract checks as relevant. Report only tests actually run. Raise external
blockers without stopping independent authorized local work. No automatic
paid upgrades, production deployment or third-party messaging.

## Codebase design

Use [Matt Pocock's codebase-design skill](https://github.com/mattpocock/skills/blob/main/skills/engineering/codebase-design/SKILL.md)
when designing or restructuring modules, as requested by Daniel. Read the source
before applying it; its guidance complements the implementation specification.
Favor small interfaces that hide substantial behavior. Test through those same
interfaces, accept dependencies explicitly, and keep deterministic calculations
free of side effects. Add an adapter seam when behavior actually varies; avoid
speculative abstractions and pass-through layers. The planned package directories
reserve responsibilities and do not justify adding wrapper code before it is needed.
