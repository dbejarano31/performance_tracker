# Performance Tracker — UI redesign specification

Version 1.0 · 22 December 2026  
Status: proposed design direction for review; supplements the Performance Tracker implementation specification.

## 1. Design brief

Create a private, premium athlete dashboard that makes workout and wearable data easy to explore. The app should feel like a personal performance console, not an enterprise reporting portal, generic fitness app, or AI chat product.

Reference: [Athlete OS reel by Kevin Rudd](https://www.instagram.com/reel/DhNzEw2x0jp/). Observed visual traits: compact vertical navigation, dark blue-gray panels, softly rounded cards, colorful charts, a large page-level summary, global date controls, dense but structured information, contextual chart tooltips, and varied card sizes. The reel also demonstrates workout analysis, a calendar, and nutrition panels; its caption describes muscle and annual heatmaps.

Use these general patterns, **not an exact reproduction** of the reference. The palette, layouts, wording, component dimensions, and interaction choices below are proposed original design decisions. The reel is filmed at a distance; precise fonts, colors and all details are not reliably identifiable. The existing app repository/actual prototype was not inspected.

### Scope guardrails

- Retain the existing React/TypeScript/Vite PWA, backend, login flow, data contracts, calculations, and privacy guarantees.
- MVP navigation: Overview, Workouts, Connections & Settings. Exercise history is accessible from Overview and workout details. Do not introduce a separate service or backend API merely for aesthetics.
- Hevy data only in the first release. Design reusable panels that can later support Apple Health, Oura and validated wearable records, but do not display fabricated health values or disabled feature tabs in live MVP navigation.
- This is a read-only analytics interface. Hermes remains responsible for coaching, goals, recommendations and interpretation. No chat, workout planning/editing, meal log, calendars or partner account switching in MVP.
- UI text and visual encodings must use the existing metric definitions and evidence. No invented readiness/recovery score, personal record claim unless supported, or misleading cross-exercise volume totals.
- Distinguish the logged-in user; never show Sarah's data in Daniel's session or vice versa.

## 2. Visual direction

**Design language:** dark graphite with a cool teal accent, restrained depth, editorial typography, asymmetric but orderly data-rich cards, and carefully separated visualization colors. Default dark theme; light theme is optional, not part of this redesign.

### Design tokens

Centralize CSS custom properties; use semantic tokens rather than hardcoded colors in components.

| Token | Value | Use |
|---|---|---|
| --bg | #10151D | main canvas |
| --nav | #121923 | sidebar |
| --surface | #19222D | default panel |
| --surface-raised | #222E3B | hover/raised surface |
| --surface-inset | #141D27 | chart wells and inputs |
| --border | #344252 | subtle dividers, card borders |
| --text | #F1F5F9 | main text |
| --text-secondary | #A9B6C5 | labels and context |
| --text-muted | #91A1B2 | subdued text |
| --accent | #60D8BF | active navigation and primary action |
| --accent-soft | #193D39 | active fill |
| --training | #61D9C0 | workout count/working sets |
| --load | #A89CFB | external load trends |
| --cardio | #68B7F6 | future activity |
| --sleep | #9F9CFB | future sleep |
| --heart | #F58EA1 | future HR/HRV series |
| --warning | #F3C172 | delayed or partial data |
| --error | #FF9B9B | connection failure |

Use color sparingly and consistently. Do not equate every increase/decrease with good/bad; use neutral arrows and numerical deltas for descriptive comparisons. Labels supplement every semantic color. Verify text contrast (WCAG AA) in the actual background/shading.

Use a very subtle radial cool-toned canvas gradient, if desired; surfaces remain largely opaque. A 1 px border, minimal shadow, and slightly lighter top edge create depth. Avoid blur-heavy glass effects that reduce text clarity or performance. No photos, illustrations, gradients inside every card, oversized pill badges, neon glows, or stock fitness imagery.

### Typography

- Inter (locally hosted if already available), otherwise system sans-serif; tabular figures for metrics.
- Page headline 30–34 px/1.15, weight 600; mobile 24–28 px.
- Hero metric 34–40 px/1.05, weight 600, units 14–16 px.
- Card title 14–16 px/1.4, weight 600.
- Body 14 px/1.5; secondary detail 13 px/1.4; chart labels 12 px minimum.
- Human-centered sentence case, concise labels; use all-caps only for rare short technical indicators.
- Avoid excessive headings or introductory explanations: show numbers and charts first.

### Geometry

- 4 px base scale; common spacing 8, 12, 16, 20, 24, 32 px.
- Panel radius 14 px, inner controls 8 px, chips 6 px or fully rounded only for date segments.
- Card padding 18–20 px desktop, 14–16 px mobile; grid gutter 16 px.
- Buttons and nav items target at least 44 x 44 px on touch layouts. Obvious focus ring: 2 px accent with offset.
- Consistent line icons (Lucide-style, 18–20 px, 1.75–2 px stroke). No emoji in the production interface.

## 3. App shell and responsive hierarchy

Desktop: fixed 72 px left navigation rail; icon plus accessible label/tooltip. A simple original PT monogram, Overview and Workouts at top, and Settings/profile at bottom. Selected item uses a teal-tinted tile, visible focus, and label. Allow expanded navigation only if the existing shell benefits from it (216 px max).

Main content: fluid 12-column CSS grid, max-width 1600 px, 28–32 px desktop padding. Avoid a tall global masthead. The page header is part of the content:
- small contextual label or breadcrumb when useful;
- large headline with a factual period summary (e.g. "12 workouts in the last 28 days");
- date range controls: 7 days, 28 days (default), 90 days, Custom when supported;
- connection freshness and refresh control, without consuming a full card.
For incomplete coverage headline should explicitly say "Training history is still importing" or state observed count plus caveat. Use simple "Training overview" with no count when data is absent. No behavioral advice in headline.

Tablet 768–1199 px: retain narrow rail if space permits, use 6-column grid and two-up cards with larger charts full width. At widths below 768 px: full-width content, 16 px margins, header stacked with controls below title, 4-column layout; top compact metrics two-up only if legible, otherwise single. Bottom navigation (Overview, Workouts, Settings), with safe-area padding; no persistent sidebar. Important date/source labels wrap, never crop. Use list cards instead of horizontally scrolling wide tables. Chart detail accessible on tap, not hover alone.

## 4. MVP: Overview

Desktop example (1440 px, schematic, not pixel-exact):

```text
┌────┬─────────────────────────────────────────────────────────────┐
│ PT │ Training in the last 28 days          [7D][28D][90D][Custom] │
│    │ Hevy · synced 8 min ago                                  ↻ │
│ ◎  ├──────────────────┬──────────────────┬─────────────────────┤
│    │ Workouts         │ Logged sets      │ Exercise count*     │
│ ▤  │ 12               │ 148              │ 18                 │
│    │ vs previous 28d  │ normal/fail/drop │ distinct templates   │
│    ├─────────────────────────────────────┬──────────────────────┤
│    │ Weekly workout frequency           │ Recent workouts      │
│    │   ▂  ▇  ▅  ▇                        │ Upper body    55 min │
│    │   4 weeks, Monday start             │ Lower body    48 min │
│    ├─────────────────────────────────────┤ Pull          62 min │
│    │ Exercise history  [Pull-up ▼]       │ ...                  │
│    │ [Load][Reps][Sets]                 │ View all workouts    │
│    │ ●     ●    ●─●  ●                  │                      │
│ ⚙  │  dated training observations       │                      │
└────┴─────────────────────────────────────┴──────────────────────┘
```
*Exercise count is optional: display only if distinct canonical templates are already available, otherwise use another existing supported summary or omit the third card. All example values are synthetic.*

### Card composition

| Module | Desktop span | Content and behavior |
|---|---:|---|
| Workouts | 4/12 | Large workout count, equal adjacent period comparison only if comparable, compact weekly sparkline optional |
| Logged working sets | 4/12 | Count and classification label (normal/failure/dropset; no inferred effective sets) |
| Optional supporting KPI | 4/12 | Distinct exercise count or other validated metric; if absent use two 6-column cards |
| Weekly frequency | 8/12 | Bar chart, week labels starting Monday in profile timezone, values on hover/focus/tap, label incomplete buckets; click bar to inspect matching history |
| Recent workouts | 4/12 | 4–6 latest matching sessions, title, local date, available duration, optional exercise count; link to /workouts with active date range |
| Exercise history | 8/12 | Exercise template picker; segmented Load/Reps/Sets chart; clear units, individual dated observations, selected set type and exclusion details where relevant |

Allow responsive placement to avoid empty rectangular gaps; when data is sparse, meaningful full-width focus is better than filling grid with decorative cards. Move the exercise detail above recent history on phones if user task warrants it.

Chart design:
- Prefer compact charts with faint horizontal grid lines, no heavy border, readable axes, and a single dominant data series.
- Bar charts use slightly rounded tops with explicit zero/unknown distinction; mark partial coverage in subtitle or tooltip.
- Load/reps trends use dots and thin line only when connection represents comparable observations; no interpolation across unavailable data. Use exercise-specific load semantics. Never treat missing values as zero or infer bodyweight load.
- Tooltips show local date, unit, value and relevant source/coverage. Accessible chart alternative: concise descriptive summary and data table/list.
- Dates and comparisons use the existing local-date and equal-period rules; partial periods show incomplete status, not a directional judgment.
- No ornamental gauges for metrics without a meaningful target or scale.

## 5. MVP: Workout history and detail

Desktop list header includes date controls and searchable exercise filter (search by labels, keep template IDs distinct), then row-based layout; optional compact list/detail split view at 1200 px and up, with selected workout highlighted. Mobile route opens detail full-screen with back navigation preserving filters and scroll. Stable linkable detail uses the existing workout app ID.

List fields: workout name, local date/time, recorded duration if available, number of exercises/sets when defined, source. No unsupported computed effort labels. Newest first; use bounded pagination from existing contract. Keep filter and date in URL or existing router state; show a meaningful no-results state with clear-filter action.

Detail: heading and fact strip (date, duration, source), then exercise sections. Each exercise has title, type/units, optional notes, action to view exercise history, and set table: set index, set type, reps, load, time/distance where applicable. Unknown data displays em dash / "Not recorded"; show warmup and unknown types distinctly. Do not use a colored PR highlight unless comparison logic is explicitly implemented and validated. Long notes wrap as plain text.

No edit/delete workout interaction, no "log workout" CTA.

## 6. MVP: Connections and settings

Use same dark shell; calmer, narrower readable settings column, with separated panels:
- Hevy: source icon/name, actual state, import coverage, time of last successful refresh, last attempt, reconciliation, progress if known, Retry/Refresh/Reconnect as appropriate. Manual refresh acknowledges scheduled work without spinning through the entire import.
- Profile: display name, timezone, units; existing supported settings only.
- Agent access: list labeled Hermes credentials and safe metadata, create/revoke, display secret once in an explicit dialog with copy action and config example; no live secret in analytics or logs.
- Danger zone: disconnect (describes imported data deletion), delete account (explains scope and externally retained copies). Explicit confirmation and truthful cleanup-pending/failed/completed states.

Sign-in screen has a centered narrow panel, simple PT wordmark, short purpose line, existing identity actions, and no fabricated marketing screenshots. Access denied is generic.

## 7. Roadmap: extension patterns, not MVP deliverables

Only add tabs once authorized data and validated definitions are present. Proposed modules:
- Strength: per-exercise historical loads/reps/sets, weekly training volume where compatible, optional muscle group distribution only after taxonomy and attribution rules are agreed. Muscle heatmap (if approved) should be an original front/back silhouette with legend and alternative table, not a copied asset. Show what intensity means (e.g., recorded working sets) and distinguish unmapped data. Never present it as soreness, fatigue or recovery assessment.
- Recovery / Sleep: duration and logged stages if supplied, bedtime/wake time, HRV and resting heart-rate trends, source label, coverage. No universal readiness score or interpretation; device-specific scores retain provider labeling only when validated.
- Activity: daily steps, recorded activities and distances with compatible units; avoid summing duplicated records.
- Year view: a GitHub-style daily activity heatmap using validated retained history; no data differs from confirmed zero, and clicking a day drills to observed records. No plan-versus-completed calendar unless separately approved.
- Source controls: one source per user/metric by default; alternative source selectable when supported. Do not average or double-count overlapping Apple Health/Huawei/Oura records.

Race planning, nutrition/meal targets, workout editing and in-app AI coaching from the reel are intentionally out of scope. Dashboard expansion will follow provider/metric availability, not the original video's tab list.

## 8. Reusable implementation components

Use existing design/UI libraries if suited; avoid parallel component libraries. Keep semantic variables in a single theme and consolidate dashboard building blocks:
- AppShell / NavRail / MobileNav / PageHeader
- PeriodSelector / ExercisePicker / SourceStatus / SyncAction
- Panel / MetricCard / ChartPanel / EmptyPanel / CoverageNotice
- WorkoutList / WorkoutRow / WorkoutDetail / SetTable
- ConnectionCard / CredentialList / ConfirmDialog
- Chart theme adapter (colors, ticks, fonts, tooltips, focus interactions)

Use existing chart library where capable; otherwise choose one lightweight React-compatible library. Reuse shared metrics/contracts rather than recomputing metrics in each card. Keep health/chart data ephemeral in memory per identity as required by app baseline. Icons and static assets may be offline-cached, not health data. Reduced-motion mode disables entrance animations; avoid animated count-ups. Under normal motion, 120–180 ms opacity/border/translate transitions for interaction only. Do not regress real iPhone Safari or installed-PWA usability.

### Shared states

| State | Behavior |
|---|---|
| Loading | Stable panel dimensions and unobtrusive placeholders, not zero values |
| Connected, no data | Explain there are no recorded workouts in complete interval; offer range change |
| Not connected | Explicit Connect Hevy action, no imaginary numbers |
| Importing / partial | Render available information with coverage and unfinished comparison warning |
| Stale | Show last successful sync and status; retained values remain visible with freshness caveat |
| Error / reconnect | Clear safe reason, available retry/reconnect action; don't disclose internals or tokens |
| Offline | App shell only; health data requires a connection |
| Unknown metric | Use "Not available" / dash with reason; no synthetic fallback |

## 9. Agent implementation plan and review gates

1. Inspect existing frontend routes, providers, chart components, fixtures and tests; identify what works and preserve it.
2. Build the visual foundation: theme tokens, responsive shell, typography, base panel and status components. Record proposed screenshots in a fixture mode without production data.
3. Redesign Overview using existing Hevy summary endpoints and chart interactions. Verify empty/partial/stale and fully covered fixtures.
4. Redesign Workouts list/detail and Settings with shared components; retain existing navigation, refresh, credential and failure behavior.
5. Produce screenshot comparisons at 1440 x 900, 1024 x 768, and 390 x 844; review with Daniel before expanding the redesign or implementing roadmap modules. Test at widths down to 320 px as well as landscape; use real iPhone Safari/PWA smoke tests.
6. Run existing checks and add targeted visual/interaction/accessibility regressions, without weakening security or metric test suites.

Acceptance criteria:
- UI looks and feels consistent across screens, with dark graphite, teal accent, clear type hierarchy and meaningful asymmetrical cards; no generic white admin template.
- On desktop, summary and at least one primary visualization are immediately visible at a normal laptop viewport; on mobile, key metrics precede detail, no horizontal page overflow and nav respects safe-area.
- All controls advertised in UI operate; filters, drilldown, date periods, source state and units remain consistent.
- Accessible contrast, keyboard focus, touch targets, chart alternatives and reduced motion are verified.
- No duplicated charts or fake placeholders on live accounts; fixture numbers are explicitly fixture-only.
- Existing isolation, authentication, synchronization, deletion, offline caching and data contract behavior is unchanged.
- No new health datasets or unapproved functionality are implied by UI. New data/metric requirements are raised for approval, not silently implemented.

## Handoff instruction

Implement this as a UI refactor of the existing app, not a rewrite. Treat this document as the presentation-layer specification and the existing implementation spec as authoritative on backend, product scope, permissions, and metric definitions. Where there is a conflict, preserve the existing product behavior and raise the discrepancy. Start with one polished Overview screen using synthetic fixtures, obtain design feedback, and then apply the same system to the other views.
