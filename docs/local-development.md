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

## Cockpit display preferences (T2)

Overview uses a configurable cockpit: **Customize cockpit** shows/hides and reorders metric cards and panels; **Reset layout** restores defaults. The sidebar theme selector supports light, dark and the system appearance. Preferences apply to this browser, across accounts, and are not synced to a profile. Only theme and widget identifiers are saved in `pt-theme` and `pt-cockpit-v1`; health records, account identifiers and date/exercise filters are not persisted by these controls. If browser storage is unavailable, customization works for the current session.

Apple Health's availability panel contains no sample readings or readiness score. It remains unavailable until device ingestion and dashboard summaries are implemented and validated. Existing partial/stale coverage notices and volume exclusions still apply to all visible training cards.

## Usable private cockpit and foreground HealthKit sync

Run `npm run cockpit` after starting Docker and connecting Tailscale. It builds private static assets, starts the existing local backend, starts the restricted loopback proxy on port 54329 and configures Tailscale Serve HTTPS. Keep its terminal running and the Mac awake. Stop older separately launched proxy/helper processes before using the combined command. Ctrl+C stops its child processes; local database volumes are preserved. The persistent Tailscale route can be removed with `tailscale serve --https=443 off`.

The ignored `.env` supplies `COMPANION_ORIGIN=https://<mac-name>.<tailnet>.ts.net`, `APPLE_HEALTH_PAIRING_ENABLED=true` and `APPLE_HEALTH_ENABLED=true` for Daniel’s explicitly authorized local foreground test. Both Apple Health gates default false when absent. Provider credentials remain in Infisical. The browser build contains only the development public anon key and HTTPS address. No health records are embedded in builds. This uses private Tailscale Serve, never Funnel or a hosted deployment.

Open the HTTPS origin in a browser to use the cockpit. Google’s existing OAuth client must list the exact `<COMPANION_ORIGIN>/auth/v1/callback` provider redirect. Startup also configures the exact browser callback `<COMPANION_ORIGIN>/auth/callback`; native redirect remains `performance-tracker://auth/callback`. Existing loopback and Hevy callbacks are preserved. Remove `COMPANION_ORIGIN` and restart the helper to restore loopback Google login.

The proxy serves only the generated app shell/assets, exact login/session routes, the native pair/batch/disconnect routes and required read-only table routes/profile-enrollment RPCs. It forwards device proof for batch uploads, bounds bodies to 256 KiB and never follows upstream redirects or logs requests. Auth admin, SQL, Studio, arbitrary RPCs and table mutations remain blocked. RLS and the privileged functions independently enforce current enrollment, ownership and device generation. Agent access remains disabled. Hevy connection/import controls use the existing loopback dashboard; the private mobile route currently exposes retained workout reads only.

In the iPhone companion: sign in, pair once, request the four Health read types and tap Sync now with the phone unlocked and Tailscale connected. The updated native build performs up to 200 pages per metric within a two-minute foreground budget, preserving exact pending batches/anchors for safe retry. Repeated passes continue the fixed 90-day initial scan; retained history accumulates. Background synchronization, upstream correction propagation and full coverage remain unproven. The new native build adds a cockpit link, visible progress and distinct configuration/network/HTTP errors. Existing installed foreground clients can use the enabled backend too.

Use Refresh in the cockpit after a pass. Overview and Health show source-specific sleep, steps, active energy and resting heart rate. One sole observed writer is shown automatically; multiple writers require a selection. Source choices and health records stay in memory. Daily reads use actual local calendar boundaries, including DST, with bounded pagination (10,000 rows per metric/day). A limit produces an unavailable total, never an unlabeled partial sum. Initial source discovery is capped at 1,000 recent samples per metric; per-date reads load separately. Partial/stale flags remain explicit. Unknown dates remain missing; overlapping or midnight-spanning quantities are not summed; sleep uses asleep unions minus awake overlap on local wake date; resting heart rate shows the latest recorded observation.

Validation: `npm test`, `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`, native journal tests and the rolled-back database assertions. `node scripts/test-companion-pairing.mjs --browser` creates an invented identity, checks the actual private Auth/Edge/database boundary, uploads an invented sample when the upload gate is enabled, verifies exact replay and mobile cockpit display/sign-out, tests explicit deletion/revocation/disconnect, and removes its identity/invitation. It prints no tokens or record values. Real-phone results are separate manual evidence; do not capture real health screenshots or payloads in repository artifacts.

### Refresh and coverage display

Periodic/focus access rechecks refresh the same owner's cockpit in place, preserving filters, health date and source choices. Auth identity changes, offline transitions and failed/revoked access still clear records. Per-date health reads refresh when the snapshot changes; same-date readings stay visible during the check and are cleared if it fails. Cards distinguish an acknowledged sync from verified coverage, show the latest imported date and offer a date shortcut. Multiple observed writers require an explicit source selection rather than combining their records. These controls do not infer missing upstream data.

### Daily KPI and trend cockpit (T2/T6)

The cockpit's training and Health KPIs show **today in the profile timezone**, independently of the selected trend interval. The 7/28/90-day or custom range controls daily charts; values are printed below each chart without a tooltip or record click. The value strip scrolls to the latest dates, while the chart shows the entire period. Missing health dates and unsupported volume/duration remain unavailable; an empty training day is unknown when coverage is incomplete. Charts describe imported records, not a readiness score or a period-over-period improvement claim.

Health uses the existing paginated daily reader with at most four concurrent date requests, a maximum one-year range, cancellation on range/session changes, and no persistent health cache. Failed or truncated dates remain gaps. Today stays a daily snapshot even when a historical trend interval is selected.

Choose writers in **Connections & settings → Health data sources**. The same in-memory choices apply to Overview and Health, survive navigation and same-owner refresh, and clear with the owner's dashboard on sign-out/identity change. A sole observed writer is automatic; multiple writers require a choice. Recent-sample source discovery remains bounded. These display changes do not change provider gates, import coverage, or the initial 90-day backfill.

The overview uses one shared grid, mixing training and Health cards with the same visual treatment. Recorded workouts uses the calendar rather than a count/trend card; its dates still open workout history. Eligible loaded sets is no longer a cockpit widget. Older saved layouts discard retired widget IDs safely; use Reset layout to restore the current defaults. There is only one workout calendar.

### Oura scaffold

Connections & settings lists Oura with a disabled setup-pending button. This slice performs no provider request, secret lookup or database change. Pure request plans and provisional provider projections are covered with invented fixtures; see [Oura integration](oura-integration.md) for credentials, ownership, schema and provider gates required before connecting a real account. No Oura numbers appear in the cockpit until that live path is implemented and validated.

### Compact cockpit controls (T2)

Overview keeps the title, freshness badge and primary date/exercise filters visible. Expand **Filter details & data notes** for the exact interval/timezone, warmup inclusion and coverage explanations; invalid date warnings stay visible. The account name is a static label. Synthetic identity/state selectors live under **Demo tools**, available only in fixture mode; they are test controls, not account switching.

Mobile headers keep the signed-in account name on a dedicated row with refresh/sign-out actions. The workout calendar labels every displayed month with its year, including intervals spanning multiple months; dates retain Monday-first alignment.

### Athlete UI design review (T2/T6)

`npm run dev:ui-review` serves the first Overview review at `http://127.0.0.1:5175` using invented records only. Choose **Open demo workspace**. **Demo tools** exercises two synthetic owners and empty/partial/stale/reconnect/denied states. This command explicitly selects fixtures and `VITE_UI_PREVIEW=athlete`; the new presentation is enabled only in fixture mode. It does not replace the Supabase app on port 5173. The dark theme applies inside the review shell regardless of an older theme preference.

This slice follows [the UI specification](Performance_Tracker_UI_Spec.md): graphite/teal tokens, narrow desktop rail, mobile bottom navigation, selected-period counts and elapsed time, weekly frequency drilldown, source records and exercise-specific load/reps/sets observations. Shared `training-v1` calculations provide logged normal/failure/dropset counts independently of missing load or reps. Warmups and unknown classifications remain separate. Existing volume/duration behavior is unchanged. Exercise charts show only compatible recorded external load, keep missing values unavailable, and provide keyboard/tap selection plus a full observation table. Their displayed plot is capped at the latest 80 observations, with an explicit notice when truncated; dates retain actual local-date spacing.

The first review changes Overview and the surrounding shell; Workouts, Health and Settings retain their existing content and behavior with the scoped theme. Apple Health already exists in this workspace, so its route and source controls are retained rather than removed to match the document's earlier Hevy-only assumption. The ordinary cockpit, daily Health panels and display customization remain available in the existing app. Rolling the new Overview onto the live cockpit and reconciling its daily Health composition await design feedback; no provider gate or data scope has changed. Unimplemented credentials, deletion and provider controls remain explicitly unavailable.

Run `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e:ui-review` for the built PWA review at 1440×900, 1024×768, 390×844, 320×740 and 844×390. It checks filtering/drilldown, explicit missing/partial states, selected-owner clearing, offline reopening, keyboard focus, touch targets, reduced motion and semantic text-token contrast (AA). Screenshots use fixtures and go to the system temporary directory `performance-tracker-ui-review/`; no real-account screenshots or traces are captured. These Chromium checks do not substitute for real iPhone Safari/installed-PWA testing.

The UI document asks: “Start with one polished Overview screen using synthetic fixtures, obtain design feedback, and then apply the same system to the other views.” This is that first review slice. Further screen restructuring follows Daniel's feedback rather than enabling roadmap features.

### Forest glass appearance (T2)

The workspace uses a bundled decorative forest landscape with translucent cards,
light/dark themes and an opaque surface fallback when backdrop blur is unavailable.
The sidebar's subtle three-line Close sidebar / Open sidebar button collapses it
to a 56px rail containing only the button. The button moves to the right as the
panel expands. On phones navigation starts closed without reserving any sidebar width. The
header menu button opens a drawer over a dimmed workspace. Selecting a view,
tapping outside or pressing Escape closes it; focus stays inside the open drawer
and background scrolling is paused.
Hidden navigation is removed from keyboard access;
the button reports its expanded state. This layout choice stays in memory only.
This presentation also applies to the synthetic athlete review. No external image
requests or provider configuration are required.


### Minimal measure cards (T2)

Health and training measure cards show today's reading and a trend with value/date
axes. Daily values and Details expand for exact observations, provenance, coverage,
and metric definitions. Missing-reading reasons and compact partial/stale notices
remain visible. This replaces the earlier always-visible daily value strip; metric
calculations, units, source choices and missing-data behavior are unchanged.

### Activity cockpit refinement (T2/T5/T6)

Recorded workouts use the month calendar for intervals under 90 days and a Monday-aligned daily activity heat map for 90–366 days. Each date still opens its workout records. Empty cells preserve incomplete coverage. External-load volume uses recorded training days only, with missing classifications left as gaps. Workout time retains its calendar-date trend. The latest recorded training day and last successful Hevy check remain visible.

The local Hevy worker now recovers up to ten missing exercise-template types per lease, prioritizing recently used templates. A page missing metadata preserves an existing verified provider type. The scheduler continues these bounded reads after the initial scan completes, and retries unavailable types after a day. No load or volume is inferred from exercise names.

For steps and active energy, Automatic selects the writer and latest date with a usable source-specific daily total. One writer is used for the entire trend, and the active choice is shown on the card. An explicit source choice in Connections overrides Automatic. Sleep and resting-heart-rate source selection remain unchanged; overlapping or midnight-spanning quantities remain unavailable.

### Aggregate-only cockpit

The cockpit shows the calendar/heat map, current recorded-day metrics and selected-period trends. The recent-sessions card displays an aggregate count and links to the official Hevy profile externally; the app no longer exposes workout-history or individual workout detail routes. The normalized backend records remain necessary for shared calculations and future authorized agent queries. Connection status, coverage, selected writers, received timestamps and training metric settings are in Connections.

The 90-day activity view reads prioritized current dates and then up to seven days per range request, with bounded pagination and enrollment checks. Within one signed-in dashboard, daily reads are reused in memory across range/view changes until a batch with sample changes increments the health stream's data revision. Empty acknowledgments retain the revision. The shared metric definitions and sleep/midnight overlap handling apply to each returned day. Owner changes discard all in-memory data. No detailed records are stored in browser caches.
