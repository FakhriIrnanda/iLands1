'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { STATION_LIST } from '@/lib/stations'
import { sortByRisk, LEVEL_WORD } from '@/lib/reportSummary'
import { rainAhead, type StationRisk } from '@/lib/stationRisk'
import type { StationRain } from '@/lib/stationCompare'
import { RiskShape } from './RiskShape'
import css from './StationDetail.module.css'

export default function StationCompare({ currentId, riskMap }: { currentId: string; riskMap: Record<string, StationRisk> }) {
  const [rain, setRain] = useState<Record<string, StationRain> | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    const load = () => fetch('/api/station-compare')
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then(d => { if (!cancelled) { setRain(d.stations); setError(false) } })
      .catch(() => { if (!cancelled) setError(true) })
    load()
    const timer = setInterval(load, 10 * 60 * 1000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [])

  // Same order as the report: today's level, then forecast rain
  const rows = sortByRisk(STATION_LIST.map(s => ({
    id: s.id, name: s.name, risk: riskMap[s.id] ?? null, rain: null,
    movement: { start: '', end: '', avgHVel: 0, prevAvgHVel: null, anomalyDays: 0 },
  })))
  const mm = (v: number | null | undefined) => v === null || v === undefined ? '—' : v.toFixed(1)

  return (
    <section className={css.panel}>
      <h2>COMPARED WITH THE OTHER STATIONS</h2>
      <div className={css.scroll}>
        <table className={`${css.table} ${css.compare}`}>
          <thead>
            <tr><th>Station</th><th>Today</th><th className={css.num}>Rain next 24 h, mm</th><th className={css.num}>Next 4 days, mm</th><th className={css.num}>Last 7 days, mm</th></tr>
          </thead>
          <tbody>
            {rows.map(s => (
              <tr key={s.id} className={s.id === currentId ? css.here : undefined} aria-current={s.id === currentId ? 'true' : undefined}>
                <td><Link href={`/station/${s.id}`}>{s.name}</Link></td>
                <td>{s.risk ? <span className={`${css.tag} ${css[s.risk.level]}`}><RiskShape level={s.risk.level} />{LEVEL_WORD[s.risk.level]}</span> : 'No level'}</td>
                <td className={css.num}>{mm(rain?.[s.id]?.next24)}</td>
                <td className={css.num}>{mm(rainAhead(s.risk))}</td>
                <td className={css.num}>{mm(rain?.[s.id]?.last7)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={css.hint}>
        Sorted by today’s level, then rain in the next 4 days. This station is highlighted. Next 24 hours and next 4 days (from tomorrow) are forecast rain; last 7 days are complete days.
        {error ? ' Rain figures could not be loaded.' : !rain ? ' Loading rain figures…' : ''}
      </p>
    </section>
  )
}
