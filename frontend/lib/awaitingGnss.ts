import type { StationDef } from './stations'

// A station with no ground movement reading yet (planned, or waiting for its first live reading).
// These payloads say so explicitly. They never carry a risk level or a score: missing GNSS data is not "LOW".
// Whether a station is awaiting is decided only by the absence of data, so its first reading flips it to normal.

/** What GET /api/live/[id] returns for a known station that has no reading. */
export function awaitingLivePayload(def: StationDef, dataSource: 'csv' | 'live') {
  return {
    station: def.id,
    name: def.name,
    location: def.location,
    online: false as const,
    awaitingGnss: true as const,
    dataSource,
    staleness: null,
    current: null,
    engineering: {},
    timestamp: null,
    phase: null,
  }
}

/** Same shape as StationMeta (lib/parseCSV.ts) but with nothing measured yet. */
export function awaitingStationMeta(def: StationDef) {
  return {
    id: def.id,
    name: def.name,
    location: def.location,
    lat: def.lat,
    lon: def.lon,
    riskLevel: null,
    riskScore: null,
    latestDate: null,
    totalRecords: 0 as const,
    latestE: null,
    latestN: null,
    latestU: null,
    latestHVel: null,
    anomalyToday: false as const,
  }
}
