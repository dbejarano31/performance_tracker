# Operator runbook

Status: local foundation only. Production is closed pending G0–G3.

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
