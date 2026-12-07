# Local development

## Repository-managed infrastructure

The following files are the source of truth and must be reviewed and committed with application changes:

- `supabase/config.toml`: local Supabase and OAuth configuration. It references runtime environment variables; it contains no secret values.
- `supabase/migrations/`: ordered database infrastructure-as-code. Tables, functions, grants, RLS policies, and schema changes belong here.
- `supabase/tests/database/`: pgTAP acceptance tests for database behavior and access isolation.
- `scripts/start-local.sh`: launches the Node runtime helper, retrieves Google/Hevy credentials from Infisical and starts the local Supabase stack and Edge Functions.
- `scripts/test-db.sh`: starts a database-only stack and runs all versioned database tests without requiring Google credentials.

Docker containers, volumes, generated Supabase files, `node_modules`, build output, and `.env` files are local runtime state and are intentionally not committed.

## One-time setup

1. Install Docker, Node.js 22.18.0 (`nvm use`) and npm 10.9.3. The Infisical CLI is not required: Node uses the authenticated API. Synthetic database checks need no provider credentials.
2. Use the existing ignored `.env`, or create one with `INFISICAL_CLIENT_ID`, `INFISICAL_CLIENT_SECRET`, `INFISICAL_PROJECT_ID`, `INFISICAL_ENVIRONMENT` and `INFISICAL_SECRET_PATH`. Do not put secret values in Git.

3. Set the Universal Auth bootstrap credentials in `.env`. Leave provider credentials in the vault.
4. Confirm the Infisical machine identity can read these secrets in the `dev` environment at `/`:
   - `GCP-OAUTH-CLIENT-ID`
   - `GCP-OAUTH-CLIENT-SECRET`
   - `HEVY-CLIENT-ID`
   - `HEVY-CLIENT-SECRET`
5. Configure the Google OAuth client with:
   - Authorized JavaScript origin: `http://localhost:5173`
   - Authorized redirect URI: `http://127.0.0.1:54321/auth/v1/callback`

## Start the complete local stack

```bash
./scripts/start-local.sh
npm ci
npx playwright install chromium
npm run dev
```

The helper keeps Google values in process environment. Hevy function configuration uses a temporary file with mode 0600 in a private temporary directory; it is removed when the helper exits normally. It does not write provider credentials into the repository or frontend. The helper restarts only this project’s local stack using Supabase’s normal backup-preserving stop, so the database-only test stack can become a full development stack.

## Run checks

```bash
npm test
npm run typecheck
npm run build
npm run test:e2e
./scripts/test-db.sh
```

`test-db.sh` is intentionally independent of Google OAuth. It applies pending local migrations and validates RLS on the database-only Supabase stack. Tests use synthetic records inside rolled-back transactions. `supabase/seed.sql` contains only two invented users and workouts. Never apply this seed to production.

## Reset local database state

For a clean local database, stop the stack and remove its data volume:

```bash
npx --yes supabase@2.116.0 stop --workdir . --no-backup
./scripts/start-local.sh
```

This affects only local development data. Migrations recreate the database schema.

## Deployment rule

Never create schema or RLS resources manually in Supabase Studio as the canonical deployment path. Create an ordered migration, add or update pgTAP coverage, and deploy the migration through the target environment's Supabase workflow.

## Current foundation and limits

The web entry point is `apps/web/src/main.tsx`. `packages/contracts/browser.ts` defines the T2 browser projection shared by the Supabase and synthetic implementations. Versioned agent JSON Schemas, shared training calculations and the MCP adapter remain T6/T7 work.

The additive foundation migration renames `profiles.id` to `user_id`, adds workout ownership constraints and restricts imported tables to reads. Active enrollment is checked against the persisted verified Auth email, including after invitation revocation. A migration preserves the original schema history; do not edit an applied migration.

The existing Infisical `dev` label identifies a secrets location, not a second hosted app environment. Google/Microsoft browser login code is implemented; provider configuration and live sign-in for both identities remain G2 work. Real iPhone Safari/installed-PWA checks remain open. Existing Google bootstrap is preserved; do not use live OAuth for database fixtures.

## Try the T2 workspace without credentials

Default mode is `fixtures`, even in a production build. It never contacts Supabase or Hevy, and does not persist the preview identity or workout records. `npm run dev` provides the development UI. Choose **Open demo workspace**, use the top preview controls to change identity/state, filter workouts, and open individual records.

For the installable/offline app shell, use the built preview:

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 5173 --strictPort
```

Open `http://127.0.0.1:5173`. Service workers are enabled only in the built preview, not the Vite dev server. The worker precaches static build assets with no runtime API caching. Offline mode clears displayed records and explains why data is unavailable. Reopening the fixture app requires choosing a synthetic identity again.

Browser checks use the built preview and exercise desktop/mobile Chromium. On this Mac use the installed Chrome:

```sh
PLAYWRIGHT_CHANNEL=chrome npm run test:e2e
```

CI installs Playwright Chromium and runs `npm run test:e2e` without that variable. Traces are disabled. Test screenshots contain invented data only and are written to the system temporary directory. Mobile Chromium emulation is not a real iPhone/Safari acceptance check.

## Explicit development Supabase mode

Set `VITE_DATA_MODE=supabase`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in your local environment, then restart Vite/rebuild. These are browser-visible configuration values; never use a service-role key. Use only a development backend with synthetic data during this slice, not production health data. A missing configuration shows a setup screen rather than falling back to an authenticated fixture identity.

Start the full local Supabase stack using the existing Google/Infisical procedure above. The database-only test stack does not expose Auth or PostgREST. The browser supports Google and Microsoft OAuth with PKCE. Configure exact Supabase Auth callback and frontend `/auth/callback` URLs for the selected frontend origin (`localhost` and `127.0.0.1` are different). The frontend redirect contains no query parameters; only a validated navigation path is stored in sessionStorage. Codes/errors are removed from the callback URL before display.

Microsoft requires an Azure OAuth application, client/tenant configuration and secret in Supabase Auth before that button can work. No Azure credentials or live provider configuration were supplied or changed. Google’s existing configuration is preserved. Confirm trusted/verified email semantics with both providers during G2; client code alone is not evidence that those gates pass.

The browser verifies the server identity, activates the invited profile, loads RLS-protected records, then rechecks enrollment before rendering. Identity changes cancel older loads and clear data. Access is rechecked on visibility and every minute. A failed sign-out keeps the screen cleared and requires retry. Reads request `cache: no-store`; no workout data is put in localStorage, sessionStorage, IndexedDB or service-worker runtime caches. Supabase’s supported login-session persistence is separate.

The current browser read is capped at 500 newest workouts and warns that coverage is incomplete when that cap is reached. Server-side pagination and the versioned agent summaries remain later work. Workout volume, elapsed duration and date-frequency definitions now live in `packages/metrics/training.ts`. Hevy authorization and a bounded manual import are implemented for the approved local-only test. Profile edits, agent-token issuance, full delete/disconnect workflows, automatic sync and reconciliation remain unfinished.

## Hevy credentials and local callback

`node scripts/check-hevy-secrets.mjs` verifies only the availability of the two named vault secrets, without printing values. `./scripts/start-local.sh` now needs Node/Docker and network access to Infisical; it does not need the Infisical CLI. It remains running to serve functions. The CLI and SDK versions are pinned.

Use the canonical frontend `http://127.0.0.1:5173`, backend `http://127.0.0.1:54321`, and exact Hevy callback `http://127.0.0.1:54321/functions/v1/hevy-oauth-callback`. Mixing `localhost` and `127.0.0.1` can prevent the browser-binding cookie from working. The Hevy cookie is HttpOnly, SameSite=Lax, scoped to the callback, and lasts ten minutes (Secure on HTTPS). Browser requests include credentials and require the exact allowed origin.

The generated `.local/provider-encryption-key` is mode 0600 in a Git-ignored directory. It is separate from the database, client secret and temporary config. Keep a protected copy for local recovery; losing it requires reauthorization. Do not copy it into a database dump or the backup store. Startup reuses this key rather than silently rotating it. This is local key management, not a validated production backup procedure.

`HEVY_LIVE_ENABLED` defaults to false. Do not enable it until G0 testing conditions and the read-only app scopes are evidenced. The connection control in Supabase mode reports this gate; fixture mode remains fully isolated. Completing OAuth stores encrypted credentials and marks a connection. Use Import next batch to queue one provider page, then Reload records. Token refresh runs under the same exclusive lease; uncertain refresh requires reconnect rather than reusing a possibly consumed token. Live payload validation remains open.

## Current approved local Hevy test

Daniel authorized his own local dashboard-only test and confirmed five read-only scopes. This local setup has `HEVY_LIVE_ENABLED=true`; default tooling remains off unless configured. `scripts/configure-local-hevy.mjs <invited-email>` captures only the local public browser key into ignored `.env`, enables the local test and adds the supplied invitation. Never run this against a hosted/production backend. The helper uses fixed local URLs and does not print CLI secrets. Actual configured scope metadata is retained; only workout/exercise reads are implemented.

After `./scripts/start-local.sh`, build and serve the frontend in Supabase mode. Use exactly `http://127.0.0.1:5173` to keep browser cookies consistent. Sign in with Google using the invited identity, choose Connections & settings, connect Hevy, complete consent, then queue an import batch. It processes one page asynchronously. Reload records after a moment; repeat batches as needed. The fixed cutoff is 90 days before connection creation. Scan completion is marked separately from verified complete coverage; reconciliation is not implemented, so completeness stays partial.

The local function proxy in Vite development/preview routes `/functions/v1` to the fixed local gateway. This avoids Kong's wildcard preflight for cookie-bearing local fetches; callback navigation still uses port 54321. It does not change owner checks or expose a generic upstream proxy. Do not treat it as a tested Cloudflare/Supabase cross-site production cookie design.

`node scripts/test-local-hevy-runtime.mjs --browser` creates a disposable synthetic local identity, validates actual Auth/Edge/browser boundaries and the state cookie, intercepts provider navigation, then removes the synthetic identity/invitation. It uses no real provider grant, no health data, no screenshots and no traces. It requires the live-mode local preview and installed Chrome. Ordinary `npm run test:e2e` builds fixture mode into `.local/fixture-build` and serves it on port 5174; it does not replace the live build on 5173. PWA shell updates automatically; refresh an already open preview tab if it still shows synthetic mode.

The initial source mapping follows the official OpenAPI contract conservatively. Source kg, null repetitions, set positions/types and available duration/distance/RPE are preserved. Load semantics stay unknown, with no universal volume score. Provider notes remain text. No raw payload archive or AI integration is created. Supabase local stop/backup copies are also data copies; encrypted production backups and complete backup deletion remain T8 work, so this is not a hosted pilot.

## Workout metrics

Refresh the Overview for eligible external-load volume (kg × reps), elapsed workout time and a daily/weekly frequency view. Click a date to filter history; click a session bar for details. The volume warmup checkbox changes only the volume set selection. Exercise filters restrict volume to that exercise while duration remains whole-session time. Workout details show the eligible exercise breakdown and exclusion reasons. See `packages/metrics/README.md` for exact definitions and missing-data behavior.

The browser joins exercise catalog metadata and reads existing end/duration fields under the same owner/enrollment policies. `packages/contracts/database.generated.ts` was generated from public schema metadata only; it contains no row values. No migration or rewrite of imported workouts was required. Partial source coverage and unsupported/missing load types remain explicit. User-reported connection success is not a claim that full G1 synchronization/reconciliation or hosted operations gates pass.

For an actual local API/browser check with invented records only, use `node scripts/test-local-hevy-runtime.mjs --browser --metrics`. It creates a disposable synthetic owner, inserts a known workout/catalog/set, checks the rendered metric, and deletes that owner and invitation afterward. It never uses the real provider grant, reads real records into tool output, takes screenshots or follows Hevy navigation. The metrics-only check does not re-test the separate OAuth browser handoff.
