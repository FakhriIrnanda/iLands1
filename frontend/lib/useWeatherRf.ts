'use client'
import { useEffect, useState } from 'react'
import type { RfPayload } from './weatherRf'

// Experimental risk-model weather risk (5 days) for one station; refreshes every 30 min.
// On failure `data` stays null so the UI falls back to the rule-based risk.
export function useWeatherRf(stationId: string | null) {
  const [data, setData] = useState<RfPayload | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!stationId) return
    let cancelled = false
    setData(null); setError(false)
    const load = async () => {
      try {
        const res = await fetch(`/api/weather-rf/${stationId}`)
        if (!res.ok) throw new Error(String(res.status))
        const d: RfPayload = await res.json()
        if (!cancelled) { setData(d); setError(false) }
      } catch {
        if (!cancelled) { setData(null); setError(true) }
      }
    }
    load()
    const iv = setInterval(load, 30 * 60 * 1000)
    return () => { cancelled = true; clearInterval(iv) }
  }, [stationId])

  return { data, error }
}
