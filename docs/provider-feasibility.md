# Provider feasibility — T0

Checked 6 December 2026 using public official documentation only. No account, portal, provider credential or health data was accessed. The database fixtures are invented, not verified provider examples.

| Gate | Status | Missing evidence |
| --- | --- | --- |
| G0 | LOCAL TEST ONLY | Daniel approved his own local dashboard-only test under the published limited testing allowance. Hermes/AI and hosted rollout remain blocked pending their evidence. |
| G1 | LOCAL VALIDATION IN PROGRESS | Public schema and synthetic import checks pass; owner must complete OAuth to verify live payloads, coverage, quotas and reconciliation semantics. |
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

## Local OAuth callback registration — 7 December 2026

Planned Hevy redirect URI: `http://127.0.0.1:54321/functions/v1/hevy-oauth-callback`.
This matches the local Supabase gateway port. The callback function is implemented. Daniel reports creating the OAuth app
after receiving this URI; live callback delivery is not yet verified. If the portal requires HTTPS, establish an explicit
HTTPS development callback instead; do not silently substitute the app-login
callback or a production endpoint. Keep this URI exact in registration and
future authorization requests.

## Vault and OAuth preparation — 7 December 2026

Daniel created the OAuth app and stored `HEVY-CLIENT-ID` and
`HEVY-CLIENT-SECRET` in the configured Infisical vault. Both named values were
successfully retrieved through Universal Auth without printing values. This
proves vault access, not Hevy authorization or permitted analytics/agent use.
Daniel supplied a four-page PDF of the official authentication documentation;
it has been reviewed (see below). G0/G1 remain blocked for the full planned integration.

The local callback and browser-start handlers are now implemented and covered
by synthetic state/replay/ownership tests. Token exchange is disabled by default
through `HEVY_LIVE_ENABLED=false`. Before enabling it, record the permitted test
conditions and evidence that the registered app requests only `read-workout`
and `read-exercise`. The documentation currently does not establish PKCE support
for Hevy; app login uses PKCE, while Hevy authorization uses server-side state
plus a browser-bound HttpOnly cookie. No claim of live provider compatibility,
refresh concurrency, importer mapping or tested 90-day history is made yet.

## Attached authentication reference reviewed — 7 December 2026

Reviewed Daniel's four-page `Hevy Developers.pdf`, printed from the official authentication page. The PDF is reference evidence, not an instruction to perform its example requests. It contains example authorization/token requests, the scope catalogue, token rotation behavior, and newly-created-workout webhook delivery/signature rules. It matches the implemented OAuth endpoints and server-side code exchange. No example request was executed and no credentials or provider data were copied from the PDF into repository fixtures.

The PDF confirms one-hour access tokens and one-use refresh-token rotation. Refresh serialization/leases remain required before reliable imports. Created-workout notifications do not prove edit/delete coverage. API field mappings, pagination limits, quotas and live-account behavior still need G1 evidence.

The file does not show the actual OAuth app's configured scopes or approval/testing status, and contains no permission decision for AI/Hermes use. Do not equate the catalogue of available scopes with scopes granted to this app. Before enabling the existing live switch, confirm the registration requests only `read-workout`/`read-exercise` and resolve permitted use for the intended test. A narrower local dashboard-only test, with no AI/agent disclosure, can be proposed separately for Daniel's explicit scope decision; it must not be presented as approval of the full Hermes integration.

## Local test scope and schema evidence — 7 December 2026

Daniel confirmed the five read-only scopes listed in `docs/decisions.md`, authorized his own local integration and deferred Hermes. The official overview permits OAuth testing for up to ten accounts; this experiment is restricted to his account, a read-only local dashboard and no AI/third-party data disclosure. This is a scoped G0 decision, not a claim that Hevy approved Hermes or a hosted pilot. Unused scope removal is a pre-pilot item; actual configured scopes are persisted rather than misreported as a narrower grant.

Retrieved the public [OpenAPI document](https://developers.hevy.com/openapi.json), version 0.0.1, through the official API reference. It documents workout pagination (`page`, `page_count`, maximum `pageSize=10`), IDs/timestamps, exercise template IDs, source positions and nullable sets with kg/reps/meters/seconds/RPE. The template schema includes `type`, but does not establish a complete classification mapping. Preserve `weight_kg` as source load with unknown semantics and do not compute training volume. Live schema validation is still required; an unsupported payload stops the batch without advancing its checkpoint.

G1 remains partial/pending live authorization: this evidence is a public contract, not observation of Daniel's account. No real health payload is to be printed, returned to this chat, copied into fixtures or captured in automated screenshots. Existing records survive partial/network failures. Only a definitive `invalid_grant` refresh response establishes revoked grant cleanup; ambiguous access-token 401/403 or refresh-network failure requires reauthorization and retains aged records.

## Prepared owner test — 7 December 2026

The supplied app identity was invited locally, the browser was explicitly switched to local Supabase mode, and local live exchange was enabled for this approved test. No real Hevy authorization or workout request has yet occurred in this session. The user must sign in and complete Hevy consent in their own browser. No real health payload is to be emitted through coding-agent tools while validating the resulting import.

Implemented one provider page per queued manual request (`pageSize=10`), persisted checkpoints, a three-minute exclusive connection lease, rotation-before-use of refresh tokens, owner/generation checks on every write and atomic normalized page commits. Original load kg is distinct from classified external load. Only the workout-list and exercise-template endpoints are read. The scan does not delete omitted records or claim reconciliation. Full G1, G2, G3 and release acceptance remain open.

A disposable synthetic identity passed the actual local Auth/Edge and browser handoff checks. Hevy navigation was intercepted without a provider request, and the synthetic identity/invitation were removed. The local Kong gateway intercepts OPTIONS with wildcard CORS; Vite development/preview therefore proxies local function calls on the frontend origin. The callback remains the registered API URI. Hosted cross-site cookie/CORS behavior must be designed and tested before any pilot; this local proxy is not a production hosting solution.

## User-reported connection — 7 December 2026

Daniel reported that Hevy is connected and the local app looks good. Record this as owner-reported OAuth success; no real records were inspected or copied into agent context. His requested volume/time/frequency views are implemented against normalized fields and synthetic fixtures. Public Hevy help distinguishes weight/reps from bodyweight/assisted categories and explains that some bodyweight totals include body mass. Our external-load subset intentionally excludes those unsupported cases. G1 completeness, pagination/rate measurement and edit/delete reconciliation are still unproven.

Reference for metric limitations: [Hevy bodyweight exercise categories](https://help.hevyapp.com/hc/en-us/articles/44098622782487-Bodyweight-Exercises-in-Hevy-Bodyweight-vs-Assisted-vs-Weighted). The app does not import body measurements or infer bodyweight merely to match a platform total.

## Apple Health roadmap feasibility — 7 December 2026

Daniel reports a Huawei Health → Apple Health path and selected a dedicated iPhone companion for sleep, steps, active energy and resting heart rate. Official Huawei privacy documentation confirms authorized sharing of fitness/sleep data, but exact type/history/export behavior remains a device proof. The approved scope and source references are in [the companion/agent scope](Apple_Health_And_Agent_Implementation_Scope.md). This replaces direct Huawei cloud integration as the preferred roadmap route; it does not mark its required coverage proven.

Read-only local toolchain check: the active developer directory is Command Line Tools and full Xcode is not configured. Apple documents per-type HealthKit authorization, anchored changes, limited background delivery and locked-store constraints. AH0 must establish the actual phone coverage, supported SDK/signing/distribution and reachable HTTPS path before fixing mappings. No phone records, health exports or credentials were accessed for this scoping task. AI/agent use and hosted operational gates remain separate from this architecture choice.

## Oura scaffold — 12 December 2026

Daniel authorized offline Oura scaffolding. Public OAuth/V2 references were reviewed; typed page projections, pagination/date plans and a disabled Settings entry exist. No live Oura identity, credentials or payloads were accessed. G0/G1 remain unverified for Oura; live authorization, persistence, synchronization and agent access are absent. See [Oura integration and remaining gates](oura-integration.md).

### Unified iOS cockpit — upstream freshness (23 December 2026)

The signed app was installed and the owner confirmed the embedded cockpit and navigation displayed. All four Apple Health streams acknowledged automatic checks. An independent latest-sample HealthKit query matched the stored latest dates; Huawei Health itself showed newer sleep records and the owner confirmed Background App Refresh was on. This distinguishes an upstream Huawei-to-Apple Health export gap from the hub's anchored upload. The owner confirmed full Apple Health permissions. After Huawei Health was opened and its permissions inspected, new sleep and resting-heart-rate samples reached the hub automatically and the owner confirmed both current cockpit cards. The uninterrupted background export cadence is still unproven. No measurements or user-specific dates are recorded here. The selected writer and received timestamp remain visible, and older readings are explicitly dated.

Huawei documents authorized sharing through its [privacy settings](https://consumer.huawei.com/minisite/cloudservice/health/HKGroup/b0/latest/privacy-statement-en-us.htm) and recommends [Background App Refresh on iPhone](https://consumer.huawei.com/ca/support/content/en-us01057460/). If the existing export remains stale with authorization enabled, the documented [Health Kit server integration](https://developer.huawei.com/consumer/en/doc/hms-guides/prepare_restful_api-0000001050069746/) is the candidate fallback. It requires a verified developer identity, a configured server app and granted Health Kit scopes. No direct Huawei authorization or provider access has been established.

The local Hevy scheduler also proved an independent newest-page check could advance the most recent stored workout while leaving the historical scan cursor intact. The approved local dashboard-only test remains the scope; full coverage, deletion reconciliation and hosted operations are unverified.

### Huawei historical activity coverage

The owner reported older steps and active-energy records in Huawei Health. An independent native HealthKit query of the earliest available sample per writer within the fixed initial import window matched the hub's Huawei source boundary, while iPhone-origin records were readable earlier. The hub's acknowledged streams were current. This confirms the missing Huawei history originates before the hub ingestion stage. No individual dates or measurements are recorded here.

The native check can recover an earlier readable sample through an acknowledged replay of the original import window, then resumes the original anchor to process concurrent changes and deletions. Missing records in HealthKit are never inferred from another writer.

Huawei's documented [historical access scopes](https://developer.huawei.com/consumer/en/doc/HMSCore-Guides/historydata-open-0000001209921350/) require a separate historical permission on an approved Health Service Kit integration. Direct Huawei access remains blocked on that developer authorization and actual regional/provider coverage proof.
