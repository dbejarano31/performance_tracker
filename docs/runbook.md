# Operator runbook

Status: local foundation and fixture-backed T2 browser workspace. Production is closed pending G0–G3.

Use Node from `.nvmrc`, `npm ci`, and the [local development procedure](local-development.md). SQL changes are ordered migrations. Synthetic fixtures in `supabase/seed.sql` are local-only; never apply them to production.

Deployment, provider encryption/key recovery, credential revocation, disconnect/account deletion, encrypted daily backup/restore, deletion ledgers, pause recovery and measured quota checks remain T3–T8 deliverables. None has been validated. Do not deploy until these procedures are implemented and tested. On restore invalidate machine access and disable sync before opening reads.

## Foundation verification — 6 December 2026

- `npm test`: passed, three callback-routing unit tests.
- `npm run build`: passed, including TypeScript compilation.
- `bash -n scripts/test-db.sh scripts/start-local.sh`: passed.
- `git diff --check`: passed.
- `npm run test:db`: passed after Docker installation: 6 schema assertions and 25 authorization/constraint/cleanup assertions. All three local migrations applied. The first run exposed a catalog FK blocking account cleanup; an additive migration fixes cascading cleanup and six regression assertions cover provider/account removal and isolation. These tests cover local database behavior, not the complete disconnect/account-deletion workflows or backup cleanup.
- `npm run test:e2e`: browser launch failed because Chromium is absent. A temporary headless-browser installation was attempted, but Playwright reports mac13-arm64 unsupported. CI uses Ubuntu; CI has not been run in this session. No Safari/PWA validation is claimed.
- Dependencies are pinned to the original lockfile's resolved versions, preserving the existing graph. Installation reports five dependency audit findings (two moderate, three high); these remain to be assessed before pilot release.

Next: T2 browser authentication and fixture views. Live Hevy work remains gated on G0/G1; see [provider feasibility](provider-feasibility.md).

## T2 browser verification — 7 December 2026

- `npm test`: 17 tests passed, including callback-path attacks, OAuth callback exchange/URL cleanup, denied enrollment, late-response isolation, expired sessions, failed sign-out and untrusted provider text.
- `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`: production build and all 14 desktop/mobile-Chromium browser checks passed. Offline reopening, cleared screens, static-only cache inspection, filters, source detail and viewport sizing were exercised. Screenshots were visually inspected.
- Live Google/Microsoft OAuth and real iPhone Safari/installed-PWA tests have not run. G2/AC01/AC14 are not marked complete. Hevy ingestion, agent credentials and operational gates remain open.
- PWA tooling was added at pinned version 1.2.0. Installation reports nine dependency audit findings (six moderate, three high), including the existing graph; assessment/remediation remains a pre-pilot task.

Use the [local development instructions](local-development.md) to start the preview. The current slice needs no provider credential and performs no real-data ingestion.

## Hevy connection preparation — 7 December 2026

The vault check succeeded for both Hevy credential names without exposing values. The full local stack and Edge Functions started with live Hevy exchange disabled. Synthetic runtime smoke checks returned 401 for anonymous connect, 403 for foreign origin, 204 for allowed preflight and 303 to a safe blocked result for callback. No live provider request or health ingestion was performed.

`npm test` passed 27 tests, including ten handler/encryption security tests. `npm run test:db` passed 45 assertions across schema, ownership/cleanup and OAuth state tests. The build passed. OAuth state is expiring, single-use and cookie-bound; final credential writes require current generation and active enrollment. A second migration blocks fresh authorization during pending cleanup.

T3 is partial: server-side code exchange/encrypted persistence and the browser connection control exist, but real OAuth, provider scope evidence, refresh leases/concurrency and revoked-grant cleanup are not proven. T4 mapping/import is not implemented. Daniel is attaching provider connection information; await and evaluate it before G0/live enablement. Credentials in the vault do not by themselves establish provider permission.

The local preview stays in fixture mode. `scripts/start-local.mjs` serves functions while retaining a private temporary env file. Stop with Ctrl-C to remove that file; the Docker development stack remains available. The encryption key in ignored `.local/` is deliberately retained for reuse and must stay separate from database backups.

Browser regression after adding the Hevy control: `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` passed all 14 desktop/mobile checks and its production build. These checks stayed explicitly in fixture mode and performed no Hevy authorization.

## Approved local real-data test prepared — 7 December 2026

Daniel authorized a local own-account test without Hermes/AI. The actual configured five read-only scopes are recorded in decisions; the code reads only workout/exercise endpoints. The invited email was added locally without recording its value here. Local browser/backend URLs and the public key were configured in ignored `.env`, and the stack started with the live switch enabled. The registered callback is unchanged.

Validation actually run: 40 unit/security tests; 59 database assertions; 14 fixture-mode desktop/mobile browser checks; TypeScript/build; and the actual local Auth/Edge/browser flow with a disposable synthetic identity. The browser test exposed Kong's wildcard credentialed-preflight issue; a fixed-target same-origin Vite proxy resolved it. The verified handoff included an HttpOnly state cookie and intercepted Hevy navigation; no real provider request or health payload was captured. A same-user session reconfirmation now avoids unnecessarily cancelling in-flight actions; true identity changes still clear/cancel data.

To test manually: open `http://127.0.0.1:5173`, use Google sign-in for the invited identity, select Connections & settings → Connect Hevy, approve consent, then select Import next batch and Reload records after a moment. Repeat manual batches as needed. One batch imports at most ten source workouts, retaining only eligible initial history or previously tracked source IDs. Scan completion is distinct from verified coverage, so status stays partial. There is no automatic ingestion, edit/delete reconciliation, agent access or validated hosted pilot.

Provider data and tokens remain local; no health payloads belong in coding-tool outputs, logs, screenshots or Git. Token rotation is marked before a network request and saved atomically under a lease. An uncertain refresh cannot retry the old token; reconnect is required. Only a definite invalid-grant response triggers live provider-row cleanup. Broader deletion/backup recovery remains unvalidated and must be completed before pilot use.

## Workout metrics delivered — 7 December 2026

After Daniel reported that his account was connected, added eligible external-load volume, elapsed session duration and daily/weekly date frequency. Overview includes totals and selectable volume/duration charts. Date clicks filter history; session clicks open source details with exercise breakdowns and exclusions. Warmups are off by default and can be included explicitly. Unsupported/bodyweight/assisted sets and missing values do not become zero. Definitions/version live in `packages/metrics/training.ts` and its README. This is a descriptive eligible subset, not a universal workload score or guaranteed reproduction of Hevy's bodyweight totals.

Validation actually run: 60 unit tests (including classification, missing/zero values, source units, duration, DST and date boundaries); 16 isolated desktop/mobile browser checks; TypeScript/build; schema-generated relationship typing; and a metrics-specific real local API/browser smoke with a disposable invented owner/workout/catalog/set. The latter verified a known eligible volume and elapsed duration through the actual relationship query, then removed the synthetic data. A combined smoke also reached the metric assertions but timed out on a later unrelated OAuth handoff; the metrics-only rerun passed. No real health records or screenshots were read into coding context, and no existing records were rewritten. Browser screenshots were synthetic and visually inspected.

Tests now build into `.local/fixture-build` and use port 5174. The live dashboard/build on 5173 remains separate. `npm run types:db` regenerates public schema types without reading row values; run after schema migrations when updating typed browser queries. The pure metric module currently has browser/Node consumers only, so no Deno/MCP test claim is made.

## Apple Health implementation checkpoint (7 December 2026)

- AH0: **pending actual-phone evidence**. Xcode 27.2 is installed/setup and the phone is connected. Signing/HealthKit capability, readable writers/history/corrections and trusted HTTPS are not yet proven. See [device checklist](apple-health-device-checklist.md).
- AH1: native SwiftUI companion compiles unsigned for generic iOS. Local coverage inspection is independent of backend configuration. Google/Supabase native PKCE, explicit pairing, foreground sync, retry, disconnect and local sign-out are implemented but not demonstrated live.
- AH2/AH3: closed upload contract, digest-only device credential and generation/sequence/checkpoint/replay rules implemented. Migration/fixtures passed **33 pgTAP assertions**, then rolled back. The running Hevy database has not been reset or given this schema by the standalone test. Endpoint boots in the current Edge runtime and returns `apple_health_not_enabled`.
- Verification: **73 TypeScript tests**, TypeScript checks and **5 native Swift journal/contract tests** pass; the original unsigned iOS build succeeds. Native assertions include the shared synthetic wire fixture. No real Apple Health measurements were used.
- Pending: signed device run, live Auth/HealthKit/network proof, mapping validation, end-to-end crash/permission/locked-device behavior, background delivery, reconciliation and truthful source-aware Health dashboard. The companion always reports partial coverage. A failed/unreadable stream cannot delete records or advance its anchor; other readable streams can continue.
- AG1–AG5: read-only context API, machine-token settings, MCP and real Hermes activation remain subsequent work; this connector foundation does not enable them.
