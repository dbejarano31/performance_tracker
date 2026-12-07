# Apple Health first-device proof (AH0)

Status: pending actual-device demonstration. Daniel reports iOS 26.6.2. Xcode 27.2 is now installed and its first-launch setup completed; the unsigned iOS build succeeds and the five deterministic Swift journal/contract tests pass. The phone is connected; signing/HealthKit provisioning and coverage remain to be demonstrated. No paid enrollment or public deployment has been requested. The initial companion foreground path and backend are provisional until this proof is complete.

## Build and inspect without uploading

1. Install/open full Xcode, accept its license and install the iOS platform. Select Xcode in Settings → Locations → Command Line Tools. Use the full Xcode toolchain for SwiftPM tests.
2. Open `apps/ios-companion/Companion.xcodeproj`. Select the Companion scheme, your iPhone and your signing team; choose a unique bundle identifier. Use `Local.xcconfig` (copy the example) for local overrides. Do not enter service-role, provider, agent or device keys. No backend URL/key is required for the local-only coverage buttons.
3. Enable Developer Mode on the phone if Xcode requests it, and trust the Mac. Verify HealthKit signing works with the chosen account before paying for any membership. Build/run. The unsigned generic iOS build has succeeded in this workspace; that does not prove signing or device execution.
4. In Huawei Health, enable the intended Apple Health sharing. In Apple's Health app, inspect Data Sources & Access for sleep, steps, active energy and resting heart rate. Do not assume one shared dataset implies the other three.
5. In the companion, tap Request Health access and choose the four read types. Tap Check readable data on this phone. This reads locally; it does not pair or upload. A completed permission sheet is not proof of granted reads. Empty/limited/locked results remain unknown.
6. Record only the non-measurement evidence below. Do not commit exported Health archives, measurements, names/emails, screenshots of health records, access tokens or native state.

| Type | Readable? | Writer bundle identity / exporter vs direct source | Earliest readable history / within 90-day window? | Stages/units preserved? | Upstream edit/delete propagation? |
| --- | --- | --- | --- | --- | --- |
| Sleep | Pending | Pending | Pending | Pending | Pending |
| Steps | Pending | Pending | Pending | Pending | Pending |
| Active energy | Pending | Pending | Pending | Pending | Pending |
| Resting heart rate | Pending | Pending | Pending | Pending | Pending |

Also record app/watch versions, Huawei region/app variant, Xcode/iOS SDK version, and whether foreground reads work after locking/unlocking. The local inspector samples one bounded page per type; it does **not** prove earliest history, full enumeration, permission status or correction propagation. Verify those separately on-device without pasting measurements here.

## Networking and authenticated upload

The Mac's existing `127.0.0.1` URLs cannot be used directly on the phone. Before enabling uploads, choose a trusted HTTPS endpoint reachable from the iPhone, with Auth redirects and gateway/function routing configured for the same deployment. No public tunnel or hosted real-data deployment was created by this implementation.

- Supabase Auth must allow the exact native redirect `performance-tracker://auth/callback`; the Supabase SDK uses system-browser PKCE. The Google provider redirects back to Supabase as before. Do not replace the Hevy callback URI.
- Set only the public `SUPABASE_URL` and `SUPABASE_ANON_KEY` in ignored `Local.xcconfig`. Auth and HealthKit/upload records use non-synchronizable, unlock-required, this-device-only Keychain storage; no file/health response cache is used.
- Apply/test the additive Apple Health migration to the chosen development backend after AH0 mapping review. The standalone synthetic DB check rolls its schema back; it does not install it in the running dashboard database.
- `APPLE_HEALTH_ENABLED=true` must be explicitly present in the Edge Function environment after the coverage/network review. It defaults closed. The existing Hevy startup script does not silently enable it.
- Sign in with the existing invited Google identity, pair explicitly, then request access and Sync now. Pairing returns one random device token, stores only its digest server-side, and binds it to the current owner/device/generation. Replacing a phone preserves retained records/cutoff and resets stream checkpoints, invalidating the old queue. Pair again if a response was lost before local persistence.
- The first build implements bounded **foreground** passes (up to 20 pages per type per tap), durable retries and exact server acknowledgments. Repeat Sync now to continue a large history. It makes no scheduled/background-delivery promise. Background observer/locked-device testing is a later real-device step, not a feature inferred from the presence of a HealthKit entitlement.
- Disconnect explicitly revokes device authorization before deleting normalized samples/checkpoints/receipts. Apple's/Huawei's original stores are outside the hub. No backup archives are configured for this new connector; app-controlled copies must be included in the existing backup/deletion procedure before a pilot.

## Remaining proof and implementation

- Run the signed build on the phone and resolve any entitlement/Developer Mode issues. The unsigned build passes with Xcode 27.2. Supabase Swift is exact-pinned at 2.40.0; transitive dependencies are locked in `Companion.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved`. Five native journal/contract tests pass, including the shared synthetic JSON fixture.
- Confirm UUID/stage/source/version mappings against real readable data; no sensor attribution is inferred from an exporter writer.
- Verify exact 90-day boundary/overlapping intervals, history limits, anchor validity after permission changes/reinstall, and corrections moving a tracked sample outside the original predicate. No reconciliation/full-coverage claim is implemented.
- Verify on-device crashes before/after durable writes, lost ACKs, network loss, locked Keychain/HealthKit, account changes, replaced phones and disconnect races. The deterministic journal tests cover acknowledgment semantics, not iOS behavior.
- Implement/prove source selection and overlap-safe health summaries/dashboard after observing the records. The existing Hevy dashboard does not yet show Apple Health data.
- Implement read-only agent API/tokens/MCP after ingestion proof. No agent access has been enabled by this work.
