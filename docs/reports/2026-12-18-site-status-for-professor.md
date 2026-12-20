Subject: MyLandslide dashboard: status of the 11 sites (18 Dec 2026)

Dear Professor,

Short answer: all 11 sites are on the dashboard (5 in Cameron Highlands, 6 in Selangor) and all 11 receive weather data. None of the 11 is currently sending live ground-movement (GNSS) data.

Latest check: 18 Dec 2026, 12:44 Malaysia time.

| Region | Site | Latitude (N) | Longitude (E) | Weather feed (latest data, MYT) | GNSS ground feed | Flag |
|---|---|---|---|---|---|---|
| Cameron Highlands | Ringlet | 4.41796 | 101.38679 | OK, 18 Dec 12:44 | Not connected yet | Awaiting GNSS |
| Cameron Highlands | Tanah Rata | 4.46627 | 101.38606 | OK, 18 Dec 12:44 | Not connected yet | Awaiting GNSS |
| Cameron Highlands | Brinchang | 4.49270 | 101.38420 | OK, 18 Dec 12:44 | Not connected yet | Awaiting GNSS |
| Cameron Highlands | Hulu Kinta | 4.58783 | 101.34500 | OK, 18 Dec 12:44 | Not connected yet | Awaiting GNSS |
| Cameron Highlands | Ringlet–Tanah Rata | 4.44472 | 101.38264 | OK, 18 Dec 12:44 | Not connected yet | Awaiting GNSS |
| Selangor | FT 1 Jalan Templer - Rawang | 3.31882 | 101.59807 | OK, 18 Dec 12:44 | Not connected yet | Awaiting GNSS |
| Selangor | FT 29 Jalan Cyber Jaya - Putrajaya | 2.95013 | 101.65881 | OK, 18 Dec 12:44 | Not connected yet | Awaiting GNSS |
| Selangor | FT 31 Bangi Avenue | 2.89890 | 101.79537 | OK, 18 Dec 12:44 | Not connected yet | Awaiting GNSS |
| Selangor | FT 55 Batang Kali - Jalan Kuala Kubu | 3.43330 (approx.) | 101.63330 (approx.) | OK, 18 Dec 12:44 | Not connected yet | Awaiting GNSS |
| Selangor | FT 55 Jalan Kuala Kubu - Gap | 3.56854 | 101.69691 | OK, 18 Dec 12:44 | Not connected yet | Awaiting GNSS |
| Selangor | FT 68 Jalan Gombak - Bentong | 3.33888 | 101.77285 | OK, 18 Dec 12:44 | Not connected yet | Awaiting GNSS |

Notes

- Weather feed: forecast-model data from Open-Meteo for each site's coordinates (not rain gauges). Nothing is stale: the 12:44 update succeeded for all 11 sites.
- GNSS feed: no live ground-movement (GNSS) feed is connected to any of the 11 sites yet. The dashboard shows "Awaiting live GNSS data" for them, not a risk level. The Cameron Highlands entries still hold an old demonstration dataset, which is not live data.
- Coordinates: decimal degrees, as used by the dashboard (the point where weather is requested). FT 55 Batang Kali - Jalan Kuala Kubu is approximate because no coordinates were given.
- Weather service limit: after 12:44 the free weather service reached its daily request limit, so a refresh later the same day shows weather as unavailable until it resets (about 08:00 Malaysia time the next day). The dashboard shows "unavailable" in that case; it does not guess.
- Next step: an automatic daily report (site status, latest readings, 24/48/72-hour forecasts, alerts and data gaps) is being set up.

## Method: data sources and the weather risk model

### 1. Weather data

- Source: the Open-Meteo forecast API, one request per site at the coordinates above. Hourly values: temperature, relative humidity, precipitation, wind speed and direction, visibility and soil moisture (0–7 cm). Each request covers the past 8 days and the next 7 days.
- These are weather-model values for a grid cell of roughly 10–25 km, not measurements at the site. Sites a few kilometres apart can therefore show very similar values.
- Each site is refreshed at most every 30 minutes. All times are Malaysia time (UTC+8).

### 2. Weather risk model (level for today and the next 4 days)

- Type: Random Forest classifier (300 trees, maximum depth 4, at least 30 samples per leaf, balanced class weights).
- Inputs (6): rain over 1, 3 and 7 days, soil moisture averaged over 7 days, temperature and relative humidity. Daily values come from the hourly data. Each day takes the larger rain and soil value, and the average temperature and humidity, of that day and the day before, because landslide dates in reports can be off by a day.
- Training data: ERA5 reanalysis weather (through the Open-Meteo archive) for Cameron Highlands, 1 Jan 2008 to 27 Oct 2026: 6,727 days with 26 recorded landslide events.
- Output: a score from 0 to 1 that ranks days by relative risk (it is not a probability). Levels follow an alarm budget: High = score of 0.41 or more (the top 5% of days), Medium = 0.22 or more (the top 15%), otherwise Low.
- Test: forward chaining (train on earlier years, test on the following year), AUC 0.72.

### 3. Backup rule and the 24/48/72-hour forecast levels

- If the model cannot answer, a simple rain rule is used: 24-hour rain of 20 mm or more is Medium, 50 mm or more is High.
- In the daily report, "level now" comes from the model, while the +24 h, +48 h and +72 h levels use this rain rule on the forecast 24-hour rain totals.

### 4. Limits to keep in mind

- The model is experimental. Its own record notes that it does not beat a simple "1-day rain" baseline, and only 26 events were available for training.
- It was trained on Cameron Highlands data only and has not been validated for the Selangor sites, so their levels are indicative.
- Weather risk is the verdict. Ground movement (GNSS) is shown separately and is not combined with it, because no combining rule has been defined yet.

### 5. Feed status rules

- Weather feed: OK, stale when the data is more than 2 hours old, offline when the download failed. GNSS feed: stale after 7 days without a record, offline after 30 days, awaiting when no record exists yet. These cut-offs are the dashboard's own assumptions.
