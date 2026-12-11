# Performance Tracker coding agent handoff

This handoff accompanies [the implementation specification](Performance_Tracker_Implementation_Spec.md). That specification is the product and implementation baseline. The original architecture draft is historical context; do not use it to reintroduce coaching, calendars, check-ins, unconditional personal API keys, or three hosted environments.

## Current state — 11 December 2026

The local Hevy slice and descriptive metrics now exist; do not restart the original bootstrap assignment below. Read [Apple Health companion and agent context scope](Apple_Health_And_Agent_Implementation_Scope.md) with the implementation specification. Daniel approved a dedicated iPhone companion for sleep, steps/activity energy and resting heart rate, using Huawei → Apple Health where verified. Direct Huawei cloud integration is deferred. AH0 (coverage, Xcode/signing and reachable HTTPS proof) is the next bounded assignment. Scope shared contracts with ingestion; implement and activate the read-only agent layer afterward. Current Hevy limitations and tests are recorded in the runbook.

The private foreground slice is now enabled for Daniel’s authorized local test. `npm run cockpit` builds/serves the React cockpit over private Tailscale HTTPS and runs the local Supabase functions. Native pair/batch/disconnect and read-only browser data routes are allowlisted; admin/SQL/arbitrary mutation routes are excluded. Both Apple Health gates still default closed without ignored local configuration. The signed companion update is installed on Daniel’s connected iPhone and adds a cockpit link, visible progress and actionable errors. Source-specific daily health cards use paginated RLS-protected reads, actual timezone/DST boundaries, explicit missing/partial/stale states and conservative overlap rules. Dark/light themes and cockpit customization are available.

Synthetic evidence: 83 unit/contract tests, 20 desktop/mobile browser checks, five Swift journal tests, prior 33 rolled-back database assertions and the actual private HTTPS upload/replay/mobile-render/delete/revocation/disconnect test. No real health payloads were logged, embedded in previews or used by these tests. Actual Huawei history/correction propagation, successful real-device end-to-end sync, background delivery, backup/pilot operations and Hermes access remain unproven. Continue from the [device checklist](apple-health-device-checklist.md) and [local startup instructions](local-development.md); do not restart bootstrap or re-disable the authorized local foreground slice without reason.


## Operating model

Use a primary coding agent in VS Code, or its repository-aware CLI in the same workspace. Keep one agent accountable for the shared schema, contracts and completed vertical slices. Daniel reviews working behavior and meaningful diffs before production promotion.

Each user's existing Hermes instance is the runtime coach. It receives only that user's app read credential through a thin MCP adapter. It should not receive project administrator secrets or become the application's deployment controller merely because it can run terminal commands.

Git is the durable implementation source of truth. Copy the specification and this handoff into `docs/` in the actual repository, retain their filenames, and commit them. Create the repository's `AGENTS.md` from the concise instructions below. Keep live provider proof, open blockers and approved changes in repository documents; avoid making coding agents reconstruct the interview from chat history.

## Initial coding agent assignment

Use this prompt after adding the documents to the repository:

```text
Read docs/Performance_Tracker_Implementation_Spec.md and
docs/Performance_Tracker_Agent_Handoff.md.

Implement the first bounded assignment: T0 feasibility documentation and
T1 local foundation. Create the repository structure, pinned toolchain,
local Supabase migrations, synthetic two-user fixtures and meaningful
ownership/authorization tests. Do not build coaching or calendar features.

Investigate the official Hevy integration and record pass/block evidence
for G0/G1 in docs/provider-feasibility.md. Do not assume approval, read-only
personal API keys, schema fields, rate limits, or edit/delete event coverage.
Do not obtain real health data until the permitted testing conditions are
confirmed. Use synthetic fixtures while a live-account prerequisite is blocked.

Work independently on reversible local tasks. Request only genuinely missing
credentials, portal actions or product decisions, and continue unaffected work.
Do not send approval requests to third parties on my behalf without an explicit
instruction. Do not deploy production or place secrets/real health data in Git.

Run the relevant checks. Report the working slice, tests actually run,
remaining gates, and next recommended task. Do not label the complete product
finished when only the foundation works.
```

G0 may require human/provider confirmation; a coding agent should prepare the exact question and intended-use description, not invent approval. T2 may proceed with synthetic fixtures while an external gate is pending.

## Concise repository instructions

The following is suitable starter content for the repository's `AGENTS.md`:

```markdown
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
```

## Sequence after the first assignment

Follow T0–T8 in the specification. First demonstrate a secure local fixture-backed app. Then prove provider access and one imported workout. Extend to the 90-day history, current-data reconciliation and accurate metrics. Connect Hermes only after the owner-scoped API and credential tests work. Finish deletion, restore, real iPhone/PWA checks and measured usage before opening the hosted pilot.

The first live demonstration is deliberately small: connect an allowed Hevy account, import eligible records, inspect one workout in the dashboard, retrieve the same workout through Hermes and obtain a traceable training assessment. Repeat with the second user's independent setup and test that cross-user retrieval fails.

Use an additional coding agent only for a bounded task with stable inputs, such as a view against an agreed contract or an independent review of a completed slice. Give parallel implementation agents isolated worktrees/branches and avoid simultaneous edits to migrations/contracts. The primary agent integrates and reruns the affected checks.

## Definition of a completed task

- The relevant user behavior works, including meaningful failure states.
- Required tests pass and the agent states what actually ran.
- Shared definitions, migrations and consumer contracts agree.
- No unapproved feature, paid service or credential exposure is introduced.
- Documentation explains any real setup dependency or limitation.
- The diff is small enough to review; no unrelated refactoring is mixed in.

Provider examples must be synthetic or genuinely redacted. A successful RLS SELECT test means unauthorized rows are absent; Postgres may return an empty result rather than an HTTP permission error. Check the returned data, not just status codes. Test privileged functions separately.

## Repository documents to maintain

| Document | Purpose |
|---|---|
| Implementation specification | Agreed scope, invariants, contract, tasks and acceptance criteria |
| `docs/provider-feasibility.md` | Evidence for approval, actual source schema, quotas, corrections/deletions and access limitations |
| `docs/decisions.md` | Approved changes and explicitly deferred items, including older-history review |
| `docs/runbook.md` | Setup, deploy, credentials, revoke/disconnect/delete, backup/restore, paused-project recovery and quota checks |

Document discoveries without silently changing the requirements. If a provider makes the agreed feature infeasible, identify the exact blocked acceptance criterion and present a concrete alternative for Daniel to decide.
