# Performance companion

Provisional AH1/AH3 foreground client. The SwiftUI app requests only four HealthKit read types and signs in through Supabase Swift/system-browser PKCE. The React PWA remains the dashboard.

Open `Companion.xcodeproj` in full Xcode (16.4 or newer; use a version supporting the connected iPhone). Deployment target iOS 17. Supabase Swift is exact-pinned at 2.40.0. Copy `Local.xcconfig.example` to ignored `Local.xcconfig` for signing/public backend settings. No private credentials go in build configuration. The project is reproducible with `python3 scripts/generate-ios-project.py`; configure signing through Local.xcconfig so regeneration preserves it.

See [the device checklist](../../docs/apple-health-device-checklist.md) for the actual-device, networking and coverage gates. Without backend configuration, the Health access and local coverage inspection buttons are usable; sign-in/upload are unavailable. The endpoint is disabled until explicitly enabled after those checks.

`Sources/SyncCore` is a dependency-free Swift package. Its journal persists one exact pending batch/next-anchor per metric; caller persists the journal before upload and after acknowledgment. Old/new owner queues cannot mix. The native adapter stores journal/session/device token in Keychain with `WhenUnlockedThisDeviceOnly`; no app files or cloud backup are used for health payloads. UUIDs/UTC strings/null encodings follow `packages/contracts/apple-health/batch.schema.json`. Semantic limits are enforced server-side too.

Run deterministic journal tests with:

```sh
swift test --package-path apps/ios-companion --scratch-path .local/swift-health-build
```

Full Xcode must be configured. A parser-only Swift check is not an iOS build, SDK type check or device demonstration. Background observers/delivery, full reconciliation, persistent source settings and Hermes activation are pending later slices; this build exposes bounded foreground sync and partial coverage. The web cockpit shows source-specific daily recorded summaries. Use `npm run cockpit` for the private local stack; see the development guide for gate configuration.
