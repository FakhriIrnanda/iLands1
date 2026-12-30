# iLands

A landslide monitoring dashboard for Cameron Highlands, Selangor and Pahang (Malaysia). It shows where each monitoring site is, how healthy its data feeds are, what the weather risk is now, and what rain is forecast for the next 24, 48 and 72 hours.

> **Status: demo / research prototype.** The weather risk model is experimental. In a 2026 test it caught 47 % of extreme-rain periods, and 13 % of its alarms were followed by extreme rain. It has not been validated as a landslide warning. Do not use it as the only basis for safety decisions.

## What it does

- **Command Center map.** All 14 sites on one map, coloured by weather risk, with a rain and weather overlay and a station list you can filter by region.
- **Station pages.** Latest readings, ground-movement charts (GNSS East / North / Up) and sensor status for each site.
- **Weather risk.** A level per site (Low, Medium, High), recomputed every 2 hours. Rain already fallen is read from a nearby JPS gauge (publicinfobanjir.water.gov.my, not an official API); forecasts, and levels for the days ahead, use ECMWF weather model data only, which also stands in when a gauge is silent, has gaps or reads no rain at all in a wet week. The model was trained on ECMWF rain, so levels from gauge rain have not been validated. It combines the chance of extreme rain in the next 24 hours (a logistic regression trained on Feb 2024 to Dec 2025) with how much rain has already fallen. Flat sites stop at Medium. It learned from past extreme rain, not from landslides, so it is not the probability of a landslide. Days ahead show forecast rain and an estimated level, marked Est., which is much less reliable. A simple rain rule (24 h rainfall) is the backup when the model service does not answer.
- **Daily report.** Four a day, at 00:00, 06:00, 12:00 and 18:00 Malaysia time, each with a recap of the 6 hours before it (rain per hour, JPS gauge or ECMWF, and level changes). The job itself runs every hour, which also renews the AI summary. Per site: weather and GNSS feed status, latest data time, readings, rain forecast, alerts and missing-data hours. Open any past day on the Reports page.
- **Weekly report.** A fixed 7-day recap built from the saved daily reports: risk history, rain, data health, and a short outlook. Print or save as PDF.
- **AI Summary.** A short AI-written overview of the network (weather only, checked against the report figures), with the reasons behind each level, a 5-day rain outlook and recorded ground movement per site.
- **Alerts and simulator.** Alert feed with an audit trail and a scenario simulator for training.

Weather risk is the main verdict. GNSS ground movement is shown next to it and is never silently combined with it. Sites that have no GNSS data yet say **Awaiting live GNSS data**, never "low risk" or "0".

## Monitoring sites

| Region | Sites | GNSS |
|---|---|---|
| Cameron Highlands (5) | RNGT, TNRT, BRCH, HKNT, RLTR | Live |
| Selangor (6) | FT01, FT29, FT31, FT55A, FT55B, FT68 | Planned |
| Pahang (3) | SLEM (Sungai Lembing), ROMP (Kuala Rompin), PEKN (Pekan) | Planned |

FT55A and the Pahang sites use approximate coordinates, and the reports mark them as such. Sites and coordinates are defined in one place: `frontend/lib/stations.ts`.

## How it fits together

```
ECMWF via Open-Meteo ───────┐
JPS rain gauges ────────────┤
GNSS CSV / /api/ingest ─────┼─▶ Next.js app (frontend/) ──▶ Map, reports, alerts
FastAPI risk model ─────────┘        │
 (services/ml)                       └─▶ Daily snapshots ──▶ Vercel Blob (or local files)
```

- `frontend/` is the Next.js 14 app (React, TypeScript, Leaflet / MapLibre, Recharts). It also hosts the API routes under `frontend/app/api/`.
- `services/ml/` is the FastAPI service that serves the weather risk model (`/rain-level`, `/health`). The model is one small file, `Model/ecmwf_rain_3h.json`. It is deployed separately; the app reads its address from `WEATHER_RF_URL`.
- `.github/workflows/daily-report.yml` runs the report job every hour (GitHub Actions). GitHub skips many runs, so cron-job.org calls the same endpoint every hour as the main trigger.

## Run it locally

You need Node.js 18+ and, for the model service, Python 3.9+.

```bash
# 1. Web app
cd frontend
npm install
npm run dev            # http://localhost:3000

# 2. Risk model service (optional, in a second terminal)
cd services/ml
pip install -r requirements.txt
uvicorn server:app --reload --port 8000
```

No setting is needed to choose the model. Without the model service the app still works and falls back to the rain rule. Without a Blob token, daily reports are saved as files in `frontend/reports/daily/`.

### Environment variables

Create `frontend/.env.local`:

| Variable | Used for |
|---|---|
| `WEATHER_RF_URL` | Address of the FastAPI model service (default `http://127.0.0.1:8000`) |
| `CRON_SECRET` | Protects `/api/daily-report/run`. Without it, the endpoint refuses every request |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob store for daily snapshots (set automatically on Vercel). Leave empty locally |
| `INGEST_API_KEY` | Key for sending sensor data to `/api/ingest` |
| `GROQ_API_KEY` | Optional, for the AI-written text summaries |

On GitHub, add `CRON_SECRET` as an Actions repository secret so `.github/workflows/daily-report.yml` can run every hour.

### Tests and build

```bash
cd frontend
npm test               # vitest
npx tsc --noEmit       # type check
npm run build          # production build
```

### Generate a daily report by hand

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/daily-report/run
```

## Deploy on Vercel

1. Set the project **Root Directory** to `frontend`.
2. Create a **Public** Blob store in the Storage tab and connect it to the project.
3. Add `CRON_SECRET` and `WEATHER_RF_URL` as environment variables.
4. Redeploy, then call the run endpoint once (as above) to check that it answers `{"ok":true,...}`.

The free Open-Meteo API has a daily request limit. The app caches responses (in memory and on disk) and the daily job runs just after the limit resets, so a normal day stays within it.

## More

- [services/ml/README.md](services/ml/README.md): the model service.

## Project layout

```
frontend/
  app/            pages and API routes (map, station, report, alerts, simulate, api/*)
  components/     map, reports, charts
  lib/            stations, risk logic, daily report builder, storage, weather clients
  public/         GNSS data and terrain files per site
  scripts/        daily-report.sh, fetch_terrain.py
services/ml/      FastAPI weather risk model
```
