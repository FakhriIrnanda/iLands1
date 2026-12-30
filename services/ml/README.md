---
title: iLands Backend
emoji: ⛰️
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
---

FastAPI backend for iLands: `/rain-level` (the 2-hourly rain risk model on the dashboard) and `/health`.

| File | Use |
|---|---|
| `server.py` | The API |
| `rain_level.py` | Works out the level |
| `Model/ecmwf_rain_3h.json` | The model in use (ECMWF data) |
| Other files in `Model/` | Earlier models, kept for reference. Nothing loads them |

Tests: `python -m unittest test_rain_level`
