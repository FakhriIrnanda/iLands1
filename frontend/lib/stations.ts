/**
 * Station list — the ONE place where station id, name and coordinates are written.
 * Everything else (map, weather, risk model, sensor config, panels, slope table) reads from here.
 *
 * To add a station: add one entry below. If it already has ground movement records, put them in public/data/<ID>_processed.csv;
 * a station with no records yet (planned, or waiting for its first live reading) shows "Awaiting live GNSS data".
 * Then run `python3 scripts/fetch_terrain.py` from frontend/ to draw its terrain.
 * To rename or move a station: edit its entry. Nothing else needs to change.
 *
 * No Node-only imports here, so it is safe to use from both server code and client components.
 */

export interface SlopeHazard { slope: number; ndvi: number; geology: string; road: string; river: string }

export type Region = 'Cameron Highlands' | 'Selangor' | 'Pahang'

export interface StationDef {
  id: string                // matches the CSV filename prefix: public/data/<id>_processed.csv
  region: Region            // the area this station belongs to
  name: string              // display name
  place: string             // short place label used in small panels
  location: string          // full location text
  lat: number               // WGS84
  lon: number               // WGS84
  elevation: number         // m above sea level: Open-Meteo / Copernicus DEM (90 m) at the coordinate; replace with a surveyed value when available
  approxCoords?: true       // the coordinates are a placeholder (none were given); remove when the real ones are known
  jps?: string              // JPS rainfall gauge for what already fell (lib/jpsRain.ts): the nearest one that reads reliably, not always the nearest
  hazard?: SlopeHazard      // static slope attributes used by the multi-source analysis; absent = not surveyed yet
}

export const STATION_LIST: StationDef[] = [
  { id: 'RNGT', region: 'Cameron Highlands', jps: '_CCHG0016', name: 'Ringlet',            place: 'Ringlet',            location: 'Ringlet, Cameron Highlands',
    lat: 4.41796, lon: 101.38679, elevation: 1129, hazard: { slope: 28, ndvi: 0.62, geology: 'Granite',     road: 'Present', river: 'Nearby 200m' } },
  { id: 'TNRT', region: 'Cameron Highlands', jps: '_CCHG0016', name: 'Tanah Rata',         place: 'Tanah Rata',         location: 'Tanah Rata, Cameron Highlands',
    lat: 4.46627, lon: 101.38606, elevation: 1426, hazard: { slope: 22, ndvi: 0.71, geology: 'Sedimentary', road: 'Present', river: 'None' } },
  { id: 'BRCH', region: 'Cameron Highlands', jps: '_CCHG0017', name: 'Brinchang',          place: 'Brinchang',          location: 'Brinchang, Cameron Highlands',
    // Brinchang town centre. Slope is read from the 90 m elevation model at this point; slopes within 300 m reach about 21°.
    lat: 4.49121, lon: 101.38859, elevation: 1499, hazard: { slope: 4,  ndvi: 0.58, geology: 'Granite',     road: 'Present', river: 'Nearby 350m' } },
  { id: 'HKNT', region: 'Cameron Highlands', jps: '27528', name: 'Hulu Kinta',         place: 'Hulu Kinta',         location: 'Hulu Kinta, Cameron Highlands',
    lat: 4.58783, lon: 101.345, elevation: 1298,   hazard: { slope: 42, ndvi: 0.49, geology: 'Ultramafic',  road: 'None',    river: 'Nearby 500m' } },
  { id: 'RLTR', region: 'Cameron Highlands', jps: '_CCHG0016', name: 'Ringlet–Tanah Rata', place: 'Ringlet–Tanah Rata', location: 'Ringlet–Tanah Rata, Cameron Highlands',
    lat: 4.44472, lon: 101.38264, elevation: 1133, hazard: { slope: 28, ndvi: 0.62, geology: 'Granite',     road: 'Present', river: 'Nearby 200m' } },
  { id: 'FT01',  region: 'Selangor', jps: '27851', name: 'FT 1 Jalan Templer - Rawang',          place: 'Rawang',         location: 'Rawang, Selangor',
    lat: 3.3188176,         lon: 101.5980723,       elevation: 188 },
  { id: 'FT29',  region: 'Selangor', jps: '27777', name: 'FT 29 Jalan Cyber Jaya - Putrajaya',   place: 'Putrajaya',      location: 'Putrajaya, Selangor',
    lat: 2.95012879113161,  lon: 101.658810986682,  elevation: 45 },
  { id: 'FT31',  region: 'Selangor', jps: '27570', name: 'FT 31 Bangi Avenue',                   place: 'Bangi Avenue',   location: 'Bangi Avenue, Selangor',
    lat: 2.8989036,         lon: 101.7953715,       elevation: 52 },
  { id: 'FT55A', region: 'Selangor', jps: '3416001_', name: 'FT 55 Batang Kali - Jalan Kuala Kubu', place: 'Batang Kali',    location: 'Batang Kali, Selangor',
    lat: 3.4333,            lon: 101.6333,          elevation: 70, approxCoords: true },
  { id: 'FT55B', region: 'Selangor', jps: '28387', name: 'FT 55 Jalan Kuala Kubu - Gap',         place: 'Kuala Kubu Gap', location: 'Kuala Kubu Gap, Selangor',
    lat: 3.5685383,         lon: 101.6969066,       elevation: 148 },
  { id: 'FT68',  region: 'Selangor', jps: '26521', name: 'FT 68 Jalan Gombak - Bentong',         place: 'Bentong',        location: 'Bentong, Selangor',
    lat: 3.3388821,         lon: 101.7728524,       elevation: 521 },
  // Pahang: added to follow the 18 Dec 2026 continuous-rain warning. Coordinates are
  // approximate town points, not surveyed sites. Sungai Lembing is hilly; Pekan and Kuala Rompin are lowland.
  { id: 'SLEM',  region: 'Pahang', jps: '27474', name: 'Sungai Lembing', place: 'Sungai Lembing', location: 'Sungai Lembing, Kuantan, Pahang',
    lat: 3.917,             lon: 103.033,           elevation: 32, approxCoords: true },
  { id: 'ROMP',  region: 'Pahang', jps: '28070', name: 'Kuala Rompin',   place: 'Kuala Rompin',   location: 'Kuala Rompin, Pahang',
    lat: 2.81,              lon: 103.48,            elevation: 5,  approxCoords: true },
  { id: 'PEKN',  region: 'Pahang', jps: '27471', name: 'Pekan',          place: 'Pekan',          location: 'Pekan, Pahang',
    lat: 3.4836,            lon: 103.3996,          elevation: 11, approxCoords: true },
]

export const STATION_IDS: string[] = STATION_LIST.map(s => s.id)

export const STATION_COORDS: Record<string, { lat: number; lon: number; name: string; location: string }> =
  Object.fromEntries(STATION_LIST.map(s => [s.id, { lat: s.lat, lon: s.lon, name: s.name, location: s.location }]))

// Codes used before 24 Dec 2026. Reports saved before then still carry them.
const OLD_IDS: Record<string, string> = { BAKO: 'RNGT', CUSV: 'TNRT', MYVA: 'BRCH', SAMP: 'HKNT', RTTR: 'RLTR' }
export const currentStationId = (id: string): string => OLD_IDS[id] ?? id

/** A saved report as read from storage, with any old station code replaced by the current one. */
export const withCurrentIds = <T extends { sites?: { id: string }[] }>(r: T): T =>
  r.sites ? { ...r, sites: r.sites.map(s => ({ ...s, id: currentStationId(s.id) })) } : r

export function stationDef(id: string): StationDef | undefined {
  return STATION_LIST.find(s => s.id === id)
}
