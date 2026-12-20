# MyLandslide

A landslide monitoring dashboard for Cameron Highlands, Selangor and Pahang (Malaysia). It shows where each monitoring site is, how healthy its data feeds are, what the weather risk is now, and what rain is forecast for the next 24, 48 and 72 hours.

> **Status: demo / research prototype.** The weather risk model is experimental and has not been validated outside Cameron Highlands. Do not use it as the only basis for safety decisions.

## What it does

- **Command Center map.** All 14 sites on one map, coloured by weather risk, with a rain and weather overlay and a station list you can filter by region.
- **Station pages.** Latest readings, ground-movement charts (GNSS East / North / Up) and sensor status for each site.
- **Weather risk.** A Random Forest model trained on ERA5 rainfall, soil moisture, temperature and humidity gives the current risk level. A simple rain rule (24 h rainfall) is used for the 24 / 48 / 72 h outlook and as a backup when the model is unreachable.
- **Daily report.** Saved automatically every morning (08:30 Malaysia time). Per site: weather and GNSS feed status, latest data time, readings, forecast with levels, alerts and missing-data hours. Open any past day on the Reports page.
- **Weekly report.** A fixed 7-day recap built from the saved daily reports: risk history, rain, data health, and a short outlook. Print or save as PDF.
- **Alerts, simulator, AI analysis.** Alert feed with an audit trail, a scenario simulator for training, and a trend view.

Weather risk is the main verdict. GNSS ground movement is shown next to it and is never silently combined with it. Sites that have no GNSS data yet say **Awaiting live GNSS data**, never "low risk" or "0".

## Monitoring sites

| Region | Sites | GNSS |
|---|---|---|
| Cameron Highlands (5) | BAKO, CUSV, MYVA, SAMP, RTTR | Live |
| Selangor (6) | FT01, FT29, FT31, FT55A, FT55B, FT68 | Planned |
| Pahang (3) | SLEM (Sungai Lembing), PEKN (Pekan), ROMP (Kuala Rompin) | Planned |

FT55A and the Pahang sites use approximate coordinates, and the reports mark them as such. Sites and coordinates are defined in one place: `frontend/lib/stations.ts`.

## How it fits together

```
Open-Meteo (weather, ERA5) ─┐
GNSS CSV / /api/ingest ─────┼─▶ Next.js app (frontend/) ──▶ Map, reports, alerts
FastAPI risk model ─────────┘        │
 (services/ml)                       └─▶ Daily snapshots ──▶ Vercel Blob (or local files)
```

- `frontend/` is the Next.js 14 app (React, TypeScript, Leaflet / MapLibre, Recharts). It also hosts the API routes under `frontend/app/api/`.
- `services/ml/` is the FastAPI service that serves the weather risk model (`/weather-risk`, `/health`). It is deployed separately; the app reads its address from `WEATHER_RF_URL`.
- `frontend/vercel.json` schedules the daily report job on Vercel Cron.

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

Without the model service the app still works and falls back to the rain rule. Without a Blob token, daily reports are saved as files in `frontend/reports/daily/`.

### Environment variables

Create `frontend/.env.local`:

| Variable | Used for |
|---|---|
| `WEATHER_RF_URL` | Address of the FastAPI model service (default `http://127.0.0.1:8000`) |
| `CRON_SECRET` | Protects `/api/daily-report/run`. Without it, the endpoint refuses every request |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob store for daily snapshots (set automatically on Vercel). Leave empty locally |
| `INGEST_API_KEY` | Key for sending sensor data to `/api/ingest` |
| `GROQ_API_KEY` | Optional, for the AI-written text summaries |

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

## Documentation

- [DOCUMENTATION.md](DOCUMENTATION.md): full feature description, architecture, station network, risk classification, API reference.
- [SENSOR_INTEGRATION.md](SENSOR_INTEGRATION.md): how to send live sensor data.
- [services/ml/README.md](services/ml/README.md): the model service.
- `docs/`: design specs, implementation plans and status reports.

## Project layout

```
frontend/
  app/            pages and API routes (map, station, report, alerts, simulate, api/*)
  components/     map, reports, charts
  lib/            stations, risk logic, daily report builder, storage, weather clients
  public/         GNSS data and terrain files per site
  scripts/        daily-report.sh, fetch_terrain.py
services/ml/      FastAPI weather risk model
docs/             specs, plans, reports
```
