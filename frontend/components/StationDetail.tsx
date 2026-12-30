'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { ArrowLeft, Satellite } from 'lucide-react'
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { stationDef } from '@/lib/stations'
import { useStationRisk } from '@/lib/useStationRisk'
import type { StationRiskLevel } from '@/lib/stationRisk'
import { ESTIMATE_NOTE } from '@/lib/stationRisk'
import { RAIN_24H_MM } from '@/lib/weatherRisk'
import { C } from '@/lib/theme'
import { useWeather } from '@/lib/useWeather'
import StationTerrain from './StationTerrain'
import ThemeToggle from '@/components/ThemeToggle'
import StationCompare from './StationCompare'
import { RainByHour, SoilMoisture } from './StationWeatherDetail'
import { dayRain, jpsCategory } from '@/lib/rainOutlook'
import { levelNote, reasonLine, reasonRows } from '@/lib/rainReason'
import { pastDays } from '@/lib/pastDays'
import type { WeekHistory } from '@/lib/weekHistory'
import { RiskShape } from './RiskShape'
import css from './StationDetail.module.css'

interface MovementRow {
  date: string
  e: number; n: number; u: number
  h_vel: number | null
  zscore_e: number; zscore_n: number; zscore_u: number
}
interface StationData {
  awaitingGnss?: boolean                       // no ground movement records yet
  meta: { latestDate: string | null }
  last30: MovementRow[]
  alerts: { date: string; trigger: string }[]
  liveRain: { daily: { date: string; rain: number }[]; fetchedAt: string } | null
  movementIsRecent: boolean
  simulationActive: boolean
}

const WORD: Record<StationRiskLevel, string> = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' }

// Placeholder guidance per level. Needs sign-off from the geotechnical / field team before real use.
const ACTION: Record<StationRiskLevel, string> = {
  HIGH: 'Inspect slopes and drainage near this station, and keep watching rainfall.',
  MEDIUM: 'Check drainage and review rainfall again later today.',
  LOW: 'Continue routine monitoring.',
}

const utc = (iso: string) => new Date(iso + 'T00:00:00Z')
const shortDate = (iso: string) => utc(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const longDate = (iso: string) => utc(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayName = (label: string) =>
  /^\d{4}-/.test(label) ? utc(label).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }) : label

const tooltipStyle = { background: C.surfaceElevated, border: `1px solid ${C.border}`, fontSize: 11, color: C.textPrimary }
const tick = { fontSize: 10, fill: C.textSecondary }
const themeVars = {
  '--deep': C.surfaceDeep, '--surface': C.surface, '--elevated': C.surfaceElevated, '--line': C.border,
  '--text': C.textPrimary, '--muted': C.textSecondary, '--accent': C.accent,
  '--high': C.critical, '--medium': C.warning, '--low': C.normal,
} as React.CSSProperties

export default function StationDetail() {
  const params = useParams()
  const router = useRouter()
  const id = (params?.id as string)?.toUpperCase()
  const station = stationDef(id)

  const { riskMap, error: riskError, updatedAt } = useStationRisk()     // same source as the dashboard
  const { data: wx, error: wxError } = useWeather(station?.id ?? null)
  const [data, setData] = useState<StationData | null>(null)
  const [dataError, setDataError] = useState(false)
  const [week, setWeek] = useState<WeekHistory | null>(null)
  const [weekError, setWeekError] = useState(false)
  useEffect(() => {
    let cancelled = false
    fetch('/api/daily-report/week')
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then(d => { if (!cancelled) setWeek(d) })
      .catch(() => { if (!cancelled) setWeekError(true) })
    return () => { cancelled = true }
  }, [])
  const [range, setRange] = useState<14 | 30>(14)
  const [movementOpen, setMovementOpen] = useState(false)
  const [acknowledged, setAcknowledged] = useState<string | null>(null)
  const timelineRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!station) return
    let cancelled = false
    setData(null); setDataError(false); setAcknowledged(null)
    fetch(`/api/station/${id}`)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then(d => { if (!cancelled) setData(d) })
      .catch(() => { if (!cancelled) setDataError(true) })
    return () => { cancelled = true }
  }, [id, station])

  const dayCount = (data?.liveRain?.daily.length ?? 0) + (riskMap[id]?.next.length ?? 0)
  useEffect(() => { const el = timelineRef.current; if (el) el.scrollLeft = el.scrollWidth }, [range, dayCount])

  if (!station) {
    return (
      <div className={css.page} style={themeVars}>
        <div className={css.wrap}>
          <div className={css.title}><Link href="/" className={css.back}>Back to map</Link><h1>Station not found</h1></div>
          <p>That address does not match any station. Pick a station on the map.</p>
        </div>
      </div>
    )
  }

  const risk = riskMap[id]
  const level = risk?.level ?? null
  const answered = updatedAt !== null
  const byModel = risk?.basis === 'risk model'
  const noRisk = answered || riskError ? 'Weather risk unavailable' : 'Loading weather risk…'

  const daily = data?.liveRain?.daily ?? []
  const forecast = risk?.next ?? []
  // The model labels days by calendar date. The backup rain rule uses 24-hour windows, counted here from today.
  const todayDate = byModel && forecast.length ? forecast[0].date : daily[daily.length - 1]?.date
  const addDays = (iso: string, k: number) => new Date(utc(iso).getTime() + k * 86400000).toISOString().slice(0, 10)
  const past = todayDate ? daily.filter(d => d.date < todayDate).slice(-range)
    .map(d => ({ date: d.date, mm: d.rain as number | null, kind: 'past' as const, level: null as StationRiskLevel | null })) : []
  const ahead = !todayDate ? [] : forecast.length
    ? forecast.map((d, k) => ({ date: addDays(todayDate, k), mm: d.rainDay, kind: k === 0 ? 'today' as const : 'next' as const, level: d.level, est: !!d.estimate }))
    : daily.filter(d => d.date === todayDate).map(d => ({ date: d.date, mm: d.rain as number | null, kind: 'today' as const, level: null as StationRiskLevel | null }))
  const days = [...past, ...ahead]
  const rainMax = Math.max(1, ...days.map(d => d.mm ?? 0))

  // Today's earlier hours are in `past`, the rest of today and the days ahead in `forecast`
  const hourly = wx ? [...wx.past, ...wx.forecast] : []
  const intensity = ahead.map(d => ({ ...d, ...dayRain(hourly, d.date) }))

  const movement = data?.last30 ?? []
  const latestRow = movement[movement.length - 1]
  const asOf = data?.meta.latestDate ? longDate(data.meta.latestDate) : null
  const anomalies = (data?.alerts ?? []).slice(0, 5)

  // Weather is the verdict. Ground movement is meant to back it up, but the combining rule is not decided yet,
  // so this box only reports whether such a comparison could be made. It never changes the weather level.
  const support = !data
    ? { title: dataError ? 'Ground movement data unavailable' : 'Loading ground movement data…', text: '' }
    : data.awaitingGnss
      ? { title: 'Awaiting live GNSS data', text: 'No ground movement readings have been received for this site yet. The weather risk above is the current verdict.' }
    : data.movementIsRecent
      ? { title: 'Not combined yet', text: `Recent records exist (to ${asOf}), but the rule for comparing them with the weather risk has not been set. Open the ground movement section below.` }
      : { title: 'Cannot be assessed', text: `The latest ground movement record is from ${asOf}, too old to compare with today’s weather. This does not mean the slope is stable.` }

  return (
    <div className={css.page} style={themeVars}>
      <header className={css.header}>
        <div className={css.headerLeft}>
          <button className={css.back} onClick={() => router.push('/')}><ArrowLeft size={11} /> COMMAND CENTER</button>
          <Satellite size={14} color={C.accent} />
          <div>
            <div className={css.headerTitle}>SITE DETAIL</div>
            <div className={css.headerSub}>{station.name}, {station.region}</div>
          </div>
        </div>
        <div className={css.headerRight}>
          <span>
            {updatedAt ? `WEATHER CHECKED ${new Date(updatedAt).toLocaleTimeString('en-GB')}` : ''}
            {riskError && updatedAt ? ' · LATEST REFRESH FAILED' : ''}
          </span>
          <span className={css.demo}>DEMO SYSTEM</span>
          <ThemeToggle />
        </div>
      </header>

      {data?.simulationActive && (
        <p className={css.notice} role="status">A simulation scenario is running for this station. The weather risk shown here is simulated; the recorded ground movement is not changed.</p>
      )}

      <main className={css.wrap}>
        <section className={css.top}>
          <div className={`${css.verdict} ${level ? css[level] : css.NONE}`} aria-live="polite">
            <h1>{station.name}</h1>
            <div className={css.level}>
              {level && <RiskShape level={level} />}
              <span>{level ? `${WORD[level]} weather risk` : noRisk}</span>
            </div>
            {level && risk?.rain && <p>{reasonLine(level, risk.rain)}</p>}
            <p>
              {!level
                ? (answered || riskError ? 'No level can be shown. Do not read this as low risk.' : 'This can take a moment.')
                : byModel
                  ? levelNote(risk!)
                  : `Today, from the backup rain rule because the model did not answer (${RAIN_24H_MM.medium} mm medium, ${RAIN_24H_MM.high} mm high in 24 hours)`}
            </p>
            <div className={css.support}>
              <strong>Ground movement: {support.title}</strong>
              <p>{support.text}</p>
            </div>
          </div>
          <div className={css.todo}>
            <h2>WHAT TO DO</h2>
            <strong>{level ? ACTION[level] : 'No recommendation without a weather risk level. Follow your site procedure.'}</strong>
            {level && (
              <>
                <button className={css.btn} disabled={!!acknowledged} onClick={() => setAcknowledged(new Date().toLocaleTimeString('en-GB'))}>
                  {acknowledged ? `ACKNOWLEDGED ${acknowledged}` : 'ACKNOWLEDGE'}
                </button>
                <p>Not saved yet, and nobody is notified. It resets when you leave the page.</p>
              </>
            )}
          </div>
          <StationTerrain stationId={station.id} label={station.name} detail={`${station.elevation} m${station.hazard ? `, slope ${station.hazard.slope}°` : ''}`} />
        </section>

        <section className={css.panel}>
          <h2>WHAT THE MODEL READS</h2>
          {risk?.rain ? (
            <>
              <p className={css.hint}>The level combines the chance of extreme rain in the next 24 hours with how much rain has already fallen. High needs a large chance, or extreme rain in the last 24 hours that is still going on; once that rain eases, the site goes to Medium. Flat sites stop at Medium. It is recomputed at 00:00, 02:00, 04:00 and so on. It rises at once, and falls only after two lower steps in a row (4 hours).</p>
              <div className={css.steps}>
                {risk.rain.steps.map((s, i, all) => (
                  <div key={s.t}>
                    <span>{i === all.length - 1 ? `Now, ${s.t.slice(11)}` : s.t.slice(11)}</span>
                    <span className={`${css.chip} ${s.level ? css[s.level] : css.NONE}`}>{s.level ? <><RiskShape level={s.level} />{WORD[s.level]}</> : 'No level'}</span>
                  </div>
                ))}
              </div>
              <table className={`${css.drivers} ${css.parts}`}>
                <thead><tr><th>Part</th><th>Now</th><th>Based on</th></tr></thead>
                <tbody>{reasonRows(risk.rain).map(r => <tr key={r.label}><th scope="row">{r.label}</th><td><b>{r.value}</b></td><td>{r.detail}</td></tr>)}</tbody>
              </table>
              <p className={css.hint}>Experimental. It learned from past extreme rain, not from landslides, so this is not the probability of a landslide. {risk.rain.gauge ? 'Rain already fallen is from a JPS gauge near the site and forecasts are ECMWF model data; the model was tuned on ECMWF rain only, so levels from gauge rain have not been validated.' : 'All rain is ECMWF model data, not a gauge.'} Soil wetness is not measured, and ground movement is not included.</p>
            </>
          ) : (
            <p className={css.empty}>{risk ? 'Model inputs are not available while the backup rain rule is in use.' : noRisk}</p>
          )}
        </section>

        <RainByHour wx={wx} error={wxError} />

        <section className={css.panel}>
          <div className={css.row}>
            <div>
              <h2>RAIN AND WEATHER RISK</h2>
              <p className={css.hint}>Daily rain in mm. Past rain runs into the days ahead on one time axis. Today includes forecast rain.</p>
            </div>
            <div className={css.seg} role="group" aria-label="Past days shown">
              {([14, 30] as const).map(n => <button key={n} aria-pressed={range === n} onClick={() => setRange(n)}>{n} DAYS</button>)}
            </div>
          </div>
          {days.length === 0 ? <p className={css.empty}>{data || dataError ? 'Rainfall data unavailable' : 'Loading rainfall…'}</p> : (
            <>
              {!past.length && <p className={css.empty}>{data || dataError ? 'Past rainfall is unavailable.' : 'Loading past rainfall…'}</p>}
              <div className={css.timeline} ref={timelineRef}>
                <div className={css.cols} style={{ gridTemplateColumns: `repeat(${days.length}, minmax(34px, 1fr))` }}>
                  {days.map((d, i) => (
                    <div key={`bar-${d.date}`} className={`${css.bar} ${css[d.kind]}`} style={{ gridColumn: i + 1 }} title={`${longDate(d.date)}: ${d.mm ?? 'no data'} mm`}>
                      <em>{d.mm === null ? '—' : Math.round(d.mm * 10) / 10}</em>
                      <i style={{ height: `${((d.mm ?? 0) / rainMax) * 140}px` }} />
                    </div>
                  ))}
                  {days.map((d, i) => (
                    <div key={`date-${d.date}`} className={`${css.date} ${d.kind === 'today' ? css.todayDate : ''}`} style={{ gridColumn: i + 1 }}>
                      {d.kind === 'today' ? 'Today' : shortDate(d.date)}
                    </div>
                  ))}
                  {past.length > 0 && <div className={css.noPast} style={{ gridColumn: `1 / ${past.length + 1}` }}><span>Past risk levels are not saved yet, so only rain is shown here.</span></div>}
                  {ahead.map((d, i) => (
                    <div key={`risk-${d.date}`} className={`${css.chip} ${d.level ? css[d.level] : css.NONE}`} style={{ gridColumn: past.length + i + 1 }}>
                      {d.level ? <><RiskShape level={d.level} />{'est' in d && d.est && <span>Est.</span>}{WORD[d.level]}</> : risk?.rain ? null : 'No level'}
                    </div>
                  ))}
                </div>
              </div>
              {forecast.some(d => d.estimate && d.level) && <p className={css.hint}>{ESTIMATE_NOTE}</p>}
              <div className={css.key}>
                <span><i />Rain up to today</span>
                <span><i className={css.keyNext} />Forecast rain</span>
                {!forecast.length && <span>{noRisk}</span>}
                {risk && !byModel && <span>Days ahead use 24-hour windows and the backup rain rule.</span>}
              </div>
              {intensity.length > 0 && (
                <>
                  <table className={css.intensity}>
                    <thead><tr><th>Day</th><th>Daily total</th><th>Heaviest hour</th><th>JPS rain class</th><th>Wettest 3 hours</th></tr></thead>
                    <tbody>
                      {intensity.map(d => (
                        <tr key={d.date}>
                          <th scope="row">{d.kind === 'today' ? 'Today' : shortDate(d.date)}</th>
                          <td>{d.mm === null ? '—' : `${d.mm.toFixed(1)} mm`}</td>
                          <td>{d.max1h ? <>{d.max1h.mm.toFixed(1)} mm/h{d.max1h.mm > 0 && <small>at {d.max1h.t.slice(11)}</small>}</> : '—'}</td>
                          <td>{d.max1h ? jpsCategory(d.max1h.mm) ?? 'Below light' : '—'}</td>
                          <td>{d.max3h ? <>{d.max3h.mm.toFixed(1)} mm{d.max3h.mm > 0 && <small>from {d.max3h.t.slice(11)}</small>}</> : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className={css.hint}>Calendar days (00:00 to 23:59, Malaysia time), not rolling 24 hours. ECMWF forecast (via Open-Meteo), not a gauge; today includes hours already past. Heaviest hour and wettest 3 hours are for information only: the risk model does not use them. JPS rain class (mm in one hour): Light 1-10, Moderate 11-30, Heavy 31-60, Very heavy above 60. It describes the rain only and is separate from the landslide risk level.</p>
                </>
              )}
            </>
          )}
        </section>

        <section className={css.panel}>
          <h2>PAST 7 DAYS</h2>
          {!week ? <p className={css.empty}>{weekError ? 'The saved risk history is unavailable.' : 'Loading history…'}</p> : (
            <>
              <table className={css.intensity}>
                <thead><tr><th>Day</th><th>Saved risk level</th><th>Rain</th><th>Soil moisture</th></tr></thead>
                <tbody>
                  {pastDays(week, id, daily, wx?.soil ?? [], week.dates[week.dates.length - 1]).map(d => (
                    <tr key={d.date}>
                      <th scope="row">{shortDate(d.date)}</th>
                      <td>{d.level ? <><RiskShape level={d.level} /> {WORD[d.level]}</> : 'No report'}</td>
                      <td>{d.rain === null ? '—' : `${d.rain.toFixed(1)} mm`}</td>
                      <td>{d.soil === null ? '—' : `${d.soil.toFixed(2)} m³/m³`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className={css.hint}>Level: from the last report saved that day; “No report” is not Low risk. Rain (daily total) and soil moisture (0-7 cm, daily mean) are today’s ECMWF estimate of those days, not gauge readings.</p>
            </>
          )}
        </section>

        <div className={css.two}>
          <SoilMoisture wx={wx} error={wxError} />
          <StationCompare currentId={station.id} riskMap={riskMap} />
        </div>

        <section className={css.panel}>
          <details className={css.fold} onToggle={e => setMovementOpen(e.currentTarget.open)}>
          <summary><h2>GROUND MOVEMENT</h2><span>{asOf ? `Records to ${asOf}, demo data. Open to see the chart and anomalies.` : data?.awaitingGnss ? 'Awaiting live GNSS data' : 'Supporting data'}</span></summary>
          <p className={css.hint}>{asOf ? `GNSS records to ${asOf} (demo dataset). Movement rate in mm per day, last ${movement.length} records.` : ''}</p>
          {!movementOpen ? null : !data ? <p className={css.empty}>{dataError ? 'Ground movement data unavailable' : 'Loading ground movement…'}</p> : data.awaitingGnss ? <p className={css.empty}>Awaiting live GNSS data. No ground movement readings have been received for this site yet.</p> : (
            <>
              <div className={css.move}>
                <div className={css.chart}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={movement} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
                      <CartesianGrid stroke={C.border} strokeDasharray="3 2" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={shortDate} tick={tick} stroke={C.border} minTickGap={24} />
                      <YAxis tick={tick} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => longDate(String(d))} formatter={(v: any) => [`${Number(v).toFixed(3)} mm per day`, 'Movement rate']} />
                      <Line dataKey="h_vel" stroke={C.accent} strokeWidth={1.8} dot={false} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <table className={css.table}>
                  <thead><tr><th>Latest anomalies</th><th>Recorded</th></tr></thead>
                  <tbody>
                    {anomalies.length
                      ? anomalies.map(a => <tr key={a.date + a.trigger}><td>{longDate(a.date)}</td><td>{a.trigger}</td></tr>)
                      : <tr><td colSpan={2}>No anomalies in the last 90 records</td></tr>}
                  </tbody>
                </table>
              </div>
                  {latestRow && (
                    <details className={css.eng}>
                      <summary>Engineering data</summary>
                      <table className={css.table}>
                        <thead><tr><th>Record of {longDate(latestRow.date)}</th><th>Displacement (mm)</th><th>Z-score</th></tr></thead>
                        <tbody>
                          {([['East', latestRow.e, latestRow.zscore_e], ['North', latestRow.n, latestRow.zscore_n], ['Up', latestRow.u, latestRow.zscore_u]] as const).map(([axis, mm, z]) => (
                            <tr key={axis}><td>{axis}</td><td style={{ textAlign: 'left' }}>{mm.toFixed(1)}</td><td>{z.toFixed(2)}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </details>
                  )}
            </>
          )}
          </details>
        </section>

        <footer className={css.panel}>
          <h2>SITE INFORMATION AND SOURCES</h2>
          <dl className={css.facts}>
            <div><dt>Elevation</dt><dd>{station.elevation} m</dd></div>
            <div><dt>Slope angle</dt><dd>{station.hazard ? `${station.hazard.slope}°` : 'Not surveyed'}</dd></div>
            <div><dt>Geology</dt><dd>{station.hazard ? `${station.hazard.geology}` : 'Not surveyed'}</dd></div>
            <div><dt>River</dt><dd>{station.hazard ? `${station.hazard.river}` : 'Not surveyed'}</dd></div>
            <div><dt>Road</dt><dd>{station.hazard ? `${station.hazard.road}` : 'Not surveyed'}</dd></div>
            <div><dt>Risk method</dt><dd>{!risk ? 'Unavailable' : byModel ? 'Rain risk model (experimental), every 2 hours' : 'Backup rain rule'}</dd></div>
          </dl>
          <p className={css.hint}>{station.hazard ? 'Slope attributes still need a verified source.' : 'Slope, geology, river and road have not been surveyed for this site yet.'} Weather and rain charts are ECMWF model data (via Open-Meteo); only the level now, today’s total and the last hour of rain use a JPS gauge, where one is usable.</p>
        </footer>
      </main>
    </div>
  )
}
