import fs from 'fs'
import path from 'path'

export interface GNSSRow {
  station: string
  date: string
  decimal_year: number
  mjd: number
  e_mm: number
  n_mm: number
  u_mm: number
  sig_e: number
  sig_n: number
  sig_u: number
  e_vel_mmday: number | null
  n_vel_mmday: number | null
  u_vel_mmday: number | null
  h_vel_mmday: number | null
  zscore_e: number
  zscore_n: number
  zscore_u: number
  anomaly_e: string
  anomaly_n: string
  anomaly_u: string
  anomaly_any: string
  risk_level: 'LOW' | 'MEDIUM' | 'HIGH'
  risk_score: number
  lat: number
  lon: number
}

export interface StationMeta {
  id: string
  name: string
  location: string
  lat: number
  lon: number
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH'
  riskScore: number
  latestDate: string
  totalRecords: number
  latestE: number
  latestN: number
  latestU: number
  latestHVel: number | null
  anomalyToday: boolean
}

// Station ids and coordinates live in lib/stations.ts (single source). Re-exported so existing imports keep working.
import { STATION_COORDS, STATION_IDS } from './stations'
export { STATION_COORDS, STATION_IDS }

function parseNum(v: string): number | null {
  if (!v || v === '') return null
  const n = parseFloat(v)
  return isNaN(n) ? null : n
}

// No GNSS unit is installed at the listed sites yet: the files in public/data are not real-time and not measured at these
// points. While this is false every station shows "Awaiting live GNSS data". Set it to true only once each file holds
// readings from that site.
const GNSS_RECORDS_ENABLED: boolean = false

export function parseStationCSV(stationId: string): GNSSRow[] {
  if (!GNSS_RECORDS_ENABLED) return []
  const filePath = path.join(process.cwd(), 'public', 'data', `${stationId}_processed.csv`)
  if (!fs.existsSync(filePath)) return []

  const text = fs.readFileSync(filePath, 'utf-8')
  const lines = text.trim().split('\n')
  const rows: GNSSRow[] = []

  for (let i = 1; i < lines.length; i++) {
    const p = lines[i].split(',')
    if (p.length < 24) continue
    rows.push({
      station: p[0],
      date: p[1],
      decimal_year: parseFloat(p[2]),
      mjd: parseInt(p[3]),
      e_mm: parseFloat(p[4]),
      n_mm: parseFloat(p[5]),
      u_mm: parseFloat(p[6]),
      sig_e: parseFloat(p[7]),
      sig_n: parseFloat(p[8]),
      sig_u: parseFloat(p[9]),
      e_vel_mmday: parseNum(p[10]),
      n_vel_mmday: parseNum(p[11]),
      u_vel_mmday: parseNum(p[12]),
      h_vel_mmday: parseNum(p[13]),
      zscore_e: parseFloat(p[14]) || 0,
      zscore_n: parseFloat(p[15]) || 0,
      zscore_u: parseFloat(p[16]) || 0,
      anomaly_e: p[17],
      anomaly_n: p[18],
      anomaly_u: p[19],
      anomaly_any: p[20],
      risk_level: p[21] as 'LOW' | 'MEDIUM' | 'HIGH',
      risk_score: parseFloat(p[22]) || 0,
      lat: parseFloat(p[23]),
      lon: parseFloat(p[24]),
    })
  }
  return rows
}

export function getStationMeta(stationId: string): StationMeta | null {
  const rows = parseStationCSV(stationId)
  if (!rows.length) return null

  const latest = rows[rows.length - 1]
  const coords = STATION_COORDS[stationId]

  return {
    id: stationId,
    name: coords?.name ?? stationId,
    location: coords?.location ?? 'Cameron Highlands',
    lat: coords?.lat ?? latest.lat,
    lon: coords?.lon ?? latest.lon,
    riskLevel: latest.risk_level,
    riskScore: latest.risk_score,
    latestDate: latest.date,
    totalRecords: rows.length,
    latestE: latest.e_mm,
    latestN: latest.n_mm,
    latestU: latest.u_mm,
    latestHVel: latest.h_vel_mmday,
    anomalyToday: latest.anomaly_any === 'YES',
  }
}

