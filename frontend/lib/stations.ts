/**
 * Station list — the ONE place where station id, name and coordinates are written.
 * Everything else (map, weather, risk model, sensor config, panels, slope table) reads from here.
 *
 * To add a station: add one entry below, and put its GNSS file in public/data/<ID>_processed.csv.
 * To rename or move a station: edit its entry. Nothing else needs to change.
 *
 * No Node-only imports here, so it is safe to use from both server code and client components.
 */

export interface SlopeHazard { slope: number; ndvi: number; geology: string; road: string; river: string }

export interface StationDef {
  id: string                // matches the CSV filename prefix: public/data/<id>_processed.csv
  name: string              // display name
  place: string             // short place label used in small panels
  location: string          // full location text
  lat: number               // WGS84
  lon: number               // WGS84
  elevation: number         // m above sea level: Open-Meteo / Copernicus DEM (90 m) at the coordinate; replace with a surveyed value when available
  hazard: SlopeHazard       // static slope attributes used by the multi-source analysis
}

export const STATION_LIST: StationDef[] = [
  { id: 'BAKO', name: 'Ringlet',            place: 'Ringlet',            location: 'Ringlet, Cameron Highlands',
    lat: 4.41796, lon: 101.38679, elevation: 1129, hazard: { slope: 28, ndvi: 0.62, geology: 'Granite',     road: 'Present', river: 'Nearby 200m' } },
  { id: 'CUSV', name: 'Tanah Rata',         place: 'Tanah Rata',         location: 'Tanah Rata, Cameron Highlands',
    lat: 4.46627, lon: 101.38606, elevation: 1426, hazard: { slope: 22, ndvi: 0.71, geology: 'Sedimentary', road: 'Present', river: 'None' } },
  { id: 'MYVA', name: 'Brinchang',          place: 'Brinchang',          location: 'Brinchang, Cameron Highlands',
    lat: 4.4927,  lon: 101.3842, elevation: 1537,  hazard: { slope: 35, ndvi: 0.58, geology: 'Granite',     road: 'Present', river: 'Nearby 350m' } },
  { id: 'NTUS', name: 'Kuala Terla',        place: 'Kuala Terla',        location: 'Kuala Terla, Cameron Highlands',
    lat: 4.54,    lon: 101.39, elevation: 1638,     hazard: { slope: 18, ndvi: 0.74, geology: 'Alluvium',    road: 'Present', river: 'Nearby 100m' } },
  { id: 'SAMP', name: 'Hulu Kinta',         place: 'Hulu Kinta',         location: 'Hulu Kinta, Cameron Highlands',
    lat: 4.58783, lon: 101.345, elevation: 1298,   hazard: { slope: 42, ndvi: 0.49, geology: 'Ultramafic',  road: 'None',    river: 'Nearby 500m' } },
  { id: 'RTTR', name: 'Ringlet–Tanah Rata', place: 'Ringlet–Tanah Rata', location: 'Ringlet–Tanah Rata, Cameron Highlands',
    lat: 4.44472, lon: 101.38264, elevation: 1133, hazard: { slope: 28, ndvi: 0.62, geology: 'Granite',     road: 'Present', river: 'Nearby 200m' } },
]

export const STATION_IDS: string[] = STATION_LIST.map(s => s.id)

export const STATION_COORDS: Record<string, { lat: number; lon: number; name: string; location: string }> =
  Object.fromEntries(STATION_LIST.map(s => [s.id, { lat: s.lat, lon: s.lon, name: s.name, location: s.location }]))

export function stationDef(id: string): StationDef | undefined {
  return STATION_LIST.find(s => s.id === id)
}
