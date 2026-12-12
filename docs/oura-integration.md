# Oura scaffold — T0 / T2, preparation for T3–T6

Daniel requested an Oura integration scaffold on 12 December 2026. This is an offline preparation slice: no Oura account, credential, provider request, database migration or imported record has been created. The Settings entry is deliberately disabled. Existing Hevy/Apple Health behavior and the private proxy allowlist remain intact.

## Implemented

- `packages/contracts/oura.ts`: provisional shared Oura dataset/page contracts and explicit scaffold status. Browser imports only public configuration; no credential fields.
- `supabase/functions/_shared/oura.ts`: pure one-page read plans, strict bounded page projections and a fixed connection-time-minus-90-days window. Dependencies are not created internally: this module performs no network, database or credential operations. It is not mounted as an Edge Function. Tests exercise those same exported interfaces with invented input.
- Daily activity preserves `steps`, `active_calories` and `total_calories` separately. Sleep preserves each period, source day, offset-bearing start/end, type, `total_sleep_duration` and `lowest_heart_rate`. Missing values remain null. Lowest sleeping heart rate is not renamed resting heart rate. Sleep periods are not naively combined into a daily total. Unselected fields/scores are discarded.
- Plans allow only `daily_activity` and `sleep` GET requests to the fixed Oura V2 host, opaque next tokens, bounded dates and no redirects. A final page means only scan completion, with coverage still unverified. No deletion inference, cross-provider merging, readiness score, fake cockpit readings or agent grants.

## Public references checked 12 December 2026

[Oura authentication](https://cloud.ouraring.com/docs/authentication) documents server-side OAuth, explicit scopes, PKCE S256 and single-use refresh tokens. Start with `daily`; omit personal/email/other scopes. Do not rely on the deprecated callback scope parameter to establish actual grants.

[Oura V2 reference](https://api.ouraring.com/v2/docs) documents activity and sleep collection endpoints, date filters, next-token pagination and the source fields retained here. The selected projection remains provisional until validated with an authorized account. No personal-access-token fallback.

## Remaining gates and concrete next slice

1. **T0 / G0–G1:** register the OAuth application, verify intended private use, permitted test accounts/subscription/entitlements, actual scopes, endpoint payloads/units, pagination and quota/reconciliation semantics. Store eventual `OURA-CLIENT-ID` and `OURA-CLIENT-SECRET` in Infisical, never Vite or Git. Nothing reads these secrets yet.
2. **T3 / AC02–04, AC08:** implement owner/enrollment-bound single-use state, PKCE, exact registered callback, encrypted tokens and subject binding. Choose the callback before registering it; no placeholder callback is active. Serialize refresh-token rotation under a per-connection lease, and recheck owner, enrollment, scopes and generation in every privileged action and transaction. No client-supplied owner may define an authorization binding.
3. **T1/T4 / AC03, AC05–06:** additive Oura-specific source tables and composite ownership constraints, read-only browser RLS, service-only transactional upserts/deletions and two-owner tests. The existing provider table currently permits Hevy only; do not insert Oura into it or reuse Hevy RPCs. Fixed cutoff and source-day interpretation require explicit handling of the boundary date; the pure request plan is not a cutoff eligibility filter. Persist the original cutoff on connection, not per retry. Retained history accumulates, with bounded windows for later reconciliation.
4. **T4/T5:** resumable bounded import, atomic page/checkpoint writes, explicit partial/failure/reconnect states, documented correction/deletion policy and revocation race tests. Failed/partial pages never imply source deletion. Honor rate-limit backoff. Date endpoint inclusivity, deleted sleep semantics, changed IDs and full coverage need account proof.
5. **T2/T6 / AC09–10, AC14:** owner-scoped browser projection and source configuration with explicit Oura provenance. Establish daily aggregation/units before drawing numeric cockpit cards. Keep Oura day labels distinct from timezone-derived Apple Health days; never silently combine duplicates or equate source-specific metrics.

Live OAuth/storage/sync are intentionally absent, rather than exposed behind a boolean that could bypass unfinished ownership checks. No external blocker prevents further synthetic work, but enabling live import requires the evidence and implementation above. G2/G3, hosted rollout and Hermes access are not advanced by this scaffold.
