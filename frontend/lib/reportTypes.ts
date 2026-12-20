import type { StationRisk } from './stationRisk'

export interface ReportStation {
  id: string
  name: string
  risk: StationRisk | null                                   // null = no level, never to be read as low
  rain: { date: string; rain: number }[] | null              // daily, oldest first, last entry is today
  movement: { start: string; end: string; avgHVel: number | null; prevAvgHVel: number | null; anomalyDays: number } | null   // null = no ground movement records yet (awaiting live GNSS data)
}

export interface ReportPayload {
  generatedAt: string
  today: string                                              // local date, Asia/Kuala_Lumpur
  movementEnd: string                                        // newest ground movement record date
  stations: ReportStation[]
  narrative: { text: string | null; note: string }           // AI summary, or null with the reason
}
