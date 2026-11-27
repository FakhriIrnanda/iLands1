'use client'
import { useEffect, useState } from 'react'
import type { StationRisk } from './stationRisk'

// Weather risk (LOW / MEDIUM / HIGH) for every station; refreshed every 10 min. Empty map until the first answer.
export function useStationRisk() {
  const [riskMap, setRiskMap] = useState<Record<string, StationRisk>>({})
  const [error, setError] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const res = await fetch('/api/weather-risk')
        if (!res.ok) throw new Error(String(res.status))
        const d = await res.json()
        if (!cancelled) { setRiskMap(d.stations ?? {}); setUpdatedAt(d.updatedAt ?? null); setError(false) }
      } catch {
        if (!cancelled) setError(true)          // keep the last good map
      }
    }
    load()
    const iv = setInterval(load, 10 * 60 * 1000)
    return () => { cancelled = true; clearInterval(iv) }
  }, [])

  return { riskMap, error, updatedAt }
}
