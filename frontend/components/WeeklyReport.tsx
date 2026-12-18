'use client'
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, FileText, RefreshCw, Printer } from 'lucide-react'
import { C } from '@/lib/theme'
import { headline, highDays, rainWindow, sortByRisk, LEVEL_WORD } from '@/lib/reportSummary'
import type { ReportPayload } from '@/lib/reportTypes'
import type { StationRiskLevel } from '@/lib/stationRisk'
import css from './WeeklyReport.module.css'
import ThemeToggle from '@/components/ThemeToggle'

const date = (iso: string, withYear = false) => /^\d{4}-/.test(iso)
  ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' })
  : iso

const themeVars = {
  '--deep': C.surfaceDeep, '--surface': C.surface, '--elevated': C.surfaceElevated, '--line': C.border,
  '--text': C.textPrimary, '--muted': C.textSecondary, '--accent': C.accent, '--watch': C.watch,
  '--high': C.critical, '--medium': C.warning, '--low': C.normal,
} as React.CSSProperties

// Shape as well as colour, so risk never depends on colour alone (this also survives black and white printing)
function Level({ level }: { level: StationRiskLevel | null | undefined }) {
  if (!level) return <span className={`${css.tag} ${css.NONE}`}>No level</span>
  return (
    <span className={`${css.tag} ${css[level]}`}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {level === 'HIGH' ? <path d="M8 1 15.5 14.5H.5Z" /> : level === 'MEDIUM' ? <path d="M8 .8 15.2 8 8 15.2.8 8Z" /> : <circle cx="8" cy="8" r="6.5" />}
      </svg>
      {LEVEL_WORD[level]}
    </span>
  )
}

export default function WeeklyReport() {
  const router = useRouter()
  const [data, setData] = useState<ReportPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [period, setPeriod] = useState<7 | 14>(7)

  const load = useCallback(() => {
    setLoading(true); setError(false)
    fetch('/api/report/ALL')
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then(d => setData(d))
      .catch(() => setError(true))
      .finally(() => setLoading(false))
  }, [])
  useEffect(() => { load() }, [load])

  const stations = data ? sortByRisk(data.stations) : []
  const rows = data ? stations.map(s => ({ ...s, window: rainWindow(s.rain, data.today, period) })) : []
  const rainMax = Math.max(1, ...rows.flatMap(r => r.window?.days.map(d => d.rain) ?? []))
  const dated = rows.find(r => r.window)?.window?.days
  // Column dates come from a station answered by the model; the backup rain rule labels its days differently
  const model = stations.find(s => s.risk?.basis === 'risk model')
  const columns = (model ?? stations.find(s => s.risk))?.risk?.next ?? []
  const usingRule = stations.filter(s => s.risk?.basis === 'rain rule')
  const noRisk = stations.filter(s => !s.risk)
  const wettest = [...rows].filter(r => r.window).sort((a, b) => b.window!.total - a.window!.total)[0]
  const currentMovement = stations.filter(s => s.movement && s.movement.end === data?.movementEnd).length
  const awaitingMovement = stations.filter(s => !s.movement).length

  return (
    <div className={css.page} style={themeVars}>
      <header className={css.header}>
        <div className={css.headerLeft}>
          <button className={`${css.button} ${css.noPrint}`} onClick={() => router.push('/')}><ArrowLeft size={11} /> COMMAND CENTER</button>
          <FileText size={14} color={C.accent} />
          <div>
            <div className={css.headerTitle}>REPORTS</div>
            <div className={css.headerSub}>Cameron Highlands and Selangor monitoring network, demo system</div>
          </div>
        </div>
        <div className={`${css.headerRight} ${css.noPrint}`}>
          <div className={css.seg} role="group" aria-label="Rain period">
            {([7, 14] as const).map(n => <button key={n} className={css.button} aria-pressed={period === n} onClick={() => setPeriod(n)}>{n} DAYS</button>)}
          </div>
          <button className={css.button} onClick={load} disabled={loading}><RefreshCw size={11} /> {loading ? 'LOADING…' : 'REFRESH'}</button>
          <button className={`${css.button} ${css.primary}`} onClick={() => window.print()} disabled={!data || loading}><Printer size={11} /> PRINT / SAVE PDF</button>
          <ThemeToggle />
        </div>
      </header>

      <main className={css.wrap}>
        {error && <p className={css.panel} role="alert">The report could not be loaded. Select Refresh to try again.</p>}
        {!data && !error && <p className={css.panel}>Building the report. This can take a moment.</p>}
        {data && (
          <>
            <section className={css.panel}>
              <h1>Landslide weather risk report</h1>
              <p className={css.hint}>
                Risk for {date(data.today, true)}.{dated ? ` Rain for ${date(dated[0].date)} to ${date(dated[dated.length - 1].date, true)}.` : ' Past rain is unavailable.'} Generated {new Date(data.generatedAt).toLocaleString('en-GB')}.
              </p>
              <p className={css.headline}>{headline(data.stations)}</p>
              <dl className={css.facts}>
                <div><dt>Most rain in the period</dt><dd>{wettest ? `${wettest.name}, ${wettest.window!.total} mm` : 'Unavailable'}</dd></div>
                <div><dt>High on all 5 days</dt><dd>{noRisk.length === stations.length ? 'Unavailable' : `${stations.filter(s => highDays(s) === 5).length} stations`}</dd></div>
                <div><dt>Stations with a risk level</dt><dd>{stations.length - noRisk.length} of {stations.length}</dd></div>
                <div><dt>Ground movement</dt><dd>{data.movementEnd ? `Latest record ${date(data.movementEnd, true)}, ${currentMovement} of ${stations.length} stations` : 'No ground movement records yet'}{awaitingMovement ? `; ${awaitingMovement} awaiting live GNSS data` : ''}</dd></div>
              </dl>
              <div className={css.ai}>
                <h2>AI SUMMARY</h2>
                {data.narrative.text ? (
                  <>
                    <p className={css.aiText}>{data.narrative.text}</p>
                    <p className={css.hint}>Written by AI from the last 7 complete days and today’s weather risk. An automatic check rejects unknown numbers and some wording, but it cannot prove the text is correct. Check it against the tables.</p>
                  </>
                ) : (
                  <p className={css.empty}>No AI summary. {data.narrative.note} The figures in this report do not depend on it.</p>
                )}
              </div>
            </section>

            <section className={css.panel}>
              <h2>WEATHER RISK, TODAY AND THE NEXT 4 DAYS</h2>
              <p className={css.hint}>
                From the experimental weather model. Sorted by today’s level, then by days at High. These are not saved history.
                {usingRule.length ? ` * Backup rain rule (24-hour windows) for ${usingRule.map(s => s.name).join(', ')}, because the model did not answer.` : ''}
                {noRisk.length ? ' A station without a level must not be read as low risk.' : ''}
              </p>
              <div className={css.scroll}>
                <table className={css.matrix}>
                  <thead>
                    <tr><th>Station</th>{[0, 1, 2, 3, 4].map(i => <th key={i}>{i === 0 ? 'Today' : columns[i] ? date(columns[i].date) : `Day ${i + 1}`}</th>)}</tr>
                  </thead>
                  <tbody>
                    {stations.map(s => (
                      <tr key={s.id}>
                        <td className={css.name}><Link href={`/station/${s.id}`}>{s.name}</Link>{s.risk?.basis === 'rain rule' ? ' *' : ''}</td>
                        {[0, 1, 2, 3, 4].map(i => <td key={i}><Level level={s.risk?.next[i]?.level} /></td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className={css.panel}>
              <h2>RAIN, LAST {period} COMPLETE DAYS</h2>
              <p className={css.hint}>Open-Meteo model data, compared with the {period} days before. Daily bars share one scale; the tallest is {rainMax.toFixed(1)} mm.</p>
              <div className={css.scroll}>
                <table>
                  <thead>
                    <tr><th>Station</th><th>Daily rain</th><th className={css.num}>Total mm</th><th className={css.num}>Wettest day mm</th><th className={css.num}>Previous {period} days mm</th><th className={css.num}>Change mm</th></tr>
                  </thead>
                  <tbody>
                    {rows.map(r => {
                      const w = r.window
                      if (!w) return <tr key={r.id}><td className={css.name}>{r.name}</td><td colSpan={5}>Rain data unavailable</td></tr>
                      const change = w.before === null ? null : w.total - w.before
                      return (
                        <tr key={r.id}>
                          <td className={css.name}>{r.name}</td>
                          <td><div className={css.spark}>{w.days.map(d => <i key={d.date} style={{ height: `${(d.rain / rainMax) * 100}%` }} title={`${date(d.date)}: ${d.rain} mm`} />)}</div></td>
                          <td className={css.num}><b>{w.total.toFixed(1)}</b></td>
                          <td className={css.num}>{w.peak.toFixed(1)}</td>
                          <td className={css.num}>{w.before === null ? '—' : w.before.toFixed(1)}</td>
                          <td className={css.num}>{change === null ? '—' : `${change >= 0 ? '+' : ''}${change.toFixed(1)}`}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className={css.panel}>
              <h2>GROUND MOVEMENT, SUPPORTING DATA</h2>
              <p className={css.hint}>Not combined with the weather risk. GNSS demo dataset, latest 7 records per station; the rain period selector does not change it. Records from another period are marked.</p>
              <div className={css.scroll}>
                <table>
                  <thead>
                    <tr><th>Station</th><th>Records</th><th className={css.num}>Avg mm/day</th><th className={css.num}>7 records before</th><th className={css.num}>Anomaly days</th></tr>
                  </thead>
                  <tbody>
                    {stations.map(s => {
                      const m = s.movement
                      if (!m) return <tr key={s.id}><td className={css.name}>{s.name}</td><td colSpan={4}>Awaiting live GNSS data</td></tr>
                      const other = m.end !== data.movementEnd
                      return (
                        <tr key={s.id}>
                          <td className={css.name}>{s.name}</td>
                          <td className={other ? css.other : undefined}>{date(m.start, true)} to {date(m.end, true)}{other ? ' (other period)' : ''}</td>
                          <td className={css.num}>{m.avgHVel === null ? '—' : m.avgHVel.toFixed(3)}</td>
                          <td className={css.num}>{m.prevAvgHVel === null ? '—' : m.prevAvgHVel.toFixed(3)}</td>
                          <td className={css.num}>{m.anomalyDays}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className={css.panel}>
              <h2>ABOUT THIS REPORT</h2>
              <ul>
                <li>Rain and weather come from Open-Meteo model data, not rain gauges.</li>
                <li>The weather risk model is experimental. Do not treat its levels as validated operational warnings.</li>
                <li>Past weather risk levels are not saved yet, so past days show rain only.</li>
                <li>The AI summary is the only AI-written text. Everything else is calculated from the data.</li>
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  )
}
