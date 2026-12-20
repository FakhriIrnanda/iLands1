# Reports page: daily snapshots (design)

Date: 2026-12-18. Status: approved in conversation by the user ("gaskan"), written down before planning.

## Intent and why

A professor asked for "an automatic daily report with each site's status, latest readings, available 24-, 48- and 72-hour forecasts, and any alerts or data gaps". He wants to open the website and read the report easily. The app is deployed on **Vercel free (Hobby)**.

The daily report builder and `/api/daily-report` already exist (weather + GNSS feed status, forecast windows, alerts, gap hours, Markdown render). What is missing: the report is not shown on the Reports page, it is not saved anywhere that works on Vercel (the current file saving needs a writable disk), and nothing runs it automatically there.

## Goals

- Every day a report is built automatically and **saved**, even if nobody opens the site.
- The Reports page shows the saved report for a chosen day. Opening the site shows the newest one by default.
- The professor can open **previous days**. "Future" is covered by the 24/48/72 h forecast inside each report, plus an hourly view (past 24 h and next 72 h) per site.
- Each report says exactly when it was built (Malaysia time). It is a snapshot, not real time; live conditions stay on the dashboard and station pages.
- Everything in the earlier honesty rules still holds: unknown is `unavailable`, never 0 or LOW; GNSS is shown separately from the weather level; sites with no GNSS yet say "Awaiting live GNSS data".

## Non-goals

- No SQL database, no search or long-term trend charts across days.
- No email or chat delivery.
- No AI summary in the daily report (he asked for data).
- No combined weather + GNSS risk rule (still undecided).
- Several snapshots per day are not built now, but the design must not block them.

## Anti-goals

- A page that looks complete but shows another day's data, or a missing day as an empty "all clear".
- A cron endpoint that anyone can trigger.
- Silent fallback to the filesystem on Vercel (it is read-only) that "succeeds" and saves nothing.

## Constraints

- Vercel Hobby: cron runs at most once a day with no exact minute; function filesystem is read-only; time limits on functions. (From memory, not re-checked: the plan must tell the user to confirm current limits.)
- Cron requests are `GET` with `Authorization: Bearer $CRON_SECRET` when `CRON_SECRET` is set.
- Open-Meteo free limits (hourly/daily) are tight; the report must not add requests beyond one forecast call per site.
- The user does not want commits made unasked: the plan must contain no commit steps.

## Approaches considered

1. **Daily cron + Vercel Blob (chosen).** One JSON file per snapshot in Blob; cron builds and stores it; the page reads stored snapshots. Automatic, no database. Cost: cron is once a day and imprecise; Blob quota is small but a report is tens of KB.
2. Build on the first visit of the day and store it. No cron needed, but nothing exists if nobody visits, so it is not automatic.
3. Rebuild on every visit, store nothing. Simplest, but no history and it burns Open-Meteo quota.

Chosen because only (1) is truly automatic and keeps history at near-zero cost. A free external scheduler (GitHub Actions, cron-job.org) can later call the same endpoint more often.

## Decisions

Decided with the user:
- Snapshot once a day, about 07:00 Malaysia time (cron `0 23 * * *` UTC), shown on the page as "Built HH:mm MYT".
- Page has two tabs: **Daily** (new, default) and **Weekly** (today's page, unchanged).
- Daily tab layout: summary strip, alerts first, one table row per site (weather feed status with time, GNSS feed status with last record, level now, temperature, humidity, wind, rain last 24 h, +24/+48/+72 h rain and level, gap hours), region filter (All / Cameron Highlands / Selangor), row links to the station page, day picker for previous days, download.
- Hourly view per site: past 24 h and next 72 h (rain and temperature), inside the report.
- AI summary left out of the daily report.

My calls (the user can correct):
- Snapshot id is `YYYY-MM-DDTHH` (Malaysia date and hour) so more snapshots per day can be added later without changing storage or API shapes. The picker groups by date.
- Storage: Vercel Blob in production (selected by `BLOB_READ_WRITE_TOKEN`), plain files locally (`reports/daily`). On Vercel without a Blob token the run fails loudly instead of pretending to save. Weather data is not sensitive, so a public blob is acceptable; the browser only ever talks to our own API.
- One secret for cron and any external scheduler: `CRON_SECRET` (replaces `REPORT_API_KEY`), fail closed when unset. The run endpoint answers both `GET` (Vercel cron) and `POST`.
- Hourly data is stored inside each snapshot (about 96 hours per site, rain and temperature only). Snapshots made before this exists must still display (no chart).
- Downloads: Markdown from the API and print / save as PDF from the page.

## Left to the builder

- Component structure and styling of the Daily tab, following the existing Reports page look (`WeeklyReport.module.css`, shapes plus colour for levels).
- Exact chart layout for the hourly view (recharts is already a dependency).
- Pagination of Blob listings (not needed for years at one snapshot a day, but must not break past 1000 entries).
