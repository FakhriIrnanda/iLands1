# Weekly Report: 7 Days With Saved History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Weekly tab a true 7-day recap: fixed 7 days, a day-by-day risk history built from the saved daily snapshots, and a data-health table, keeping the parts of today's Weekly page that still fit.

**Architecture:** A pure builder (`lib/weekHistory.ts`) turns stored daily reports into a compact 7-day history. A read-only endpoint (`/api/daily-report/week`) reads the snapshot store and returns it. `WeeklyReport.tsx` fetches it next to the existing `/api/report/ALL` and shows two new sections; if the history cannot be loaded, the rest of the page still renders.

**Tech Stack:** Next.js 14.2.5, TypeScript 5.4.5, vitest 3. Builds on `lib/reportStore*.ts`, `lib/dailyReport.ts`, `lib/dailyReportApi.ts` from `2026-12-18-reports-page-daily-snapshots.md` (done).

**Spec:** `docs/superpowers/specs/2026-12-18-reports-page-design.md` (Weekly tab "unchanged" there is superseded by the design below, approved in chat on 2026-12-18).

## Design (approved in chat)

- Fixed 7 days; the 7/14-day buttons go away.
- New: **Risk history** (site × 7 days, one level per day from that day's saved snapshot) and **Data health** (per site: days the weather feed was OK, missing weather hours, alerts, GNSS status).
- New in the summary: highest level reached, alerts raised, site with the most alerts, and "from N of 7 daily snapshots".
- Kept as they are: headline, AI summary, rain table (Open-Meteo, last 7 complete days), ground movement, and the "today and the next 4 days" matrix, now labelled as the outlook (it uses the risk model; the snapshot forecasts use the simple rain rule, so the matrix is the better outlook).
- Rain stays on the existing Open-Meteo data (complete from day one). Risk history can only come from snapshots, so early weeks show "no report" for days before the first snapshot.

## Global Constraints

- **No commit steps, by the user's instruction.** Never run `git add` or `git commit`.
- Dates are Asia/Kuala_Lumpur (UTC+8), via `klDate` in `lib/dailyReport.ts`.
- Unknown is never LOW: a day with no snapshot says `No report`; a snapshot whose level is missing says `unavailable`. GNSS stays separate from weather risk; a site with no GNSS reading says "Awaiting live GNSS data".
- Browser code must not import Node modules (`lib/weekHistory.ts` is pure, imports types and `klDate` only).
- The history range is the 7 Kuala Lumpur dates ending today, inclusive. The rain table keeps its own range (last 7 complete days); each section's hint states its own dates.
- Weekly's AI summary, rain table and ground movement logic are not changed.

## Review Focus

1. No snapshots at all, or fewer than 7: cells say `No report`, the header says "N of 7", nothing is shown as LOW; zero snapshots gives a clear message, not an empty table (Tasks 1, 3).
2. Two snapshots on one date: the newest of that date is used; a gap in the middle of the week stays a gap (Task 1).
3. A snapshot whose weather level is null: `unavailable`, not LOW, and it does not count as the "highest level" (Task 1).
4. Storage failure or missing Blob token on the week endpoint: 500 with a short message, and the Weekly page still shows rain, outlook and movement (Tasks 2, 3).
5. Date edges: a request at 23:30 UTC is already the next Malaysian date; a week crossing a month or year end (2026-12-31 to 2027-01-01) lists the right 7 dates (Task 1).

---

### Task 1: Week history builder

**Files:**
- Create: `lib/weekHistory.ts`
- Test: `lib/weekHistory.test.ts`

**Interfaces:**
- Consumes: `DailyReport`, `SiteReport`, `Feed`, `klDate` from `lib/dailyReport.ts`; `WxRisk` from `lib/weatherRisk.ts`.
- Produces (all exported from `lib/weekHistory.ts`):
```ts
export interface DayCell { level: WxRisk | null; basis: 'risk model' | 'rain rule' | null; feed: Feed; alerts: number; gapHours: number }
export interface SiteWeek {
  id: string; name: string; region: string; approxCoords: boolean
  days: (DayCell | null)[]            // aligned with WeekHistory.dates; null = no snapshot that day
  feedOkDays: number                  // days whose weather feed was OK
  gapHours: number                    // missing weather hours, summed over days whose weather feed was not OFFLINE
  alerts: number                      // alerts raised, summed over the days
  gnss: SiteReport['gnss']            // from the newest snapshot
}
export interface WeekHistory {
  dates: string[]                     // 7 Kuala Lumpur dates, oldest first, ending today
  reportedDates: string[]             // those dates that have a snapshot
  sites: SiteWeek[]                   // sites of the newest snapshot, in its order; [] when there are none
  highest: WxRisk | null              // highest non-null level in the whole table
  alertsTotal: number
  busiest: { names: string[]; alerts: number } | null   // sites with the most alerts; null when no alerts at all
  newestBuiltAt: string | null        // generatedAt of the newest snapshot
}
export function weekDates(todayKl: string): string[]
export function buildWeekHistory(reports: DailyReport[], todayKl: string): WeekHistory
```
`reports` may hold any number of reports in any order; reports outside `dates` are ignored; per date the one with the newest `generatedAt` wins.

- [ ] **Step 1: Write the failing tests** (fixture helper builds a `DailyReport` with named sites, a date, a `generatedAt`, per-site `level`, `feed`, `alerts`, `gapHours`): `weekDates('2026-12-18')` is `['2026-12-12', …, '2026-12-18']`; `weekDates('2027-01-02')` crosses the year (`2026-12-27` … `2027-01-02`); with 3 reports on 12-16, 12-17, 12-18 the history has `reportedDates` of those 3, each site has 7 `days` with `null` for the other four, and the full-week header count is 3; two reports on one date with different `generatedAt` use the newer one regardless of input order; a report dated outside the week is ignored; a snapshot with `level: null` gives a cell with `level: null` and does not raise `highest` (all-null table gives `highest: null`); `highest` is `HIGH` when any cell is HIGH, else `MEDIUM`, else `LOW`; `gapHours` skips days whose feed is `OFFLINE`; `feedOkDays` counts only `OK`; `alertsTotal` sums all cells and `busiest` lists every site tied for most alerts (and is `null` when the total is 0); no reports gives `sites: []`, `reportedDates: []`, `highest: null`, `busiest: null`, `newestBuiltAt: null`; a site missing from an older snapshot gets a `null` cell for that day; `gnss` comes from the newest snapshot.
- [ ] **Step 2: Run** `npx vitest run lib/weekHistory.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** both functions. Date arithmetic via `Date.UTC` on `YYYY-MM-DD`, never local time.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: all pass, no type errors.

---

### Task 2: Week endpoint

**Files:**
- Modify: `lib/dailyReportApi.ts`, `lib/dailyReportApi.test.ts`
- Create: `app/api/daily-report/week/route.ts`

**Interfaces:**
- Consumes: `ReportStore`, `SnapshotMeta` (`lib/reportStore.ts`), `buildWeekHistory`, `weekDates` (Task 1), `klDate`.
- Produces: `getWeek(store: () => ReportStore, now?: Date): Promise<Response>` → `200` with a `WeekHistory`; `500 { error }` when storage fails (no stack trace; a `StorageNotConfiguredError` keeps its message, as in `failure()` already in this file). Route: `GET /api/daily-report/week`, `dynamic = 'force-dynamic'`.

Behaviour: list the store, take the newest snapshot id for each date in `weekDates(klDate(now))`, `get` those (at most 7), skip any that return `null`, then `buildWeekHistory(reports, today)`.

- [ ] **Step 1: Write the failing tests** (fake store with a call log): with snapshots on three dates in the week, `get` is called once per date (newest id for a date with two), never for ids outside the week, and the body's `reportedDates` has three entries; an empty store returns 200 with `reportedDates: []`; a `get` returning `null` for a listed id is skipped without failing; `now = 2026-12-17T23:30:00Z` uses today `2026-12-18`; a store whose `list` throws returns 500 and the body does not contain the thrown message's secret text; a thrown `StorageNotConfiguredError` returns 500 with its `BLOB_READ_WRITE_TOKEN` message.
- [ ] **Step 2: Run** `npx vitest run lib/dailyReportApi.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3: Implement** `getWeek` and the route (`defaultStore`, as the other routes do).
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: pass. With the dev server running: `curl -s localhost:3000/api/daily-report/week` returns JSON with 7 `dates`.

---

### Task 3: Weekly page

**Files:**
- Modify: `components/WeeklyReport.tsx`, `components/WeeklyReport.module.css` (only what the new tables need)
- Create: `lib/weekView.ts`
- Test: `lib/weekView.test.ts`

**Interfaces:**
- Consumes: `WeekHistory`, `SiteWeek`, `DayCell` (Task 1); `/api/daily-report/week` (Task 2); `mytTime`, `prettyDate` from `lib/dailyReportView.ts`.
- Produces (pure, in `lib/weekView.ts`):
```ts
export function snapshotCountLabel(h: WeekHistory): string    // 'From 3 of 7 daily snapshots' ; 'No daily snapshots saved for this week yet' when 0
export function historyCellText(c: DayCell | null): { text: 'No report' | 'unavailable' | 'High' | 'Medium' | 'Low'; level: WxRisk | null }
export function dateRangeLabel(dates: string[]): string      // '12 Dec to 18 Dec 2026'
export function healthText(s: SiteWeek, reported: number): { feed: string; gaps: string; gnss: string }
```
`historyCellText`: `null` → `No report`; `level` null → `unavailable`; otherwise the level word. `healthText`: `feed` is `'<feedOkDays> of <reported> days OK'`, `'No report'` when `reported` is 0; `gaps` is `'<n> h'` or `'unavailable'` when there are no reported days; `gnss` is `'Awaiting live GNSS data'` for `AWAITING`, else `'<FEED>, last <lastAt>'` (`'<FEED>'` when `lastAt` is null).

Page changes in `WeeklyReport.tsx`:
1. Remove the `period` state and the 7/14 buttons; `rainWindow(..., 7)` everywhere; rename "Previous {period} days" to "Previous 7 days"; the rain section title reads "RAIN, LAST 7 COMPLETE DAYS".
2. Fetch `/api/daily-report/week` in parallel with `/api/report/ALL`. A failed week fetch sets only a `weekError` flag; the rest of the page is unaffected.
3. Summary facts add: highest level reached, alerts raised and the busiest site (`busiest.names` joined, or "No alerts"), and `snapshotCountLabel`. Wording for `highest: null` is `unavailable`.
4. New section **RISK HISTORY** (after the summary): table site × 7 dates from `history.dates`, cells from `historyCellText` using the existing `Level` shape-and-colour tag, `No report` and `unavailable` in the muted dashed style; hint states the range (`dateRangeLabel`), that levels are the ones saved each morning, and that `No report` is not low risk. With zero snapshots, show the message from `snapshotCountLabel` instead of the table. With `weekError`, show "The risk history could not be loaded. Select Refresh to try again." in this section only.
5. New section **DATA HEALTH** (after the rain table): site, weather feed (`healthText.feed`), missing hours, alerts raised, GNSS.
6. The existing "WEATHER RISK, TODAY AND THE NEXT 4 DAYS" section is kept, retitled "OUTLOOK, TODAY AND THE NEXT 4 DAYS" and moved after Data health; its hint no longer says past levels are not saved.
7. "About this report" bullets: replace "Past weather risk levels are not saved yet, so past days show rain only." with "Risk history comes from the daily snapshots saved each morning; days without a snapshot are shown as No report."

- [ ] **Step 1: Write the failing tests** for the four helpers: `snapshotCountLabel` for 3 of 7 and for 0; `historyCellText` for `null`, a `level: null` cell, and each of HIGH/MEDIUM/LOW; `dateRangeLabel(['2026-12-12', …, '2026-12-18'])` is `'12 Dec to 18 Dec 2026'` and crossing a year gives `'27 Dec 2026 to 2 Jan 2027'`; `healthText` for a normal site (`'5 of 6 days OK'`, `'3 h'`), for `reported = 0` (`'No report'`, `'unavailable'`), and for GNSS `AWAITING` and for `OFFLINE` with a `lastAt`.
- [ ] **Step 2: Run** `npx vitest run lib/weekView.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `lib/weekView.ts`, then the page changes above.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: pass. With the dev server: `/report?tab=weekly` returns 200, and `/api/daily-report/week` has the stored snapshot's date in `reportedDates`. Ask the user to look at the Weekly tab (no browser tool is available): 7 date columns, `No report` for days without a snapshot, the data-health table, no 7/14 buttons, and the Print / Save PDF view.

---

### Task 4: Docs

**Files:**
- Modify: `DOCUMENTATION.md` (repo root: section "6. Weekly Report", the API table)

- [ ] **Step 1: Update section 6** to describe the 7-day Weekly tab (summary, risk history, rain, data health, ground movement, outlook, AI summary; where each number comes from; `No report` meaning), and add `GET /api/daily-report/week` to the API table.
- [ ] **Step 2: Run** `npx vitest run && npx tsc --noEmit` from `frontend/`. Expected: pass.

---

## Self-review

- **Design coverage:** fixed 7 days (Task 3.1); risk history (Tasks 1, 3.4); data health (3.5); summary facts and "N of 7" (3.3); kept parts (3.6, rain/movement/AI untouched); rain source stays Open-Meteo (Global Constraints); docs (Task 4).
- **Deliberate deviation from the chat:** the "24/48/72 h from the latest snapshot" item is not added to Weekly. The existing model-based 5-day matrix serves as the outlook because snapshot forecasts use the rain rule; the 24/48/72 h figures stay on the Daily tab.
- **Not covered:** trends across weeks, a custom date range, per-day rain from snapshots.
- **Type consistency:** `WeekHistory` / `SiteWeek` / `DayCell` (Task 1) are consumed unchanged by Tasks 2 and 3; `weekDates` is used by both the builder and the endpoint.
- **Expected early-days behaviour:** until a week of snapshots exists, most history cells read `No report`. That is correct, not a bug.
