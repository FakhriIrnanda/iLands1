/**
 * MyLandslide Sensor Configuration
 * ============================
 * Alert thresholds, elevation and sensor hardware per station.
 * Station id / name / coordinates are defined once in lib/stations.ts.
 * Edit this file when:
 *   - Adding a new GNSS station
 *   - Changing risk thresholds for a site
 *   - Updating coordinates after re-survey
 *   - Adding AWS / tilt / soil sensors to a site
 */

import { STATION_LIST } from './stations'

// name / location / lat / lon / elevation come from lib/stations.ts so they can never drift apart
const stationBase = (id: string) => {
  const s = STATION_LIST.find(x => x.id === id)!
  return { name: s.name, location: s.location, lat: s.lat, lon: s.lon, elevation: s.elevation }
}

export interface StationConfig {
  id          : string          // Must match CSV filename prefix and sensor ID
  name        : string          // Display name (plain language, §8 terminology)
  location    : string          // Sub-location description
  lat         : number          // WGS84 latitude
  lon         : number          // WGS84 longitude
  elevation   : number          // Antenna elevation (m above MSL)
  established : string | null   // ISO date when station was commissioned; null = planned, not commissioned yet

  thresholds: {
    // Horizontal velocity thresholds (mm/day) — drives MEDIUM / HIGH risk
    medium      : number        // Default: 2 mm/day
    high        : number        // Default: 5 mm/day

    // Vertical displacement thresholds (mm total)
    vertMedium  : number        // Default: 10 mm
    vertHigh    : number        // Default: 25 mm

    // Anomaly — z-score threshold
    zScore      : number        // Default: 2.5
  }

  sensors: {
    gnss        : boolean       // Always true for GNSS stations
    aws         : boolean       // Automatic Weather Station (rainfall)
    tilt        : boolean       // Tiltmeter
    soilMoisture: boolean       // Soil moisture sensor
    crackmeter  : boolean       // Crackmeter / extensometer
  }

  // Sensor hardware info (fill when known)
  hardware?: {
    receiver    : string        // e.g. 'Trimble NetR9', 'u-blox ZED-F9P'
    antenna     : string        // e.g. 'TRM59800.00 SCIS'
    firmware    : string        // Receiver firmware version
  }

  // Connection info (fill when going live)
  connection?: {
    protocol    : 'ntrip' | 'http' | 'mqtt' | 'serial' | 'ftp'
    host?       : string        // IP or hostname of sensor server
    port?       : number
    mountpoint? : string        // For NTRIP
    topic?      : string        // For MQTT
    endpoint?   : string        // For HTTP
    pollInterval: number        // Seconds between polls (0 = push/stream)
  }
}

// ─── Station Definitions ─────────────────────────────────────────────────────
// Cameron Highlands GNSS Network — 5 monitoring stations, plus 6 planned Selangor and 3 planned Pahang stations (see plannedGnss below)
// Coordinates and names — update with actual survey values when available
// A planned station: GNSS only, default thresholds, not commissioned yet. It is accepted by /api/ingest from day one,
// so its first live reading is all that is needed for it to show ground movement. Edit an entry here once its
// sensors, thresholds or commissioning date are known.
const plannedGnss = (id: string): StationConfig => ({
  id,
  ...stationBase(id),
  established : null,
  thresholds  : { medium: 2, high: 5, vertMedium: 10, vertHigh: 25, zScore: 2.5 },
  sensors     : { gnss: true, aws: false, tilt: false, soilMoisture: false, crackmeter: false },
  hardware    : { receiver: 'TBD', antenna: 'TBD', firmware: 'TBD' },
  connection  : { protocol: 'http', pollInterval: 300 },
})

export const STATIONS: StationConfig[] = [
  {
    id          : 'BAKO',
    ...stationBase('BAKO'),
    established : '2023-01-15',
    thresholds  : { medium: 2, high: 5, vertMedium: 10, vertHigh: 25, zScore: 2.5 },
    sensors     : { gnss: true, aws: true, tilt: false, soilMoisture: false, crackmeter: false },
    hardware    : { receiver: 'TBD', antenna: 'TBD', firmware: 'TBD' },
    connection  : { protocol: 'http', pollInterval: 300 },   // 5 min
  },
  {
    id          : 'CUSV',
    ...stationBase('CUSV'),
    established : '2023-01-15',
    thresholds  : { medium: 2, high: 5, vertMedium: 10, vertHigh: 25, zScore: 2.5 },
    sensors     : { gnss: true, aws: true, tilt: false, soilMoisture: true, crackmeter: false },
    hardware    : { receiver: 'TBD', antenna: 'TBD', firmware: 'TBD' },
    connection  : { protocol: 'http', pollInterval: 300 },
  },
  {
    id          : 'MYVA',
    ...stationBase('MYVA'),
    established : '2023-02-01',
    thresholds  : { medium: 2, high: 5, vertMedium: 10, vertHigh: 25, zScore: 2.5 },
    sensors     : { gnss: true, aws: false, tilt: true, soilMoisture: false, crackmeter: false },
    hardware    : { receiver: 'TBD', antenna: 'TBD', firmware: 'TBD' },
    connection  : { protocol: 'http', pollInterval: 300 },
  },
  {
    id          : 'SAMP',
    ...stationBase('SAMP'),
    established : '2023-03-01',
    thresholds  : { medium: 3, high: 6, vertMedium: 15, vertHigh: 30, zScore: 3.0 },
    sensors     : { gnss: true, aws: false, tilt: false, soilMoisture: false, crackmeter: true },
    hardware    : { receiver: 'TBD', antenna: 'TBD', firmware: 'TBD' },
    connection  : { protocol: 'http', pollInterval: 300 },
  },
  {
    id          : 'RTTR',
    ...stationBase('RTTR'),
    established : '2026-11-24',
    thresholds  : { medium: 2, high: 5, vertMedium: 10, vertHigh: 25, zScore: 2.5 },
    sensors     : { gnss: true, aws: false, tilt: false, soilMoisture: false, crackmeter: false },
    hardware    : { receiver: 'TBD', antenna: 'TBD', firmware: 'TBD' },
    connection  : { protocol: 'http', pollInterval: 300 },
  },
  // Selangor (planned)
  ...['FT01', 'FT29', 'FT31', 'FT55A', 'FT55B', 'FT68'].map(plannedGnss),
  // Pahang (planned, added for the Dec 2026 rain warning)
  ...['SLEM', 'PEKN', 'ROMP'].map(plannedGnss),
]

// Quick lookup by ID
export const STATION_MAP = Object.fromEntries(STATIONS.map(s => [s.id, s]))

// All station IDs
export const STATION_IDS = STATIONS.map(s => s.id)