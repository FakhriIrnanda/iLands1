'use client'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { STATION_IDS } from './stations'

/**
 * The ONE place that polls /api/live/[id].
 * Every page (map dashboard, station detail, multi-source, simulation) reads the same data from here,
 * so each station is requested once a minute no matter how many components show it.
 *
 *   const { liveMap, refresh } = useLiveData()
 *   liveMap['BAKO'].current.risk ...        // payload exactly as returned by /api/live/[id]
 *   await refresh()                         // poll right now (e.g. after changing a simulation scenario)
 */
export type LiveReading = any

interface LiveDataContextType {
  liveMap: Record<string, LiveReading>
  lastUpdated: Date | null
  failedStations: string[]
  refresh: () => Promise<void>
}

const LiveDataContext = createContext<LiveDataContextType>({
  liveMap: {},
  lastUpdated: null,
  failedStations: [],
  refresh: async () => {},
})

const POLL_MS = 60 * 1000

export function LiveDataProvider({ children }: { children: React.ReactNode }) {
  const [liveMap, setLiveMap]               = useState<Record<string, LiveReading>>({})
  const [lastUpdated, setLastUpdated]       = useState<Date | null>(null)
  const [failedStations, setFailedStations] = useState<string[]>([])
  const inflight = useRef<Promise<void> | null>(null)

  const poll = useCallback((): Promise<void> => {
    if (inflight.current) return inflight.current          // never run two polls at once
    inflight.current = (async () => {
      const results = await Promise.all(STATION_IDS.map(async id => {
        try {
          const res = await fetch(`/api/live/${id}`)
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          return [id, await res.json()] as const
        } catch {
          return [id, null] as const
        }
      }))
      const failed = results.filter(([, d]) => !d).map(([id]) => id)
      setLiveMap(prev => {
        const next = { ...prev }                           // a failed station keeps its last reading
        for (const [id, d] of results) if (d) next[id] = d
        return next
      })
      setFailedStations(failed)
      setLastUpdated(new Date())
    })().finally(() => { inflight.current = null })
    return inflight.current
  }, [])

  useEffect(() => {
    poll()
    const iv = setInterval(() => { if (!document.hidden) poll() }, POLL_MS)   // pause while the tab is hidden
    const onVisible = () => { if (!document.hidden) poll() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', onVisible) }
  }, [poll])

  return (
    <LiveDataContext.Provider value={{ liveMap, lastUpdated, failedStations, refresh: poll }}>
      {children}
    </LiveDataContext.Provider>
  )
}

export function useLiveData() {
  return useContext(LiveDataContext)
}
