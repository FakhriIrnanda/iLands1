# Reports Page: Daily Snapshots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the daily report automatically once a day on Vercel, save it as a snapshot, and show it (with previous days and an hourly view per site) on a new "Daily" tab of the Reports page.

**Architecture:** A cron-called endpoint builds the report with the existing `collectDailyReport()` and stores one JSON per snapshot in Vercel Blob (plain files locally). Read-only APIs list and fetch snapshots; the Reports page gets two tabs, Daily (new, default) and Weekly (today's page, unchanged), and the Daily tab reads only stored snapshots. The snapshot id is `YYYY-MM-DDTHH` (Kuala Lumpur date and hour) so more snapshots per day can be added later without changing storage or API shapes.

**Tech Stack:** Next.js 14.2.5 (app router), TypeScript 5.4.5, vitest 3, recharts 2.12.7 (already installed), `@vercel/blob` (new), Vercel Cron.

**Spec:** `docs/superpowers/specs/2026-12-18-reports-page-design.md`. This plan builds on work already on branch `feat/selangor-sites-daily-report` (`lib/dailyReport.ts`, `lib/dailyReportText.ts`, `lib/dailyReportServer.ts`, `lib/dailyReportRun.ts`, `app/api/daily-report/*`). Frontend root is `frontend/`; paths are relative to it unless they start with `docs/`.

## Global Constraints

- **No commit steps, by the user's instruction** ("don't commit unless asked"). Never run `git add` or `git commit`.
- Timezone Asia/Kuala_Lumpur (UTC+8). Cron `0 23 * * *` (UTC) = 07:00 MYT.
- Unknown is `unavailable`, never 0 or LOW; GNSS is shown separately from the weather level; a site with no GNSS reading says "Awaiting live GNSS data"; the page shows when the snapshot was built ("Built HH:mm MYT") and never shows another day's data under a different date.
- No AI summary in the daily report. No new Open-Meteo calls beyond one forecast call per site (the report reuses the existing collector).
- One secret for cron and any external scheduler: `CRON_SECRET`, fail closed when unset (replaces `REPORT_API_KEY`). Vercel cron sends `GET` with `Authorization: Bearer $CRON_SECRET`.
- Storage: Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set; files in `reports/daily` only when not on Vercel; on Vercel without the token, fail loudly (never pretend to save).
- Snapshots written before Task 1 have no `hourly`; they must still load and display.
- Follow the existing page look (`components/WeeklyReport.module.css`, `components/RiskShape.tsx`: shape plus colour for levels).

## Review Focus

1. A day with no snapshot, or today's snapshot not built yet (before ~07:00): the page says so and shows the newest available day with a notice, never an empty "all clear" or a mislabeled day (Task 6).
2. An old snapshot without `hourly`: the table still renders and the hourly view says "Hourly data not stored for this report" (Tasks 6, 8).
3. Storage failure during the cron run, or no Blob token on Vercel: the run answers 500 with a clear message, not `ok: true` (Tasks 3, 4).
4. Cron endpoint hit by anyone (crawler, prefetch, wrong or missing secret), and a snapshot id like `../secret` in the read API: 401 / 400, nothing built, nothing read (Tasks 2, 4, 5).
5. Boundary times: a run at 23:05 UTC is the next Malaysian day (`07`), two runs in the same hour overwrite one snapshot, and listings ignore unrelated files and survive more than one page of Blob results (Tasks 2, 3).

---

### Task 1: Hourly series in the report

**Files:**
- Modify: `lib/dailyReport.ts`
- Test: `lib/dailyReport.test.ts`

**Interfaces:**
- Consumes: `WeatherPayload` (`past: WxHour[]`, `forecast: WxHour[]`) from `lib/weatherTypes.ts`.
- Produces: `export interface HourlyPoint { t: string; rain: number | null; temp: number | null; forecast: boolean }` and `SiteReport.hourly?: HourlyPoint[]` (optional so old snapshots type-check). `t` is `WxHour.t` (local `YYYY-MM-DDTHH:00`).

- [ ] **Step 1: Write the failing tests** in `lib/dailyReport.test.ts`: with weather (24 past, 144 forecast hours) `sites[0].hourly` has 96 points, the first 24 have `forecast: false` and the rest `true`, and `rain`/`temp`/`t` equal the source hours; with only 10 past hours the length is 82 (no padding); `weather: null` gives `[]`; a null rain hour stays `null` (not 0).
- [ ] **Step 2: Run** `npx vitest run lib/dailyReport.test.ts`. Expected: the new tests FAIL (`hourly` undefined).
- [ ] **Step 3: Implement** in `buildSite`: `hourly` = `w.past` then `w.forecast.slice(0, 72)` mapped to `HourlyPoint`; `[]` when `w` is null.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: all pass, no type errors.

---

### Task 2: Snapshot ids and the file store

**Files:**
- Create: `lib/reportStore.ts`
- Test: `lib/reportStore.test.ts`
- Delete: `lib/dailyReportSave.ts`, `lib/dailyReportSave.test.ts` (replaced by the store). If the environment refuses the deletion, leave them unused and tell the user.

**Interfaces:**
- Consumes: `DailyReport` from `lib/dailyReport.ts`.
- Produces (all in `lib/reportStore.ts`):
```ts
export interface SnapshotMeta { id: string; date: string; hour: string }   // id = `${date}T${hour}`, e.g. '2026-12-18T07'
export interface ReportStore {
  put(report: DailyReport): Promise<SnapshotMeta>            // overwrites the same id
  list(): Promise<SnapshotMeta[]>                            // newest first
  get(id: string): Promise<DailyReport | null>               // null for unknown, invalid or unreadable
}
export const SNAPSHOT_ID: RegExp                             // /^\d{4}-\d{2}-\d{2}T\d{2}$/
export function isSnapshotId(s: string): boolean
export function snapshotId(generatedAt: string | Date): string   // Kuala Lumpur date + 'T' + 2-digit KL hour
export function metaOf(id: string): SnapshotMeta
export function fileStore(dir: string): ReportStore         // <dir>/<id>.json
```

- [ ] **Step 1: Write the failing tests** (temp dir via `fs.mkdtempSync`): `snapshotId('2026-12-17T23:05:00Z') === '2026-12-18T07'`, `'2026-12-18T00:05:00Z' → '2026-12-18T08'`, `'2026-12-17T15:59:00Z' → '2026-12-17T23'`; `isSnapshotId` accepts `2026-12-18T07` and rejects `2026-12-18`, `../x`, `2026-12-18T7`; `put` returns `{ id: '2026-12-18T07', date: '2026-12-18', hour: '07' }` and writes `<dir>/2026-12-18T07.json`; `put` twice in the same hour leaves one file with the second content; `list` is newest first (`2026-12-19T07`, `2026-12-18T13`, `2026-12-18T07`) and ignores `notes.txt`, `2026-12-18.md` and `.DS_Store`; `get` round-trips an equal report, returns `null` for an unknown valid id, for `'../secret'` (even if such a file exists beside the dir), and for a file containing invalid JSON.
- [ ] **Step 2: Run** `npx vitest run lib/reportStore.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `lib/reportStore.ts` (Node `fs` and `path` only). `get` validates the id with `isSnapshotId` before any path is built.
- [ ] **Step 4: Remove the old save module** (Files above) and fix its importers: `lib/dailyReportRun.ts` is rewritten in Task 4, so until then run only `npx vitest run lib/reportStore.test.ts lib/dailyReport.test.ts lib/dailyReportText.test.ts`. Expected: PASS.

---

### Task 3: Vercel Blob store and store selection

**Files:**
- Modify: `package.json` (dependency `@vercel/blob`, via `npm i @vercel/blob`)
- Create: `lib/reportStoreBlob.ts`, `lib/reportStoreDefault.ts`
- Test: `lib/reportStoreBlob.test.ts`, `lib/reportStoreDefault.test.ts`

**Interfaces:**
- Consumes: `ReportStore`, `SnapshotMeta`, `isSnapshotId`, `snapshotId`, `metaOf`, `fileStore` (Task 2).
- Produces:
```ts
// lib/reportStoreBlob.ts
export interface BlobClient {
  put(pathname: string, body: string): Promise<void>                     // overwrites, JSON content type
  list(prefix: string): Promise<{ pathname: string; url: string }[]>     // ALL pages, not just the first
  readText(url: string): Promise<string | null>                          // null when it cannot be read
}
export function blobStore(client: BlobClient): ReportStore               // pathname 'daily-reports/<id>.json'
export function realBlobClient(token: string): BlobClient                // built on @vercel/blob put/list(cursor loop)
// lib/reportStoreDefault.ts
export class StorageNotConfiguredError extends Error {}
export function defaultStore(env?: NodeJS.ProcessEnv): ReportStore
```
`defaultStore`: `BLOB_READ_WRITE_TOKEN` set → `blobStore(realBlobClient(token))`; else `VERCEL` set → throw `StorageNotConfiguredError('No storage configured: set BLOB_READ_WRITE_TOKEN (create a Blob store in the Vercel project)')`; else `fileStore(path.join(process.cwd(), 'reports', 'daily'))`.

- [ ] **Step 1: Write the failing tests** with a fake `BlobClient` (in-memory map, `list` returns results in two pages joined by the client contract): `put` writes `daily-reports/2026-12-18T07.json` and `get` reads it back equal; two puts to the same id keep one object; `list` returns newest first, ignores pathnames that are not `daily-reports/<snapshot id>.json`, and includes entries from both pages; `get` of an unknown or invalid id returns `null` without calling the client for an invalid one; `readText` returning `null` or invalid JSON gives `null`. For `defaultStore` (pass a plain env object, no network): `{ VERCEL: '1' }` without a token throws `StorageNotConfiguredError` whose message contains `BLOB_READ_WRITE_TOKEN`; `{}` returns a file store (its `list()` resolves `[]` when run with `process.cwd()` pointed at an empty temp dir); `{ BLOB_READ_WRITE_TOKEN: 'x' }` returns a store without throwing (do not call it).
- [ ] **Step 2: Run** `npx vitest run lib/reportStoreBlob.test.ts lib/reportStoreDefault.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** both files. `realBlobClient` uses `put(pathname, body, { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', token })` and loops `list({ prefix, cursor, token })` until no cursor. The real client cannot be tested without a token; it is verified after deploy (Task 4 checklist).
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: all pass (apart from Task 4's pending `dailyReportRun` edits, see its note).

---

### Task 4: Authenticated cron run

**Files:**
- Modify: `lib/dailyReportRun.ts`, `lib/dailyReportRun.test.ts`, `app/api/daily-report/run/route.ts`, `scripts/daily-report.sh`, `DOCUMENTATION.md` (section "Daily Report": storage, `CRON_SECRET`, `BLOB_READ_WRITE_TOKEN`, cron time, the deploy checklist below, replace every `REPORT_API_KEY`)
- Create: `vercel.json` (in `frontend/`)

**Interfaces:**
- Consumes: `collectDailyReport()` (`lib/dailyReportServer.ts`), `ReportStore`, `defaultStore`, `StorageNotConfiguredError` (Tasks 2, 3).
- Produces: `RunDeps { secret: string | undefined; collect: () => Promise<DailyReport>; store: () => ReportStore }`; `handleRun(req: Request, deps?: RunDeps): Promise<Response>` answering `200 { ok: true, id, date }`, `401 { ok: false, error: 'Unauthorised' }`, `500 { ok: false, error }`; `isAuthorised(header, secret)` unchanged. Defaults: `secret = process.env.CRON_SECRET`, `store = defaultStore`. The route exports `GET` and `POST` (both `handleRun`), `dynamic = 'force-dynamic'`, `maxDuration = 60`. `vercel.json`: `{ "crons": [{ "path": "/api/daily-report/run", "schedule": "0 23 * * *" }] }`.

- [ ] **Step 1: Update the tests** in `lib/dailyReportRun.test.ts` (fake store in memory): no secret configured → 401 even with `Bearer undefined`, and `collect` is never called; missing or wrong header → 401, `collect` not called, nothing stored; correct secret on a `GET` request → 200 with `{ ok: true, id: '2026-12-18T07', date: '2026-12-18' }` for a report generated `2026-12-17T23:05:00Z`, and the store then lists that id; the same on `POST`; `store().put` rejecting → 500 with `ok: false`; `store` factory throwing `StorageNotConfiguredError` → 500 with a message containing `BLOB_READ_WRITE_TOKEN`; `collect` rejecting → 500.
- [ ] **Step 2: Run** `npx vitest run lib/dailyReportRun.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `handleRun`, the route and `vercel.json`; update `scripts/daily-report.sh` to read `CRON_SECRET` (message and header) and keep working against `APP_URL`.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: all pass. With the dev server running and no `CRON_SECRET` in its environment: `curl -s -w ' [%{http_code}]\n' localhost:3000/api/daily-report/run` prints `[401]`.
- [ ] **Step 5: Deploy checklist (the user does this in Vercel; write it into `DOCUMENTATION.md`):** create a Blob store in the project (Storage tab) so `BLOB_READ_WRITE_TOKEN` is set; add `CRON_SECRET` (a long random string) in Environment Variables; confirm the project's Root Directory is `frontend` (so `vercel.json` is picked up) and that the Hobby plan still allows one daily cron and a 60 s function; redeploy; then trigger once by hand: `curl -H "Authorization: Bearer <CRON_SECRET>" https://<site>/api/daily-report/run` and expect `{"ok":true,...}`; check the Vercel Cron Jobs page after the first night.

---

### Task 5: Read APIs

**Files:**
- Create: `lib/dailyReportApi.ts`, `app/api/daily-report/snapshots/route.ts`, `app/api/daily-report/snapshots/[id]/route.ts`
- Test: `lib/dailyReportApi.test.ts`

**Interfaces:**
- Consumes: `ReportStore`, `isSnapshotId`, `SnapshotMeta` (Task 2), `defaultStore` (Task 3), `renderDailyReportMarkdown` (`lib/dailyReportText.ts`).
- Produces: `listSnapshots(store: () => ReportStore): Promise<Response>` → `200 { snapshots: SnapshotMeta[] }` newest first; `getSnapshot(store: () => ReportStore, id: string, format: string | null): Promise<Response>` → `200` JSON report, or `200 text/markdown; charset=utf-8` when `format === 'md'`, `400 { error: 'Invalid snapshot id' }` for an id that fails `isSnapshotId` (storage untouched), `404 { error: 'No report for this snapshot' }` for an unknown id, `500 { error }` when storage fails. Routes: `GET /api/daily-report/snapshots` and `GET /api/daily-report/snapshots/[id]` (`?format=md`), `dynamic = 'force-dynamic'`, both with `export const GET`.

- [ ] **Step 1: Write the failing tests** (fake store): list returns the stored ids newest first; empty store returns `{ snapshots: [] }` with 200; `getSnapshot` for `'../secret'`, `'2026-12-18'` and `''` returns 400 and the fake store's `get` is never called; unknown valid id returns 404; known id returns the report JSON; `format 'md'` returns text starting with `# MyLandslide daily report - 2026-12-18` and the markdown content type; a store whose `get`/`list` throws returns 500 with `error` (no stack trace in the body).
- [ ] **Step 2: Run** `npx vitest run lib/dailyReportApi.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the handlers and the two route files (the `[id]` route reads `params.id` and `?format`).
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: pass. With the dev server: `curl -s localhost:3000/api/daily-report/snapshots` prints `{"snapshots":[...]}`; `curl -s -w ' [%{http_code}]\n' localhost:3000/api/daily-report/snapshots/..%2Fx` prints `[400]`.

---

### Task 6: Daily tab shell: tabs, day picker, summary, alerts

**Files:**
- Create: `lib/dailyReportView.ts`, `components/DailyReportView.tsx`, `components/DailyReportView.module.css`, `components/ReportsTabs.tsx`
- Modify: `app/report/page.tsx` (render `ReportsTabs`, client-only via `dynamic(..., { ssr: false })` like today)
- Test: `lib/dailyReportView.test.ts`

**Interfaces:**
- Consumes: `SnapshotMeta` (type only), `DailyReport`/`SiteReport`/`HourlyPoint` (types only), `klDate` from `lib/dailyReport.ts`; APIs from Task 5.
- Produces (`lib/dailyReportView.ts`, pure, no Node imports):
```ts
export function groupByDate(snaps: SnapshotMeta[]): { date: string; snapshots: SnapshotMeta[] }[]   // newest date first, newest hour first
export function pickDefault(snaps: SnapshotMeta[]): SnapshotMeta | null                              // the newest
export function selectionNotice(selected: SnapshotMeta | null, todayKl: string): string | null
export function mytTime(iso: string | null): string                                                  // 'HH:mm' in MYT, 'unavailable' when null/invalid
export function hourlySeries(site: SiteReport): HourlyPoint[]                                        // [] when absent
```
`selectionNotice`: `null` snapshot → `'No reports yet. The first one is built by the daily job (about 07:00 Malaysia time).'`; selected date equals `todayKl` → `null`; selected date earlier → `'No report has been built yet today. Showing the latest, from <D Mon YYYY>.'`; selected date later than today → `null` (clock skew; do not warn).
`ReportsTabs`: tab strip `Daily | Weekly`, state kept in the URL (`?tab=weekly`), default Daily; Weekly renders the existing `WeeklyReport` unchanged.
`DailyReportView`: header (title "REPORTS", back to map, theme toggle, Print / Save PDF, Download Markdown link `/api/daily-report/snapshots/<id>?format=md`); day picker (previous / next day buttons, list of dates, and an hour chooser only when the chosen date has more than one snapshot); the notice from `selectionNotice`; summary strip (sites and region split, weather feeds OK / stale / offline, the report's `gnssFeedNote`, alert count, total gap hours, "Built HH:mm MYT"); an Alerts section above everything else, grouped by site name, or "No alerts." States: loading, error with a Refresh button, and the empty message. The sites table arrives in Task 7.

- [ ] **Step 1: Write the failing tests** for the pure helpers: `groupByDate` on `['2026-12-18T13','2026-12-18T07','2026-12-17T07']` gives two groups, newest first, `07`/`13` ordered newest first inside; `pickDefault` of the same list is `2026-12-18T13`, of `[]` is `null`; `selectionNotice` for the three cases above (exact strings); `mytTime('2026-12-18T02:30:00.000Z') === '10:30'`, `mytTime(null) === 'unavailable'`; `hourlySeries` returns `[]` for a site object with no `hourly` and the array otherwise.
- [ ] **Step 2: Run** `npx vitest run lib/dailyReportView.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the helpers, then the three components and the page change. Fetch `/api/daily-report/snapshots` once, then `/api/daily-report/snapshots/<id>` for the selected snapshot; a failed snapshot fetch shows the error state, never the previous day's data under the new date.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: pass. With the dev server: `/report` and `/report?tab=weekly` return 200. Without any stored snapshot the Daily tab shows the "No reports yet" message (verify by loading it; no browser tool is available, so ask the user to look at it).

---

### Task 7: Sites table

**Files:**
- Modify: `components/DailyReportView.tsx`, `components/DailyReportView.module.css`, `lib/dailyReportView.ts`
- Test: `lib/dailyReportView.test.ts`

**Interfaces:**
- Consumes: `SiteReport` (Task 1 shape), `Region` from `lib/stations.ts`, helpers from Task 6, `RiskShape`.
- Produces: `filterSites(sites: SiteReport[], region: 'All' | Region): SiteReport[]`; the table in `DailyReportView`.

Table columns, one row per site: Site (link to `/station/<id>`, with " (approx. location)" when `approxCoords`); Weather feed (`OK`/`STALE`/`OFFLINE` plus `mytTime(latestAt)`); GNSS feed (`OK`/`STALE`/`OFFLINE` with the last record date, or "Awaiting live GNSS data"); Level now (shape + word, or "unavailable", and "(rain rule)" when `basis` is `rain rule`); Temp °C; RH %; Wind m/s; Rain last 24 h mm; +24 h, +48 h, +72 h (`<mm> mm` plus level shape, or `unavailable`); Gap hours (`unavailable` when the weather feed is `OFFLINE`). Region filter buttons: All, Cameron Highlands, Selangor (with counts). Every missing value prints `unavailable`.

- [ ] **Step 1: Write the failing tests** for `filterSites`: `'All'` returns every site in order; `'Selangor'` returns only Selangor sites; an unknown region value yields `[]`; the input array is not mutated.
- [ ] **Step 2: Run** `npx vitest run lib/dailyReportView.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** `filterSites` and the table with the region filter.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: pass. To see real data locally, the user's dev server needs `CRON_SECRET` in `.env.local` (the executor must not edit that file; ask the user to add it and restart). Then `curl -H "Authorization: Bearer <secret>" localhost:3000/api/daily-report/run` stores a snapshot under `reports/daily/`, and `/report` should show 11 rows, the region filter and the feed times. Ask the user to look at it (no browser tool is available), and say so in the final message if it could not be viewed.

---

### Task 8: Hourly view per site and page docs

**Files:**
- Create: `components/HourlyChart.tsx`
- Modify: `components/DailyReportView.tsx`, `components/DailyReportView.module.css`, `DOCUMENTATION.md` (Reports page: Daily and Weekly tabs, snapshots, history, hourly view)

**Interfaces:**
- Consumes: `hourlySeries(site)` and `mytTime` (Task 6), recharts (`ComposedChart`, `Bar`, `Line`, `XAxis`, `YAxis`, `Tooltip`, `ReferenceLine`).
- Produces: `HourlyChart({ points }: { points: HourlyPoint[] })` — rain as bars and temperature as a line over the past 24 h and next 72 h, with a vertical marker where the forecast starts (the first point with `forecast: true`), gaps (null values) left as gaps, not drawn as 0. Each table row expands to show its chart; for a site whose `hourlySeries` is empty the expansion says "Hourly data not stored for this report" (old snapshots) or "No weather data for this site" when its weather feed is `OFFLINE`.

- [ ] **Step 1: Write the failing test** in `lib/dailyReportView.test.ts` for one more pure helper exported from `lib/dailyReportView.ts`: `chartRows(points: HourlyPoint[]): { label: string; rain: number | null; temp: number | null; forecast: boolean }[]` where `label` is `'HH:00'` from `t`, null values stay `null` (assert `rain === null`, not 0), and an empty input gives `[]`.
- [ ] **Step 2: Run** `npx vitest run lib/dailyReportView.test.ts`. Expected: the new test FAILS.
- [ ] **Step 3: Implement** `chartRows`, `HourlyChart` and the row expansion; update `DOCUMENTATION.md` for the Reports page.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: pass. Open a stored snapshot's row and confirm the chart shows 96 hours with the forecast marker (ask the user to look; no browser tool is available).

---

## Self-review

- **Spec coverage:** automatic daily build and save (Tasks 3, 4); page shows the saved report, newest by default (Tasks 5, 6); previous days (Tasks 5, 6); hourly past 24 h / next 72 h per site (Tasks 1, 8); "Built HH:mm MYT" (Task 6); layout: summary strip, alerts first, sites table with feed times, readings, 24/48/72 h, gaps, region filter, station links, day picker, downloads (Tasks 6, 7); Weekly tab unchanged (Task 6); AI summary omitted; secret and fail-closed behaviour (Task 4); loud failure without storage on Vercel (Tasks 3, 4); no commits (Global Constraints).
- **Deliberately not covered:** several snapshots per day (ids and the hour chooser allow it; a free external scheduler can call the same endpoint); search and trends across days; email delivery; a database.
- **User-side steps:** the Vercel Blob store, `CRON_SECRET`, Root Directory check, plan-limit check and the first manual trigger (Task 4 step 5) cannot be done from the code.
- **Type consistency:** `SnapshotMeta`/`ReportStore`/`snapshotId`/`isSnapshotId` (Task 2) are used unchanged in Tasks 3–6; `HourlyPoint`/`SiteReport.hourly?` (Task 1) feed `hourlySeries` (Task 6) and `chartRows` (Task 8); `handleRun`'s `store` is a factory so a missing-token error is caught inside the handler.
