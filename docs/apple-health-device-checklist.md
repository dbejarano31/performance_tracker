# Apple Health first-device proof (AH0)

Status: bounded real-device reads are observed for all four requested types, with Huawei writers for sleep/resting heart rate and iPhone writers for steps/active energy. The private HTTPS foreground path and daily cockpit are implemented and synthetically validated. The signed updated companion is installed on the connected iPhone. Actual phone-to-hub upload, retained history completeness and upstream correction propagation still require observation; background sync and agent access remain disabled. No public deployment or paid enrollment was performed.

## Build and inspect without uploading

1. Install/open full Xcode, accept its license and install the iOS platform. Select Xcode in Settings → Locations → Command Line Tools. Use the full Xcode toolchain for SwiftPM tests.
2. Open `apps/ios-companion/Companion.xcodeproj`. Select the Companion scheme, your iPhone and your signing team; choose a unique bundle identifier. Use `Local.xcconfig` (copy the example) for local overrides. Do not enter service-role, provider, agent or device keys. No backend URL/key is required for the local-only coverage buttons.
3. Enable Developer Mode on the phone if Xcode requests it, and trust the Mac. Verify HealthKit signing works with the chosen account before paying for any membership. Build/run. The unsigned generic iOS build has succeeded in this workspace; that does not prove signing or device execution.
4. In Huawei Health, enable the intended Apple Health sharing. In Apple's Health app, inspect Data Sources & Access for sleep, steps, active energy and resting heart rate. Do not assume one shared dataset implies the other three.
5. In the companion, tap Request Health access and choose the four read types. Tap Check readable data on this phone. This reads locally; it does not pair or upload. A completed permission sheet is not proof of granted reads. Empty/limited/locked results remain unknown.
6. Record only the non-measurement evidence below. Do not commit exported Health archives, measurements, names/emails, screenshots of health records, access tokens or native state.

| Type | Readable? | Writer bundle identity / exporter vs direct source | Earliest readable history / within 90-day window? | Stages/units preserved? | Upstream edit/delete propagation? |
| --- | --- | --- | --- | --- | --- |
| Sleep | Observed, bounded page | Huawei writer | Pending | Pending | Pending |
| Steps | Observed, bounded page | iPhone writer | Pending | Pending | Pending |
| Active energy | Observed, bounded page | iPhone writer | Pending | Pending | Pending |
| Resting heart rate | Observed, bounded page | Huawei writer | Pending | Pending | Pending |

Also record app/watch versions, Huawei region/app variant, Xcode/iOS SDK version, and whether foreground reads work after locking/unlocking. The local inspector samples one bounded page per type; it does **not** prove earliest history, full enumeration, permission status or correction propagation. Verify those separately on-device without pasting measurements here.

## Networking and authenticated upload

The Mac's existing `127.0.0.1` URLs cannot be used directly on the phone. Before enabling uploads, choose a trusted HTTPS endpoint reachable from the iPhone, with Auth redirects and gateway/function routing configured for the same deployment. No public tunnel or hosted real-data deployment was created by this implementation.

- Supabase Auth must allow the exact native redirect `performance-tracker://auth/callback`; the Supabase SDK uses system-browser PKCE. The Google provider redirects back to Supabase as before. Do not replace the Hevy callback URI.
- Set only the public `SUPABASE_URL` and `SUPABASE_ANON_KEY` in ignored `Local.xcconfig`. Auth and HealthKit/upload records use non-synchronizable, unlock-required, this-device-only Keychain storage; no file/health response cache is used.
- Apply/test the additive Apple Health migration to the chosen development backend after AH0 mapping review. The standalone synthetic DB check rolls its schema back; it does not install it in the running dashboard database.
- `APPLE_HEALTH_ENABLED=true` must be explicitly present in the Edge Function environment after the coverage/network review. It defaults closed. The existing Hevy startup script does not silently enable it.
- Sign in with the existing invited Google identity, pair explicitly, then request access and Sync now. Pairing returns one random device token, stores only its digest server-side, and binds it to the current owner/device/generation. Replacing a phone preserves retained records/cutoff and resets stream checkpoints, invalidating the old queue. Pair again if a response was lost before local persistence.
- The current build implements bounded **foreground** passes (up to 200 pages per type within a two-minute budget per tap), durable retries and exact server acknowledgments. Repeat Sync now to continue a large history. It makes no scheduled/background-delivery promise. Background observer/locked-device testing is a later real-device step, not a feature inferred from the presence of a HealthKit entitlement.
- Disconnect explicitly revokes device authorization before deleting normalized samples/checkpoints/receipts. Apple's/Huawei's original stores are outside the hub. No backup archives are configured for this new connector; app-controlled copies must be included in the existing backup/deletion procedure before a pilot.

## Remaining proof and implementation

- Run the signed build on the phone and resolve any entitlement/Developer Mode issues. The unsigned build passes with Xcode 27.2. Supabase Swift is exact-pinned at 2.40.0; transitive dependencies are locked in `Companion.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved`. Five native journal/contract tests pass, including the shared synthetic JSON fixture.
- Confirm UUID/stage/source/version mappings against real readable data; no sensor attribution is inferred from an exporter writer.
- Verify exact 90-day boundary/overlapping intervals, history limits, anchor validity after permission changes/reinstall, and corrections moving a tracked sample outside the original predicate. No reconciliation/full-coverage claim is implemented.
- Verify on-device crashes before/after durable writes, lost ACKs, network loss, locked Keychain/HealthKit, account changes, replaced phones and disconnect races. The deterministic journal tests cover acknowledgment semantics, not iOS behavior.
- Implement/prove source selection and overlap-safe health summaries/dashboard after observing the records. The cockpit now has source-specific health cards and per-date reads; actual device-to-cockpit coverage remains a manual proof.
- Implement read-only agent API/tokens/MCP after ingestion proof. No agent access has been enabled by this work.

### 11 December device observation and private sign-in preparation

Daniel supplied a device screenshot showing the signed companion running and readable records observed for all four requested types. Sleep and resting heart rate reported the Huawei Health Europe writer; steps and active energy reported the iPhone writer. This proves bounded local reads, not Huawei coverage for steps/energy, earliest history, full enumeration or upstream corrections. No measurements or identifying source/device labels are retained here. The screenshot's generic connection failure does not establish a network cause; the workspace had no native backend override file at inspection.

A login-only Tailscale proxy and ignored native public configuration are now prepared. See the private iPhone sign-in procedure in `local-development.md`. Actual iPhone HTTPS access, the Google Console callback registration and a successful invited native login still require demonstration. Apple Health uploads remain blocked by the proxy; no end-to-end ingestion is claimed.

Mac-side verification: the private HTTPS connection page and Auth health return 200 with a trusted certificate; Google authorization returns 302 with the exact configured tailnet callback. Auth admin, workout REST and Apple Health pairing paths return 404. The updated unsigned generic iOS build succeeds and its built Info.plist contains the selected HTTPS URL and public key. Unit/contract checks include route allowlist/bypass cases. These checks do not prove iPhone connectivity, Google Console registration or native login.

Pairing follow-up: a separate `APPLE_HEALTH_PAIRING_ENABLED` gate now permits device enrollment and disconnect while `APPLE_HEALTH_ENABLED` remains false. The private proxy permits those two exact POST routes and still denies batch uploads. The actual HTTPS/Auth/Edge/database runtime test passed with a disposable invented identity: anonymous/noninvited/revoked access and owner injection fail; pairing issues a random secret, replacement rotates it and preserves the fixed 90-day cutoff; disconnect succeeds. Both proxy and direct function reject uploads. Synthetic identity/invitation cleanup completed. The 33 rolled-back database assertions and 76 unit/contract tests pass; TypeScript checks pass. Actual iPhone pairing remains the next manual check, and no real health sample was uploaded by this validation.


### Usable foreground cockpit iteration

Daniel authorized continuing through a usable private cockpit. Both ignored local gates are now enabled for foreground pairing/upload. `npm run cockpit` is the combined startup command; the private HTTPS root serves the actual app. Exact native upload and read-only browser table routes are allowed, with no administrator/SQL/general mutation routes. The cockpit has per-date, per-source health cards, raw contributing-record inspection, refresh, themes and customization. Daily loads use actual timezone boundaries and bounded pagination rather than using a truncated historical preview as a daily total. Missing and ambiguous values remain unavailable.

A signed update was built with the existing team/profile and installed on the connected phone; it adds a cockpit link, distinct backend/network errors and visible progress during bounded foreground imports (up to 200 pages per metric within two minutes). The synthetic runtime test verifies an actual HTTPS batch acknowledgment, exact replay without duplication, mobile cockpit rendering, clearing on sign-out, explicit deletion and revoked enrollment/disconnect. The latest web suite has 20 passing desktop/mobile checks and 83 passing unit/contract checks; five deterministic Swift tests and the signed build pass. These are synthetic/build checks, not a claim that the phone has completed its real backfill. The next manual step is Sync now in the updated companion, then Refresh in the private cockpit.

Final private-boundary check also passes with pagination headers preserved and an overnight synthetic sleep interval whose awake segment is before local midnight. The daily reader fetches those earlier awake intervals before calculating the selected wake date. The final combined `npm run cockpit` launcher is running, and the updated signed companion is installed. Actual user measurement values were neither inspected nor logged during validation.

12 December display/refresh follow-up: aggregate-only diagnostics confirm imported rows and acknowledged streams for all four metrics. Imported date coverage differs by metric; blank newer dates are not a failed database import. Source-selection prompts and per-card latest-date shortcuts now make this visible. Periodic/focus security rechecks preserve the dashboard and chosen date in place, with regression coverage confirming that revoked access still clears it. No measurements or identifying source names were selected for diagnosis.

### Automatic sync (AH3)

The companion now registers HealthKit observers at launch and requests hourly
background delivery for the four existing read types after authenticated pairing.
It attempts sync after restore, sign-in/pairing and while active at one-minute
intervals. Notifications request a bounded per-metric pass. The same durable
journal and acknowledged anchor are used for automatic and manual passes.
Sign-out/disconnect disable background delivery; unavailable protected storage
or HealthKit reads defer work. The dashboard already loads on login/focus and
periodically while open. Actual iOS background cadence, locked-device delivery,
and Huawei writer freshness remain device proof items.
