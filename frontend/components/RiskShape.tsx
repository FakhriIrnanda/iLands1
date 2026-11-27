import type { StationRiskLevel } from '@/lib/stationRisk'

// Shape as well as colour, so risk never depends on colour alone
export function RiskShape({ level }: { level: StationRiskLevel }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      {level === 'HIGH' ? <path d="M8 1 15.5 14.5H.5Z" /> : level === 'MEDIUM' ? <path d="M8 .8 15.2 8 8 15.2.8 8Z" /> : <circle cx="8" cy="8" r="6.5" />}
    </svg>
  )
}
