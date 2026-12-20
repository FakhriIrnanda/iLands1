# MyLandslide — GNSS-Based Landslide Monitoring System

**MyLandslide** is a real-time ground movement and landslide monitoring platform built for a network of GNSS stations across Cameron Highlands, Malaysia. It combines high-precision sensor data, machine learning, and geospatial visualization to support decision-making by disaster management teams.

---

## Table of Contents

1. [Overview](#overview)
2. [Key Features](#key-features)
3. [System Architecture](#system-architecture)
4. [Station Network](#station-network)
5. [Risk Classification System](#risk-classification-system)
6. [Tech Stack](#tech-stack)
7. [Getting Started](#getting-started)
8. [API Reference](#api-reference)
9. [Live Sensor Integration](#live-sensor-integration)

---

## Overview

MyLandslide continuously monitors ground displacement at 5 GNSS stations in Cameron Highlands, and watches the weather at 6 planned stations in Selangor and 3 in Pahang (Sungai Lembing, Pekan, Kuala Rompin) whose GNSS data has not started yet. Data is processed into a risk score using a trained ML regression model, then presented through an interactive dashboard that allows operators to understand field conditions without needing to interpret raw GNSS data.

**Target users:** Geotechnical monitoring teams, regional disaster management authority (NADMA), and field operators.

---

## Key Features

### 1. Command Center — Interactive Map

The main page displays a Leaflet map with markers for each station. Risk status is conveyed visually through marker color and a pulsing animation for active critical conditions. A side panel shows the latest data summary for each station.

- Map with auto-refresh every minute
- Color-coded markers by risk level (green / orange / red)
- Pulse animation when an anomaly is active
- Station detail panel showing East, North, Up displacement values
- Direct navigation to individual station detail pages

### 2. Station Detail

Per-station detail page with historical charts and the latest readings.

- Time-series charts for East, North, Up displacement (mm)
- Daily horizontal velocity (mm/day)
- Anomaly detection based on z-score
- Sensor status overview (GNSS, AWS, tiltmeter, soil moisture, crackmeter)
- Station metadata: WGS84 coordinates, elevation, commissioning date

### 3. AI Summary

`/ai-summary` (`/multisource` redirects to it). Weather risk first, ground movement beside it.

- **Today's briefing.** Calculated by the report job: a headline count, the three sites to watch (level, then forecast rain) and the sites whose level changed since yesterday.
- **Network summary.** One or two sentences written by AI (Groq) from the weather figures of one report: level, rain past 24 h and the 24/48/72 h forecast per site. GNSS is not part of it. An automatic check rejects numbers that are not in the figures and wording about thresholds, causes, advice or safety; after two rejections no text is shown. It cannot prove a number is attached to the right site, so the page labels it as AI-written. The page shows the newest text of the last eight reports with its build time, or the reason there is none.
- **Weather risk now** for the chosen site, with the model score on a Low / Medium / High bar and the model inputs for today. Selangor and Pahang carry a note that the model was trained on Cameron Highlands data.
- **Outlook** for today and the next 4 days.
- **Ground movement.** Recorded horizontal velocity for the last 30 records, with a note when the records are not current. No projection and no threshold lines. Sites without data say *Awaiting live GNSS data*.
- **All sites**, highest level first.

The page never calls the AI itself: the text is written by the scheduled report job (section 7).

### 4. Scenario Simulator

A training and education tool to simulate different slope conditions.

| Scenario | Description | H-Velocity | Risk Score |
|---|---|---|---|
| NORMAL | Stable slope, no significant movement | ~0.3 mm/day | ~5/100 |
| WARNING | Post-rainfall creep, elevated pore pressure | ~2.4 mm/day | ~52/100 |
| CRITICAL | Rapid displacement, slope failure in progress | ~15.8 mm/day | ~95/100 |

The simulator sends data to the ML backend and displays the resulting verdict, narrative, and recommended actions dynamically.

### 5. Alerts & Logs

Alert management system with a full audit trail.

- Real-time alert feed across all stations
- Filter by severity (CRITICAL / WARNING / WATCH / NORMAL), station, and status
- Alert actions: Acknowledge, Escalate, Dispatch
- Audit trail — records who did what and when
- Export logs to CSV

### 6. Weekly Report

On the Reports page (`/report`) this is the **Weekly** tab (`/report?tab=weekly`). The **Daily** tab (the default) is described in section 7. The Weekly tab is a fixed 7-day recap, with Print / Save PDF.

- **Summary.** Headline for today, highest level reached this week, alerts raised and the station with the most, and "From N of 7 daily snapshots". An AI-written summary sits below it (weather only; an automatic check rejects numbers it was not given).
- **Risk history.** Station × the last 7 dates (ending today): the weather risk level in the newest report saved on each day. **No report** means no snapshot was saved that day; it is never shown as low. A level that could not be computed shows `unavailable`.
- **Rain, last 7 complete days.** Open-Meteo model data with the 7 days before for comparison. This does not depend on saved reports.
- **Data health.** Per station: days the weather feed was OK, missing weather hours, alerts raised, and the GNSS feed status. Counted over the days that have a saved report.
- **Outlook, today and the next 4 days.** Live, from the risk model (with the rain rule as backup). A forecast, not history.
- **Ground movement.** GNSS records, shown separately and never combined with the weather risk. Sites without GNSS data say "Awaiting live GNSS data".

The history comes from the daily snapshots (section 7), so it fills up one day at a time after the daily job starts. If the history cannot be loaded, the rest of the page still shows.

---

### 7. Daily Report

A report for every site, built from the live weather and the GNSS feed status. It lists, per site: weather feed status and the time of the latest data (Malaysia time), GNSS feed status, current readings, the weather risk now, rain forecast for the next 24, 48 and 72 hours with a level for each, alerts, and hours of missing data.

- **Feed status.** Weather: `OK`, `STALE` (data older than 120 minutes) or `OFFLINE` (fetch failed). GNSS: `OK`, `STALE` (no reading for more than 7 days), `OFFLINE` (more than 30 days) or `AWAITING` (no reading yet). These thresholds are assumptions; they are constants at the top of `frontend/lib/dailyReport.ts`.
- **Not known is never zero.** A forecast window with too little data, a failed fetch or a missing risk level prints `unavailable`, never `0 mm` or `LOW`.
- **GNSS stays separate.** Weather risk is the verdict; GNSS never changes it. Stale GNSS feeds are summarised in one line, not as one alert per site; a GNSS anomaly alert needs a recent reading.
- **Saved every 3 hours.** `.github/workflows/daily-report.yml` calls the run endpoint every 3 hours from 02:30 Malaysia time (GitHub repository secret `CRON_SECRET`, optional variable `APP_URL`; GitHub pauses schedules after 60 days without repository activity). Each run also writes the AI summary (needs `GROQ_API_KEY`); it has at most 15 s and never stops the report from being saved. As a backup, `frontend/vercel.json` makes Vercel Cron call `GET /api/daily-report/run` at 00:30 UTC (08:30 Malaysia time). That is just after the free weather service resets its daily request limit (00:00 UTC), so the run starts with a fresh allowance. The call is checked with `Authorization: Bearer <CRON_SECRET>`; Vercel adds that header itself when `CRON_SECRET` is set in the project. The report is stored as one snapshot per Malaysia date and hour (id `YYYY-MM-DDTHH`, e.g. `2026-12-18T08`); running again in the same hour overwrites it. Snapshots are kept, so earlier days stay available.
- **Where snapshots are stored.** On Vercel: a Blob store (`BLOB_READ_WRITE_TOKEN`, set automatically when a Blob store is connected to the project; create it as a **Public** store). Without that token on Vercel the run answers 500 with a message instead of pretending to save. On your own machine, with no token: files in `frontend/reports/daily/<id>.json`.
- **Manual or extra runs.** `frontend/scripts/daily-report.sh` calls the same endpoint (`CRON_SECRET`, optional `APP_URL`). A free external scheduler (GitHub Actions, cron-job.org) can call it with the same header to add more snapshots per day.

**Deploy checklist (Vercel):**
1. In the project's Storage tab, create a **Public** Blob store and connect it to the project, so `BLOB_READ_WRITE_TOKEN` exists.
2. Add `CRON_SECRET` (a long random string) under Environment Variables.
3. Check that the project's Root Directory is `frontend` (so `vercel.json` is used), and that the Hobby plan still allows one daily cron and a 60 second function.
4. Redeploy, then run it once by hand: `curl -H "Authorization: Bearer <CRON_SECRET>" https://<site>/api/daily-report/run`. Expect `{"ok":true,"id":"...","date":"..."}`.
5. After the first night, look at the Cron Jobs page in Vercel to confirm the 08:30 run happened.

Nothing is emailed.

**Daily tab (Reports page).** It shows only stored snapshots, never a live build, so every number has a "Built HH:mm MYT" time.
- Opens on the newest snapshot. If today's has not been built yet (before about 08:30), a notice says so and the latest earlier day is shown.
- The Report day picker moves to earlier or later days; an hour chooser appears only when a day has more than one snapshot.
- Top: summary strip (sites by region, weather and GNSS feed counts, alert count, missing weather hours), then alerts, then the sites table.
- The sites table has one row per site: feed status and time of the latest data, latest readings, the +24 h, +48 h and +72 h rain forecast with a level, and gap hours. Filter by region. Select the arrow on a row to see that site's hourly chart (rain bars and temperature line, past 24 h and next 72 h, with a marker where the forecast starts).
- Reports saved before the hourly series existed still open; their hourly view says "Hourly data not stored for this report".
- Download: **Print / Save PDF**, named `Daily-Report-<date>-<hour>h`. (A Markdown version of any stored report is still available from the API: `/api/daily-report/snapshots/<id>?format=md`.)

---

## System Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     GNSS Receiver                       │
│           (Cameron Highlands — 5 stations)              │
└───────────────────────┬─────────────────────────────────┘
                        │ Raw signal (RTCM / RINEX / NMEA)
                        ▼
┌─────────────────────────────────────────────────────────┐
│              Sensor Processing Node                     │
│   Computes E, N, U displacement → POST /api/ingest      │
└───────────────────────┬─────────────────────────────────┘
                        │
            ┌───────────▼──────────────┐
            │   Next.js Frontend       │
            │   /api/ingest  ← receive │
            │   /api/live/[id] ← read  │
            │   /api/stations          │
            │   /api/weather-risk ──────┼──────► FastAPI model service
            │   /api/report/[id]       │        POST /weather-risk
            │                          │        ← level, score per day
            │   /api/simulate          │
            └──────────────────────────┘
```

**Operating modes:**
- **CSV / Demo mode** — data is read from CSV files in `public/data/` (current default)
- **Live mode** — data is received from real sensors via POST to `/api/ingest`

---

## Station Network

| ID | Name | Location | Lat | Lon | Elevation |
|---|---|---|---|---|---|
| BAKO | Ringlet | Ringlet, Cameron Highlands | 4.41796 | 101.38679 | 1129 m |
| CUSV | Tanah Rata | Tanah Rata, Cameron Highlands | 4.46627 | 101.38606 | 1426 m |
| MYVA | Brinchang | Brinchang, Cameron Highlands | 4.4927 | 101.3842 | 1537 m |
| SAMP | Hulu Kinta | Hulu Kinta, Cameron Highlands | 4.58783 | 101.345 | 1298 m |
| RTTR | Ringlet–Tanah Rata | Ringlet–Tanah Rata, Cameron Highlands | 4.44472 | 101.38264 | 1133 m |
| FT01 | FT 1 Jalan Templer - Rawang | Rawang, Selangor | 3.3188176 | 101.5980723 | 188 m |
| FT29 | FT 29 Jalan Cyber Jaya - Putrajaya | Putrajaya, Selangor | 2.95012879113161 | 101.658810986682 | 45 m |
| FT31 | FT 31 Bangi Avenue | Bangi Avenue, Selangor | 2.8989036 | 101.7953715 | 52 m |
| FT55A | FT 55 Batang Kali - Jalan Kuala Kubu | Batang Kali, Selangor | 3.4333 (approximate) | 101.6333 (approximate) | 70 m |
| FT55B | FT 55 Jalan Kuala Kubu - Gap | Kuala Kubu Gap, Selangor | 3.5685383 | 101.6969066 | 148 m |
| FT68 | FT 68 Jalan Gombak - Bentong | Bentong, Selangor | 3.3388821 | 101.7728524 | 521 m |
| SLEM | Sungai Lembing | Sungai Lembing, Kuantan, Pahang | 3.917 (approximate) | 103.033 (approximate) | 32 m |
| PEKN | Pekan | Pekan, Pahang | 3.484 (approximate) | 103.400 (approximate) | 7 m |
| ROMP | Kuala Rompin | Kuala Rompin, Pahang | 2.81 (approximate) | 103.48 (approximate) | 5 m |

**Selangor sites** are planned stations. They work like the Cameron Highlands stations (map, station page, AI summary, alerts, simulation, ingest), with live weather and the weather risk model today. Until their first GNSS reading arrives, every ground-movement panel says *Awaiting live GNSS data*; a missing reading is never shown as a low risk or as 0. The first reading sent to `/api/ingest` switches a site to normal automatically. The FT55A coordinates are a placeholder (none were given) and its name is marked *approx. location* in reports. Slope, geology, river and road are not surveyed for these sites and show *Not surveyed*. The weather risk model was trained on Cameron Highlands data and is not validated for Selangor.

**Pahang sites** (Sungai Lembing, Pekan, Kuala Rompin) were added on 20 Dec 2026 to follow the continuous-rain warning for Kuantan, Pekan and Rompin. They are set up exactly like the Selangor sites (weather today, *Awaiting live GNSS data*). Their coordinates are approximate town points, not surveyed sites. Sungai Lembing is hilly; Pekan and Kuala Rompin are lowland, so the landslide-trained weather risk model is only indicative there, and rain and the 24/48/72 h forecast are the useful figures.

Id, name, coordinates and elevation are defined once in `frontend/lib/stations.ts` (elevation from the Open-Meteo / Copernicus 90 m DEM; replace with surveyed values when available). Thresholds and sensors are in `frontend/lib/sensorConfig.ts`.

**Installed sensors per station:**

| Station | GNSS | AWS | Tiltmeter | Soil Moisture | Crackmeter |
|---|---|---|---|---|---|
| BAKO | ✓ | ✓ | — | — | — |
| CUSV | ✓ | ✓ | — | ✓ | — |
| MYVA | ✓ | — | ✓ | — | — |
| SAMP | ✓ | — | — | — | ✓ |
| RTTR | ✓ | — | — | — | — |
| FT01, FT29, FT31, FT55A, FT55B, FT68, SLEM, PEKN, ROMP | ✓ (planned) | — | — | — | — |

---

## Risk Classification System

### Risk Levels

| Internal Level | UI Label | Color | Horizontal Velocity |
|---|---|---|---|
| LOW | NORMAL | Green `#1FA86A` | < 2 mm/day |
| MEDIUM | WARNING | Orange `#E36A2C` | 2–5 mm/day |
| HIGH | CRITICAL | Red `#D8392C` | > 5 mm/day |

### Thresholds per Station

| Station | H-Vel MEDIUM | H-Vel HIGH | Vert MEDIUM | Vert HIGH |
|---|---|---|---|---|
| BAKO, CUSV, MYVA, RTTR | 2 mm/day | 5 mm/day | 10 mm | 25 mm |
| SAMP | 3 mm/day | 6 mm/day | 15 mm | 30 mm |
| FT01, FT29, FT31, FT55A, FT55B, FT68, SLEM, PEKN, ROMP (default, not tuned) | 2 mm/day | 5 mm/day | 10 mm | 25 mm |

### Risk Score (0–100)

The ML model produces a numeric score from 10 input features:

| Feature | Description |
|---|---|
| `e_mm` | East displacement (mm) |
| `n_mm` | North displacement (mm) |
| `u_mm` | Up / vertical displacement (mm) |
| `sig_e`, `sig_n`, `sig_u` | Standard deviation (noise level) |
| `zscore_e`, `zscore_n`, `zscore_u` | Anomaly z-score per component |
| `h_vel_mmday` | Horizontal velocity (mm/day) |

Score ≥ 60 → HIGH, score ≥ 20 → MEDIUM, score < 20 → LOW.

---

## Tech Stack

### Frontend

| Technology | Version | Purpose |
|---|---|---|
| Next.js | 14.2.5 | Web framework (App Router) |
| React | 18.3.1 | UI library |
| TypeScript | 5.4.5 | Type safety |
| Tailwind CSS | 3.4.4 | Utility-first styling |
| React-Leaflet | 4.2.1 | Interactive map |
| Leaflet.markercluster | 1.5.3 | Map marker clustering |
| Recharts | 2.12.7 | Displacement & prediction charts |
| jsPDF + html2canvas | latest | PDF report export |
| Lucide React | 0.400.0 | Icon set |

### Backend (ML Service)

| Technology | Purpose |
|---|---|
| FastAPI | REST API — `/weather-risk` and `/health` endpoints |
| scikit-learn | Experimental weather risk model, Random Forest (`Model/era5_rf_model.pkl`) |
| joblib | Model serialization (load/save) |
| NumPy / Pandas | Feature preprocessing |
| Uvicorn | ASGI server |

---

## Getting Started

### Frontend

```bash
cd frontend
npm install
npm run dev
# Open http://localhost:3000
```

### Backend ML Service

```bash
cd services/ml
pip install -r requirements.txt
uvicorn server:app --reload --port 8000
# API available at http://localhost:8000
```

### Environment Variables

Create `frontend/.env.local`:

```env
# Authentication key for sensor data ingestion
INGEST_API_KEY=your-secret-key-here

# Model service URL (defaults to http://127.0.0.1:8000)
WEATHER_RF_URL=http://127.0.0.1:8000

# Secret for the daily report job (GET or POST /api/daily-report/run). Without it the endpoint refuses every request.
CRON_SECRET=another-secret-key

# Vercel Blob token for storing daily report snapshots (set automatically on Vercel when a Blob store is connected).
# Leave unset locally: snapshots are then written to frontend/reports/daily/.
BLOB_READ_WRITE_TOKEN=
```

---

## API Reference

### Frontend API (Next.js)

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/stations` | List all stations with latest risk status |
| GET | `/api/live/[id]` | Live data for a specific station |
| POST | `/api/ingest` | Receive sensor data (requires Bearer token) |
| GET | `/api/weather-risk` | Weather risk per station (model, with a rain rule as backup) |
| GET | `/api/station/[id]` | Historical detail for a station |
| GET | `/api/report/[id]` | Data for the weekly report (rain, outlook, ground movement, AI summary) |
| GET | `/api/daily-report` | Daily report for all sites as JSON; add `?format=md` for Markdown |
| GET | `/api/daily-report/summary` | Newest AI summary with its build time, or why there is none |
| GET | `/api/daily-report/snapshots` | Stored report snapshots (id, date, hour), newest first |
| GET | `/api/daily-report/week` | 7-day history (level per site per day, feed health, alerts) built from the stored snapshots |
| GET | `/api/daily-report/snapshots/[id]` | One stored report as JSON; add `?format=md` for Markdown. `id` looks like `2026-12-18T07` |
| GET, POST | `/api/daily-report/run` | Build and store a report snapshot (requires `Authorization: Bearer <CRON_SECRET>`) |
| POST | `/api/simulate` | Simulate a risk scenario |

### Backend ML API (FastAPI)

**POST `/weather-risk`**

Hourly series in local time (Asia/Kuala_Lumpur), about 8 past days plus the forecast. All series must have the same length.

Request body (shortened):
```json
{
  "times": ["2026-11-20T00:00"],
  "rain": [0.4],
  "temp": [18.9],
  "rh": [93],
  "soil": [0.48],
  "target_dates": ["2026-11-27"]
}
```

Response (shortened, example values). A day without enough data returns `"ok": false`. The score is a relative index, not a probability.
```json
{
  "days": [{ "date": "2026-11-27", "ok": true, "level": "MEDIUM", "score": 0.31, "rain_day": 8.2, "features": {} }],
  "model": "Weather risk model (experimental)"
}
```

**GET `/health`** — Health check: `{ "ok": true }`

---

## Live Sensor Integration

The system currently runs in **CSV / demo mode**. To connect real GNSS sensors, refer to the full guide in [SENSOR_INTEGRATION.md](SENSOR_INTEGRATION.md).

Summary of steps:
1. Set `INGEST_API_KEY` in `.env.local`
2. Change `DATA_SOURCE` in `frontend/lib/dataAdapter.ts` from `'csv'` to `'live'`
3. Configure your sensor server to POST to `/api/ingest`
4. Update hardware metadata in `frontend/lib/sensorConfig.ts`

**Sensor payload format:**
```json
{
  "station_id": "BAKO",
  "timestamp": "2025-05-06T10:00:00Z",
  "east_mm": 12.4,
  "north_mm": -3.1,
  "up_mm": 2.8,
  "h_vel_mmday": 1.2,
  "snr": 42,
  "pdop": 1.4,
  "num_sats": 12
}
```

Supported protocols: **HTTP/REST**, **MQTT**, **NTRIP**, **Serial**, **FTP**.

---

*MyLandslide — Intelligent Landslide Alert and Notification Decision Support System*
