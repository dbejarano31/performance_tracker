# Implementation decisions

The approved product decisions are in [Performance_Tracker_Decisions.md](Performance_Tracker_Decisions.md).

- 6 December 2026: start with T0/T1 as instructed by the handoff. Retain the existing Google authentication setup and historical migration; correct security through an additive migration. Provider-specific mapping, secrets, jobs and machine handlers are deferred to their slices.
- Older-history backfill remains a post-pilot review item. No live access or deployment is authorized by feasibility documentation.

## Codebase design guidance

Daniel requested Matt Pocock's [codebase-design skill](https://github.com/mattpocock/skills/blob/main/skills/engineering/codebase-design/SKILL.md) for repository setup. Read and applied on 6 December 2026. Use small module interfaces, concentrate implementation knowledge, and test through the caller's interface. Keep the specification's shared contracts, deterministic metrics and thin Hermes adapter responsibilities; introduce no generic provider framework or speculative adapter layers. Existing reserved package directories are delivery locations, not implemented modules.

## Local database validation

6 December 2026: Docker-backed tests revealed that the catalog reference could block a cascading connection/account deletion. Migration `20261206100000_catalog_cleanup_cascade.sql` makes catalog-to-instance deletion cascade while preserving composite ownership checks. Importers must update catalog metadata in place rather than delete and recreate templates. The suite now passes all 31 assertions, including six cleanup regression checks. Full deletion/revocation and backup cleanup remain later delivery tasks.
