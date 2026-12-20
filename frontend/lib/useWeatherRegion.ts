'use client'
import { useEffect, useState } from 'react'
import type { WeatherGrid } from './weatherTypes'

export function useWeatherRegion() {
  const [grid, setGrid] = useState<WeatherGrid | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const res = await fetch('/api/weather/region')
        if (!res.ok) throw new Error(String(res.status))
        const g: WeatherGrid = await res.json()
        if (!cancelled) { setGrid(g); setError(false) }
      } catch {
        if (!cancelled) setError(true)
      }
    }
    load()
    const iv = setInterval(load, 6 * 60 * 60 * 1000)
    return () => { cancelled = true; clearInterval(iv) }
  }, [])

  return { grid, error, loading: !grid && !error }
}
