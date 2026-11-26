'use client'
import { useEffect, useState } from 'react'
import type { WeatherPayload } from './weatherTypes'

// Loads weather for one station and refreshes every 30 min.
export function useWeather(stationId: string | null) {
  const [data, setData] = useState<WeatherPayload | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!stationId) return
    let cancelled = false
    setData(null); setError(false); setLoading(true)

    const load = async () => {
      try {
        const res = await fetch(`/api/weather/${stationId}`)
        if (!res.ok) throw new Error(String(res.status))
        const d: WeatherPayload = await res.json()
        if (!cancelled) { setData(d); setError(false) }
      } catch {
        if (!cancelled) setError(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    const iv = setInterval(load, 30 * 60 * 1000)
    return () => { cancelled = true; clearInterval(iv) }
  }, [stationId])

  return { data, error, loading }
}
