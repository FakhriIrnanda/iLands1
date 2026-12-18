# Selangor Sites (same as Cameron) + Daily Site Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the 6 planned Selangor sites work exactly like the Cameron Highlands sites (map, station page, AI analysis, alerts, simulation, compare, ingest), with live weather now and GNSS "awaiting live data" until it arrives; then produce an automatic daily report for all 11 sites.

**Architecture:** `lib/stations.ts` stays the single station list and gains `region`. No `gnss` flag: whether a site has GNSS data is decided by the data itself (`getLatestReading(id)` returns `null` = awaiting), so a site flips to normal the moment its first reading arrives through `/api/ingest`. APIs return an explicit `awaitingGnss` payload instead of 404/503/`'Low'`, and the UI shows the weather level instead of inventing a GNSS one. The daily report is a pure builder fed by a server collector that reuses the existing weather and risk helpers, rendered to Markdown, served at `/api/daily-report`, and saved once a day by a cron-run script.

**Tech Stack:** Next.js 14.2.5 (app router), TypeScript 5.4.5, Open-Meteo via `lib/openMeteo.ts`, FastAPI risk model (`WEATHER_RF_URL`), vitest (new, dev-only).

**Spec:** none written. Requirements are the user's messages of 2026-12-18, summarised below. Frontend root is `frontend/`; paths are relative to it unless they start with `docs/`.

## Requirements (from the user)

- 11 sites on the dashboard: 5 Cameron Highlands (`BAKO CUSV MYVA SAMP RTTR`; Kuala Terla / NTUS was removed on 2026-12-18) and 6 Selangor.
- The Selangor sites must be built "exactly like" Cameron: everything a Cameron site has, a Selangor site has. Live GNSS data will come later; for now only live weather is real.
- The 6 Selangor sites, names exactly as the user's folder list gives them:

| ID (assumed) | Name | lat | lon |
|---|---|---|---|
| FT01 | FT 1 Jalan Templer - Rawang | 3.3188176 | 101.5980723 |
| FT29 | FT 29 Jalan Cyber Jaya - Putrajaya | 2.95012879113161 | 101.658810986682 |
| FT31 | FT 31 Bangi Avenue | 2.8989036 | 101.7953715 |
| FT55A | FT 55 Batang Kali - Jalan Kuala Kubu | 3.4333 (approximate, none given) | 101.6333 (approximate) |
| FT55B | FT 55 Jalan Kuala Kubu - Gap | 3.5685383 | 101.6969066 |
| FT68 | FT 68 Jalan Gombak - Bentong | 3.3388821 | 101.7728524 |

- Weather risk is the primary verdict; GNSS deformation is shown separately and no combining rule is invented (project decision, 2026-11-26).
- Daily report: confirm which sites report, site list, latest data timestamp per site, stale/offline flags; per site status, latest readings, available 24 / 48 / 72 h forecasts, alerts, data gaps.

## Global Constraints

- Timezone is Asia/Kuala_Lumpur (UTC+8). "Today" in the report is the Kuala Lumpur date whatever the server timezone is.
- Station id, name, coordinates, elevation are written only in `lib/stations.ts`. Keep each entry in the existing shape (`id: '...'` … `lat: …, lon: …`): `scripts/fetch_terrain.py` reads the file with a regex and aborts if it cannot read every station.
- No new runtime dependencies. `vitest` is a devDependency only.
- No new Open-Meteo calls per site in the report: use `fetchStationWeather(id, lat, lon)` (`lib/weather.ts`) and `getStationRisk(def)` (`lib/stationRiskServer.ts`).
- **Missing data is never a level or a number.** A site with no GNSS reading is `awaiting`, shown as "Awaiting live GNSS data". No `LOW`, `Low`, `0`, `stable` or `—`-as-zero may come from missing GNSS or missing forecast data.
- Assumed thresholds (the user gave none), as named constants in `lib/dailyReport.ts`: `WEATHER_STALE_AFTER_MIN = 120`, `GNSS_STALE_AFTER_DAYS = 7` (= `MOVEMENT_MAX_AGE_DAYS`), `GNSS_OFFLINE_AFTER_DAYS = 30`. Report time 07:00 MYT.

## Open decisions (defaults used)

1. **Delivery channel (Task 8).** Default: save `.md` + `.json` files on the app host. Gmail is not authorised, so no email. On Vercel the filesystem is read-only; this default would not work there.
2. **Batang Kali coordinates.** Placeholder until the user sends real ones; shown as "(approx. location)".
3. **Selangor site details nobody has given.** Slope, geology, river, road: not surveyed (shown "Not surveyed", never defaulted). Sensors: GNSS only. Thresholds: the RTTR defaults (`2 / 5 mm/day`, `10 / 25 mm`, z `2.5`). Commissioning date: unknown (`established: null`).
4. **Site IDs** `FT01 FT29 FT31 FT55A FT55B FT68` are assumed.
5. **Map weather overlay near Selangor.** The fine weather grid covers 3.6–5.4 °N; Selangor sites (2.9–3.57 °N) sit on the coarse 2° grid, so the rain/wind layer is coarse there. Per-site weather numbers are exact (per-point calls). Extending the fine grid south would add about 46 % to the hourly Open-Meteo load, so it is not in this plan.
6. **Going live.** Real GNSS arrives when `DATA_SOURCE` in `lib/dataAdapter.ts` is switched from `'csv'` to `'live'` and sensors POST to `/api/ingest`. That switch is out of scope; this plan only makes Selangor ready for it.
7. **Risk model.** Trained on Cameron Highlands; reports show `basis` (`risk model` / `rain rule`) and do not claim validation for Selangor.

## Review Focus

Failure modes the requirements imply but a happy path would miss, most likely first; each has a test in the task named.

1. A Selangor site shows `LOW` / `Low` / score `0` just because GNSS is missing (AI analysis, simulation panel, `/api/multisource`, station page) (Tasks 3, 4).
2. The 5-second live poll treats an awaiting site as a failed station and shows the failure banner (Tasks 3, 4).
3. One site's weather fetch fails or times out: that site is `OFFLINE`, the other ten still appear (Task 7).
4. A forecast window with too few hours prints `unavailable`, never `0 mm` / `LOW` (Task 5).
5. Five stale GNSS feeds become five daily alerts (should be one feed-status line); report near midnight uses the server's date instead of Kuala Lumpur's; saving twice on one day duplicates files (Tasks 5, 8).

---

### Task 1: Test runner and the 11 stations

**Files:**
- Modify: `package.json` (devDependency `vitest`, script `"test": "vitest run"`)
- Create: `vitest.config.ts` (node environment, alias `@` → frontend root)
- Modify: `lib/stations.ts`
- Test: `lib/stations.test.ts`

**Interfaces:**
- Produces from `lib/stations.ts`: `StationDef` gains `region: 'Cameron Highlands' | 'Selangor'` and `approxCoords?: true`; `hazard` becomes optional (`hazard?: SlopeHazard`). `STATION_LIST` / `STATION_IDS` now hold 11 entries.

- [ ] **Step 1: Write the failing test** `lib/stations.test.ts`: 11 stations, unique ids; 5 with region `Cameron Highlands` (`BAKO CUSV MYVA SAMP RTTR`, each with a `hazard`), 6 with `Selangor` (`FT01 FT29 FT31 FT55A FT55B FT68`, no `hazard`); coordinates of `FT01 FT29 FT31 FT55B FT68` equal the table exactly; `FT55A.approxCoords === true` and no other station has it; `stationDef('FT68')?.name === 'FT 68 Jalan Gombak - Bentong'`.
- [ ] **Step 2: Install and run, expect FAIL.** `npm i -D vitest && npx vitest run lib/stations.test.ts` (FT01 missing).
- [ ] **Step 3: Implement.** Add the fields and the 6 entries. `name` = table name; `place` = last segment (`Rawang`, `Putrajaya`, `Bangi Avenue`, `Batang Kali`, `Kuala Kubu Gap`, `Bentong`); `location` = `"<place>, Selangor"`. Elevation from the Open-Meteo 90 m DEM: FT01 188, FT29 45, FT31 52, FT55B 148, FT68 521; FT55A 70 (placeholder). Existing 5 get `region: 'Cameron Highlands'`. Update the header comment.
- [ ] **Step 4: Run, expect PASS.** `npx vitest run lib/stations.test.ts` and `npx tsc --noEmit` (fix the places that read `station.hazard` / `SLOPE_HAZARD` so they compile; Task 4 owns their wording).
- [ ] **Step 5: Commit.** `git add -A package.json package-lock.json vitest.config.ts lib && git commit -m "feat: add six Selangor stations and region field"`

---

### Task 2: Sensor config and terrain for the Selangor sites

**Files:**
- Modify: `lib/sensorConfig.ts` (`StationConfig.established` becomes `string | null`; 6 new entries; header comment "5 + 6 stations")
- Create: `public/terrain/FT01.json FT29.json FT31.json FT55A.json FT55B.json FT68.json` (generated)
- Test: `lib/sensorConfig.test.ts`

**Interfaces:**
- Consumes: `STATION_LIST` (Task 1).
- Produces: `STATION_IDS` / `STATION_MAP` from `lib/sensorConfig.ts` cover all 11 stations, so `/api/ingest` and `/api/live/[id]` accept them.

- [ ] **Step 1: Write the failing test:** every `STATION_LIST` id is in `STATION_MAP`; `STATION_MAP.FT01` has `sensors.gnss === true`, other sensors `false`, `established === null`, thresholds `{ medium: 2, high: 5, vertMedium: 10, vertHigh: 25, zScore: 2.5 }`, `connection.protocol === 'http'`, `pollInterval === 300`; `STATION_IDS.length === 11`.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run lib/sensorConfig.test.ts`
- [ ] **Step 3: Implement** the 6 entries with `...stationBase(id)` like the existing ones (hardware `'TBD'`).
- [ ] **Step 4: Generate terrain.** From `frontend/`: `python3 scripts/fetch_terrain.py` (needs network; skips existing files). Expected: 6 new files in `public/terrain/`, no "Could not read every station" error. Re-run the vitest file, expect PASS.
- [ ] **Step 5: Commit.** `git add lib public/terrain && git commit -m "feat: sensor config and terrain for Selangor sites"`

---

### Task 3: "Awaiting GNSS" state in the APIs

**Files:**
- Create: `lib/awaitingGnss.ts`
- Modify: `app/api/live/[id]/route.ts`, `app/api/station/[id]/route.ts`, `app/api/multisource/route.ts`, `app/api/predict/route.ts`, `app/api/stations/route.ts`
- Test: `lib/awaitingGnss.test.ts`

**Interfaces:**
- Consumes: `StationDef` (Task 1).
- Produces (`lib/awaitingGnss.ts`):
```ts
export function awaitingLivePayload(def: StationDef, dataSource: 'csv' | 'live'): {
  station: string; name: string; location: string; online: false; awaitingGnss: true
  dataSource: 'csv' | 'live'; staleness: null; current: null; engineering: {}; timestamp: null; phase: null }
export function awaitingStationMeta(def: StationDef): { id: string; name: string; location: string; lat: number; lon: number
  riskLevel: null; riskScore: null; latestDate: null; totalRecords: 0; latestE: null; latestN: null; latestU: null
  latestHVel: null; anomalyToday: false }
```
Route behaviour (a station is *known* when `stationDef(id)` exists; *awaiting* when it has no reading/rows):
- `GET /api/live/[id]`: unknown id → 404 (unchanged); known + no reading → `200 awaitingLivePayload` (replaces the 503); known + reading → unchanged.
- `GET /api/station/[id]`: known + no rows → `200` with `awaitingGnss: true`, `meta: awaitingStationMeta`, `timeseries: []`, `last30: []`, `alerts: []`, `riskDistribution: null`, `movementIsRecent: false`, `anomalyCount: 0`, `totalDays: 0`, `summary: null`, and the real `liveRain` (weather stays live). Unknown id → 404.
- `GET /api/multisource`: a known station with no rows returns `{ id, meta: awaitingStationMeta, awaitingGnss: true, weatherData: { rain24, rain7d, source }, weatherLevel }` (real rain and model level, as the existing code already fetches) instead of `latest: { risk: 'Low', score: 0 }`; such entries are left out of the velocity-based aggregates (`increasingSites`, network status, "N GNSS monitoring stations" counts).
- `GET /api/predict?id=`: known + no rows → `200 { awaitingGnss: true }` (replaces 404).
- `GET /api/stations`: lists all 11; awaiting ones use `awaitingStationMeta`.

- [ ] **Step 1: Write the failing test:** `awaitingLivePayload(def, 'csv')` has `current === null`, `online === false`, `awaitingGnss === true`, no `risk` / `score` keys anywhere (`JSON.stringify` contains neither `"LOW"` nor `"score"`); `awaitingStationMeta` has `riskLevel === null` and `totalRecords === 0`.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run lib/awaitingGnss.test.ts`
- [ ] **Step 3: Implement** `lib/awaitingGnss.ts` and the route changes above. Awaiting is decided only by the absence of data (`getLatestReading(id) === null` / `parseStationCSV(id).length === 0`), never by a station list, so the first ingested reading flips the site to normal.
- [ ] **Step 4: Verify.** `npx vitest run`, `npx tsc --noEmit` clean. With `npm run dev`: `curl -s localhost:3000/api/live/FT01` shows `"awaitingGnss":true,"current":null`; `curl -s localhost:3000/api/live/BAKO` is unchanged; `curl -s localhost:3000/api/station/FT01` has `awaitingGnss` and a real `liveRain`; `curl -s localhost:3000/api/multisource` has an `FT01` entry with `weatherLevel` and no `latest`; `curl -s localhost:3000/api/stations` has 11 ids; `curl -s -o /dev/null -w '%{http_code}' localhost:3000/api/live/NOPE` prints `404`.
- [ ] **Step 5: Commit.** `git add lib app && git commit -m "feat: explicit awaiting-GNSS state in live, station, multisource and predict APIs"`

---

### Task 4: Screens show "awaiting" and the weather level, never a made-up GNSS level

**Files:**
- Create: `lib/displayRisk.ts`
- Modify: `lib/LiveDataContext.tsx`, `components/AIAnalysis.tsx`, `components/SimPanel.tsx`, `components/StationDetail.tsx`, `components/AlertsLogs.tsx`, `components/MapDashboard.tsx` (only if it reads live GNSS fields), `lib/wxField.ts` (comment: Selangor sites fall on the coarse grid)
- Test: `lib/displayRisk.test.ts`

**Interfaces:**
- Consumes: `StationRiskLevel` (`lib/stationRisk.ts`); live payload from Task 3 (`current: null` when awaiting).
- Produces: `displayRisk(live: { current: { risk: string } | null } | undefined, weather: StationRiskLevel | null): { level: StationRiskLevel | null; source: 'gnss' | 'weather' | null }` — GNSS level when a live reading exists (current behaviour for Cameron), else the weather level, else `null`. `null` is rendered as "Awaiting data", never `LOW`.

- [ ] **Step 1: Write the failing test:** with `current.risk = 'HIGH'` → `{ HIGH, 'gnss' }`; `current: null` + weather `MEDIUM` → `{ MEDIUM, 'weather' }`; `current: null` + weather `null` → `{ null, null }`; `live` undefined (not polled yet) + weather `null` → `{ null, null }`.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run lib/displayRisk.test.ts`
- [ ] **Step 3: Implement `displayRisk`, then apply it:**
  - `LiveDataContext`: poll all 11 ids; `failedStations` counts only network/HTTP failures (an `awaitingGnss` 200 is not a failure).
  - `AIAnalysis`: replace the `?? 'LOW'` fallbacks (selected site, network rows, site list) with `displayRisk`, taking the weather level from `useStationRisk()`; for an awaiting site hide the "+6h … +48h" horizons (they extrapolate a GNSS score) and the regression/prediction block, and show "GNSS: Awaiting live GNSS data"; sort network rows by level with `null` last.
  - `SimPanel`: replace `live?.current?.risk ?? 'LOW'` with `displayRisk`; velocity and score show `—`.
  - `StationDetail`: when `data.awaitingGnss`, the support box title is `Awaiting live GNSS data` (text: "No ground movement readings have been received for this site yet. Weather risk above is the current verdict."); the ground-movement section shows that same sentence instead of charts; the site facts for slope/geology/river/road show `Not surveyed` when `station.hazard` is missing; remove the "Slope attributes still need a verified source" hint only if every field is surveyed.
  - `AlertsLogs`: nothing to render for awaiting sites (the API returns `alerts: []`); make sure a `summary: null` response does not throw.
- [ ] **Step 4: Verify.** `npx vitest run` and `npx tsc --noEmit` clean. In the browser at `localhost:3000`: the map shows 11 markers and no failed-station banner; open `/station/FT01` (weather panels live, terrain drawn, "Awaiting live GNSS data" box, "Not surveyed" facts, no `LOW` from GNSS); `/station/BAKO` looks as before; AI analysis and simulation lists show FT sites with their weather level and `—`, none with a GNSS `LOW`.
- [ ] **Step 5: Commit.** `git add -A lib components && git commit -m "feat: show awaiting-GNSS and weather level for sites without ground data"`

---

### Task 5: Daily report builder (pure)

**Files:**
- Create: `lib/dailyReport.ts`
- Test: `lib/dailyReport.test.ts`

**Interfaces:**
- Consumes: `StationDef` (Task 1), `WeatherPayload` / `WxDay` (`lib/weatherTypes.ts`), `StationRisk` (`lib/stationRisk.ts`), `WxRisk` (`lib/weatherRisk.ts`).
- Produces:
```ts
export type Feed = 'OK' | 'STALE' | 'OFFLINE' | 'AWAITING'      // AWAITING = no GNSS reading received yet
export interface SiteInput {
  def: Pick<StationDef, 'id' | 'name' | 'region' | 'approxCoords'>
  weather: WeatherPayload | null            // null = the fetch failed
  risk: StationRisk | null
  gnssLastAt: string | null                 // 'YYYY-MM-DD' or ISO of the newest GNSS reading; null = none yet
  gnssAnomaly: boolean
}
export interface ForecastWindow { lead: '+24h' | '+48h' | '+72h'; rainMm: number | null; level: WxRisk | null }
export interface SiteReport {
  id: string; name: string; region: string; approxCoords: boolean
  weather: { feed: Feed; latestAt: string | null; ageMin: number | null
             now: { tempC: number | null; rhPct: number | null; windMs: number | null } | null
             rainPast24hMm: number | null; level: WxRisk | null; basis: 'risk model' | 'rain rule' | null
             forecast: ForecastWindow[]; gapHours: number }
  gnss: { feed: Feed; lastAt: string | null; ageDays: number | null }
  alerts: string[]
}
export interface DailyReport {
  date: string; generatedAt: string; sites: SiteReport[]
  counts: { total: number; byRegion: Record<string, number>; weatherOk: number; weatherStale: number; weatherOffline: number
            gnssOk: number; gnssStale: number; gnssOffline: number; gnssAwaiting: number }
  gnssFeedNote: string | null               // one sentence summarising GNSS feeds that are not OK
}
export const WEATHER_STALE_AFTER_MIN = 120, GNSS_STALE_AFTER_DAYS = 7, GNSS_OFFLINE_AFTER_DAYS = 30
export function classifyWeatherFeed(fetchedAt: string | null, now: Date): Feed          // null → OFFLINE, older than 120 min → STALE
export function classifyGnssFeed(lastAt: string | null, now: Date): Feed               // null → AWAITING, >30 d → OFFLINE, >7 d → STALE
export function countGapHours(w: WeatherPayload): number                               // temp or rain null in w.past plus first 72 of w.forecast
export function klDate(now: Date): string                                              // 'YYYY-MM-DD' in Asia/Kuala_Lumpur
export function buildDailyReport(inputs: SiteInput[], now: Date): DailyReport
```
Rules: forecast windows come from `w.days[0..2]` (`rain24`, `risk`); `rain24 === null` → `rainMm: null, level: null`. Headline `level`/`basis` come from `risk` (weather leads; GNSS never changes it); `risk === null` → `level: null`. Alerts: headline or any forecast level `MEDIUM`/`HIGH`; weather feed `STALE`/`OFFLINE`; `gapHours > 0`; GNSS anomaly **only** when the GNSS feed is `OK`. Stale/offline/awaiting GNSS feeds are summarised once in `gnssFeedNote`, never per site. Nothing in this file calls `Date.now()`, `fetch` or `fs`.

- [ ] **Step 1: Write the failing tests** (inline fixtures): `klDate(new Date('2026-12-17T17:30:00Z')) === '2026-12-18'`; weather feed fetched 119 min ago → `OK`, 121 → `STALE`, `null` → `OFFLINE`; `classifyGnssFeed('2026-12-12', now 2026-12-18)` → `OK` (6 d), `'2026-12-10'` → `STALE` (8 d), `'2026-11-17'` → `OFFLINE` (31 d), `null` → `AWAITING`; `countGapHours` with 2 null-rain hours in `past`, a null temp at forecast index 71 and another at 72 → `3`; a window with `rain24: null` → `{ rainMm: null, level: null }`; 11 inputs (5 Cameron, 6 Selangor) → `counts.total === 11`, `counts.byRegion` equals `{ 'Cameron Highlands': 5, Selangor: 6 }`; Selangor site with `gnssLastAt: null` → `gnss.feed === 'AWAITING'`, no GNSS alert, mentioned in `gnssFeedNote`; Cameron site with stale GNSS and `gnssAnomaly: true` → no anomaly alert, five such sites → exactly one `gnssFeedNote`; same site with a 1-day-old reading → anomaly alert present; `weather: null` → `feed 'OFFLINE'`, `now === null`, every forecast `rainMm: null`, an "offline" alert; `approxCoords` carried through.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run lib/dailyReport.test.ts`
- [ ] **Step 3: Implement** `lib/dailyReport.ts` to the interface and rules above.
- [ ] **Step 4: Run, expect PASS.** `npx vitest run lib/dailyReport.test.ts`
- [ ] **Step 5: Commit.** `git add lib/dailyReport.ts lib/dailyReport.test.ts && git commit -m "feat: daily report builder with feed status, gaps and forecast windows"`

---

### Task 6: Markdown renderer

**Files:**
- Create: `lib/dailyReportText.ts`
- Test: `lib/dailyReportText.test.ts`

**Interfaces:**
- Consumes: `DailyReport` (Task 5).
- Produces: `renderDailyReportMarkdown(r: DailyReport): string`.

Exact copy: first line `# MyLandslide daily report - <date>`; `## Feed status` (line `Weather: <ok> OK, <stale> stale, <offline> offline of <total> sites`, the `gnssFeedNote` if any, then table `Site | Region | Weather feed | Latest data (MYT) | GNSS feed | GNSS last record`); `## Alerts` (bullets grouped by site name, or `No alerts.`); `## Forecast` (table `Site | Level now | +24h | +48h | +72h | Gap hours`, cells like `12.4 mm LOW`); `## Latest readings` (table `Site | Temp °C | RH % | Wind m/s | Rain last 24 h mm`). Any `null` prints `unavailable`; a GNSS feed `AWAITING` prints `Awaiting live data`. Sites with `approxCoords` get the suffix ` (approx. location)`. `Latest data (MYT)` prints `YYYY-MM-DD HH:mm`.

- [ ] **Step 1: Write the failing tests:** starts with `# MyLandslide daily report - 2026-12-18`; the Feed status table has 11 site rows; a `null` forecast window renders `unavailable` and the output has no `0 mm` for it; an `OFFLINE` site shows `OFFLINE`; an `AWAITING` GNSS site shows `Awaiting live data`; the approx site carries ` (approx. location)`; no alerts → `No alerts.`.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run lib/dailyReportText.test.ts`
- [ ] **Step 3: Implement** `renderDailyReportMarkdown`.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit.** `git add lib && git commit -m "feat: render the daily report as markdown"`

---

### Task 7: Server collector and `/api/daily-report`

**Files:**
- Create: `lib/dailyReportServer.ts`, `app/api/daily-report/route.ts`
- Test: `lib/dailyReportServer.test.ts`

**Interfaces:**
- Consumes: `STATION_LIST` (Task 1), `buildDailyReport`, `SiteInput` (Task 5), `renderDailyReportMarkdown` (Task 6), `fetchStationWeather` (`lib/weather.ts`), `getStationRisk` (`lib/stationRiskServer.ts`), `getLatestReading` (`lib/dataAdapter.ts`).
- Produces:
```ts
export interface CollectDeps {
  weather: (def: StationDef) => Promise<WeatherPayload>
  risk: (def: StationDef) => Promise<StationRisk | null>
  gnssLast: (def: StationDef) => Promise<{ at: string | null; anomaly: boolean }>   // from getLatestReading; at = reading.timestamp
}
export function collectDailyReport(now?: Date, deps?: CollectDeps): Promise<DailyReport>
```
Each site is fetched with `Promise.allSettled`; a rejected weather call becomes `weather: null` and is logged with `console.error('[daily-report]', id, e)`; a rejected risk call becomes `risk: null`; a rejected `gnssLast` becomes `{ at: null, anomaly: false }`. Route: `GET /api/daily-report` returns the JSON; `?format=md` returns `text/markdown; charset=utf-8`; `export const dynamic = 'force-dynamic'`.

- [ ] **Step 1: Write the failing tests** (inject fakes): all 11 sites present when every dep succeeds; when `weather` rejects for `FT29` only, the report still has 11 sites, `FT29.weather.feed === 'OFFLINE'` and the other ten are `OK`; `risk` rejecting gives `level: null`, never `LOW`; `gnssLast` returning `{ at: null }` gives `gnss.feed === 'AWAITING'`.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run lib/dailyReportServer.test.ts`
- [ ] **Step 3: Implement** the collector and the route.
- [ ] **Step 4: Verify.** `npx vitest run`, `npx tsc --noEmit` clean. With `npm run dev`: `curl -s localhost:3000/api/daily-report | python3 -c "import sys,json;print(json.load(sys.stdin)['counts'])"` shows `total 11`, `byRegion {'Cameron Highlands': 5, 'Selangor': 6}`; `curl -s 'localhost:3000/api/daily-report?format=md' | head -40` shows the report.
- [ ] **Step 5: Commit.** `git add lib app && git commit -m "feat: add /api/daily-report"`

---

### Task 8: Save the report every day

Depends on Open decision 1 (default: files on the app host).

**Files:**
- Create: `lib/dailyReportSave.ts`, `app/api/daily-report/run/route.ts`, `scripts/daily-report.sh`
- Modify: `.gitignore` (add `reports/`); `../DOCUMENTATION.md` (new "Daily report" section: endpoint, file location, `REPORT_API_KEY`, crontab line, the assumed thresholds, and a "Station count" update to 11)
- Test: `lib/dailyReportSave.test.ts`

**Interfaces:**
- Consumes: `collectDailyReport` (Task 7), `renderDailyReportMarkdown` (Task 6).
- Produces: `saveDailyReport(report: DailyReport, dir: string): { md: string; json: string }` writing `<dir>/<report.date>.md` and `<dir>/<report.date>.json` (creates `dir`, overwrites the same date), returning both paths. Route `POST /api/daily-report/run` requires `Authorization: Bearer <REPORT_API_KEY>` and **fails closed** (401) when the variable is unset or does not match; it collects, saves into `process.cwd()/reports/daily`, returns `{ ok: true, date, md, json }`. `scripts/daily-report.sh` runs `curl -fsS -X POST -H "Authorization: Bearer $REPORT_API_KEY" "${APP_URL:-http://localhost:3000}/api/daily-report/run"` and exits non-zero on failure.

- [ ] **Step 1: Write the failing tests** (temp dir): saving twice for the same date leaves exactly one `.md` and one `.json`; the `.json` parses back to an equal report; the `.md` starts with `# MyLandslide daily report - 2026-12-18`.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run lib/dailyReportSave.test.ts`
- [ ] **Step 3: Implement** `saveDailyReport`, the route and the script (`chmod +x scripts/daily-report.sh`).
- [ ] **Step 4: Verify.** Tests pass. With `REPORT_API_KEY=test` exported and the dev server restarted: `curl -s -o /dev/null -w '%{http_code}' -X POST localhost:3000/api/daily-report/run` prints `401`; `REPORT_API_KEY=test scripts/daily-report.sh` prints `"ok":true` and `reports/daily/<today>.md` exists with 11 site rows.
- [ ] **Step 5: Schedule.** Add `0 7 * * * cd "<repo>/frontend" && REPORT_API_KEY=<key> scripts/daily-report.sh >> reports/cron.log 2>&1` to the crontab of the machine running the app (system timezone is UTC+8); check with `crontab -l`. The app (and, for model-based levels, the FastAPI backend) must be running at 07:00; without the backend the report falls back to the rain rule and says so in `basis`.
- [ ] **Step 6: Commit.** `git add lib app scripts .gitignore ../DOCUMENTATION.md && git commit -m "feat: save the daily report once a day via cron"`

---

## Self-review

- **Requirements coverage:** 11 sites, 5/6 split → Tasks 1, 5; "exactly like Cameron" → Tasks 1–4 (stations, ingest-ready sensor config, terrain, station page, AI analysis, simulation, alerts, compare/map/weekly report already iterate `STATION_LIST`); live weather now, GNSS later → Tasks 3–4 (awaiting state flips by data, not by flag); site list, timestamps, stale/offline → Tasks 5–7; readings, 24/48/72 h, alerts, gaps → Tasks 5–6; automatic daily → Task 8.
- **Deliberately not covered:** email/Slack delivery; switching `DATA_SOURCE` to `'live'` and wiring real sensors; surveyed slope/geology/river/road for Selangor; the fine map weather grid over Selangor; any GNSS + weather combining rule; validating the risk model outside Cameron Highlands. All listed under Open decisions.
- **Type consistency:** `Feed` (with `AWAITING`), `SiteInput.gnssLastAt`, `SiteReport`, `DailyReport` are defined in Task 5 and used unchanged in Tasks 6–8; `awaitingLivePayload` / `awaitingStationMeta` (Task 3) feed `displayRisk` (Task 4) through `current: null`; `StationDef.region` / `approxCoords` (Task 1) are used in Tasks 5–6.
