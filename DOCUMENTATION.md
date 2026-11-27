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

MyLandslide continuously monitors ground displacement at 6 GNSS stations in Cameron Highlands. Data is processed into a risk score using a trained ML regression model, then presented through an interactive dashboard that allows operators to understand field conditions without needing to interpret raw GNSS data.

**Target users:** Geotechnical monitoring teams, regional disaster management authority (NADMA), and field operators.

---

## Key Features

### 1. Command Center — Interactive Map

The main page displays a Leaflet map with markers for each station. Risk status is conveyed visually through marker color and a pulsing animation for active critical conditions. A side panel shows the latest data summary for each station.

- Real-time map with auto-refresh every 5 seconds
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

### 3. AI Analysis

Trend view of station movement data. No AI model is used on this page; it is due to be redesigned.

- **Current Risk Class** — level and score from the shared live (demo) readings
- **Prediction Horizon** — demo projection of the current score for the next 6h, 12h, 24h, and 48h (not a model forecast)
- **30-Day Regression** — movement trend (slope, R², peak score) with a rule-based text summary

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

Automatically generates a weekly monitoring report in PDF format.

- Network-wide condition summary for the week
- Per-station data table
- Displacement trend charts
- Direct PDF export using jsPDF + html2canvas

---

## System Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     GNSS Receiver                       │
│           (Cameron Highlands — 6 stations)              │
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
            │   /api/multisource       │
            │   /api/predict            │
            │   /api/weather-risk ──────┼──────► FastAPI model service
            │   /api/report/[id]       │        POST /weather-risk
            │   /api/insight/[id]      │        ← level, score per day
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
| NTUS | Kuala Terla | Kuala Terla, Cameron Highlands | 4.54 | 101.39 | 1638 m |
| SAMP | Hulu Kinta | Hulu Kinta, Cameron Highlands | 4.58783 | 101.345 | 1298 m |
| RTTR | Ringlet–Tanah Rata | Ringlet–Tanah Rata, Cameron Highlands | 4.44472 | 101.38264 | 1133 m |

Id, name, coordinates and elevation are defined once in `frontend/lib/stations.ts` (elevation from the Open-Meteo / Copernicus 90 m DEM; replace with surveyed values when available). Thresholds and sensors are in `frontend/lib/sensorConfig.ts`.

**Installed sensors per station:**

| Station | GNSS | AWS | Tiltmeter | Soil Moisture | Crackmeter |
|---|---|---|---|---|---|
| BAKO | ✓ | ✓ | — | — | — |
| CUSV | ✓ | ✓ | — | ✓ | — |
| MYVA | ✓ | — | ✓ | — | — |
| NTUS | ✓ | ✓ | ✓ | ✓ | — |
| SAMP | ✓ | — | — | — | ✓ |
| RTTR | ✓ | — | — | — | — |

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
| NTUS | 1.5 mm/day | 4 mm/day | 8 mm | 20 mm |
| SAMP | 3 mm/day | 6 mm/day | 15 mm | 30 mm |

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
```

---

## API Reference

### Frontend API (Next.js)

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/stations` | List all stations with latest risk status |
| GET | `/api/live/[id]` | Live data for a specific station |
| POST | `/api/ingest` | Receive sensor data (requires Bearer token) |
| GET | `/api/multisource` | Aggregated data for all stations |
| GET | `/api/predict?id=[id]&days=30` | 30-day prediction for a station |
| GET | `/api/weather-risk` | Weather risk per station (model, with a rain rule as backup) |
| GET | `/api/station/[id]` | Historical detail for a station |
| GET | `/api/report/[id]` | Data for the weekly report |
| POST | `/api/simulate` | Simulate a risk scenario |
| GET | `/api/insight/[id]` | Latest AI insight for a station |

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
