# Provider feasibility — T0

Checked 6 December 2026 using public official documentation only. No account, portal, provider credential or health data was accessed. The database fixtures are invented, not verified provider examples.

| Gate | Status | Missing evidence |
| --- | --- | --- |
| G0 | BLOCKED | Confirmation that this private analytics companion and independently managed Hermes analysis are permitted; actual AI providers and retention; permitted test conditions |
| G1 | BLOCKED | Authorized account proof of payloads, units, pagination, 90-day coverage, quotas and correction/deletion semantics |
| G2 | NOT TESTED | Both browser identities, identity-provider verification and both Hermes configurations |
| G3 | NOT TESTED | Scheduling, backup destination, deletion/restore and measured costs |

## Public documentation evidence

[Developer overview](https://developers.hevy.com/) describes OAuth testing for up to ten accounts before wider review. This does not settle permission for the proposed analytics and agent use.

[Developer terms](https://developers.hevy.com/terms) require review before broader availability, restrict third-party disclosure and generic proxies, and condition AI functionality on approval. The proposal must explain requested analysis, recipients, retention and deletion. Model training is prohibited. Treat G0 as blocked until the intended use and testing conditions are confirmed; the existence of limited testing access is insufficient evidence for this use.

[Authentication documentation](https://developers.hevy.com/authentication) lists `read-workout` and `read-exercise`, including workout events and exercise-history endpoints. It documents single-use rotating refresh tokens, server-side code exchange and provider subject IDs. Webhooks describe newly created workouts, HMAC authentication over raw bytes and retry delivery; they do not prove edit/delete coverage. These are documented capabilities, not live verification. Use only these two read scopes. No personal-key fallback.

## G1 investigation plan

After G0, use an explicitly allowed account to capture schema-derived redacted examples. Verify IDs, nullable fields, set types, units, ordering, page boundaries and timestamps before fixing the mapping. Record quota headers and limits; measure incremental reads, repeated updates and deletion events. Prove complete retained-history reconciliation or raise AC06/AC07 as blocked. Prefer events with verified semantics; otherwise evaluate known-ID reads or complete stable inventories. Never infer deletion from a failed page.

A ten-minute check for two users is approximately 8,640 checks per 30 days, before pagination, backfill, reconciliation or retries. This is sizing arithmetic, not a confirmed quota allowance. Backfill cutoff stays fixed at connection time minus 90 days. No older record ingestion or rolling purge.

## Exact question for Daniel/provider review

“May we test a private two-user, read-only analytics companion that stores normalized Hevy workouts, initially imports 90 days and retains accumulating history, and supplies owner-scoped data to each user's independently hosted Hermes agent for user-requested training analysis? We request only read-workout/read-exercise. Which approval/testing conditions apply, including AI-provider disclosure, external chat/model retention, backup retention/deletion, and termination cleanup?”

Before submission Daniel must identify the actual model providers and their retention settings for each Hermes instance. Prepare the description and privacy/deletion details; do not send it to anyone without explicit instruction. No approval request has been sent.
