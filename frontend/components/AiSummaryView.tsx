'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Brain } from 'lucide-react'
import { C } from '@/lib/theme'
import { prettyDate } from '@/lib/dailyReportView'
import { featureRows, gnssBars, networkRows, regionCaveat, scoreMeter, summaryCard, MODEL_CUTS } from '@/lib/aiSummaryView'
import { STATION_LIST, type Region } from '@/lib/stations'
import type { StationRiskLevel } from '@/lib/stationRisk'
import type { Briefing } from '@/lib/briefing'
import { useStationRisk } from '@/lib/useStationRisk'
import { LEVEL_WORD } from '@/lib/reportSummary'
import w from './WeeklyReport.module.css'
import s from './AiSummaryView.module.css'
import ThemeToggle from '@/components/ThemeToggle'

const GnssBarChart = dynamic(() => import('@/components/GnssBarChart'), { ssr: false })

const themeVars = {
  '--deep': C.surfaceDeep, '--surface': C.surface, '--elevated': C.surfaceElevated, '--line': C.border,
  '--text': C.textPrimary, '--muted': C.textSecondary, '--accent': C.accent, '--watch': C.watch,
  '--high': C.critical, '--medium': C.warning, '--low': C.normal,
} as React.CSSProperties

const REGIONS: ('All' | Region)[] = ['All', 'Cameron Highlands', 'Selangor', 'Pahang']

type Load<T> = { state: 'loading' } | { state: 'error' } | { state: 'ok'; data: T }
type Summary = Parameters<typeof summaryCard>[0] & { briefing?: Briefing | null }
type Ground = { awaitingGnss?: boolean; movementIsRecent?: boolean; last30: { date: string; h_vel: number | null; anomaly: string }[] }

function useJson<T>(url: string): Load<T> {
  const [res, setRes] = useState<{ url: string; load: Load<T> }>({ url, load: { state: 'loading' } })
  useEffect(() => {
    let live = true
    setRes({ url, load: { state: 'loading' } })
    fetch(url)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then((data: T) => { if (live) setRes({ url, load: { state: 'ok', data } }) })
      .catch(() => { if (live) setRes({ url, load: { state: 'error' } }) })
    return () => { live = false }
  }, [url])
  return res.url === url ? res.load : { state: 'loading' }          // never show the previous site's answer
}

// Shape as well as colour, so risk never depends on colour alone
function Level({ level }: { level: StationRiskLevel | null | undefined }) {
  if (!level) return <span className={`${w.tag} ${w.NONE}`}>No level</span>
  return (
    <span className={`${w.tag} ${w[level]}`}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {level === 'HIGH' ? <path d="M8 1 15.5 14.5H.5Z" /> : level === 'MEDIUM' ? <path d="M8 .8 15.2 8 8 15.2.8 8Z" /> : <circle cx="8" cy="8" r="6.5" />}
      </svg>
      {LEVEL_WORD[level]}
    </span>
  )
}

const dayLabel = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? prettyDate(d) : d)    // the backup rain rule labels days differently

export default function AiSummaryView() {
  const router = useRouter()
  const [region, setRegion] = useState<'All' | Region>('All')
  const [id, setId] = useState('BAKO')
  const { riskMap, error: riskError } = useStationRisk()
  const summary = useJson<Summary>('/api/daily-report/summary')
  const ground = useJson<Ground>(`/api/station/${id}`)

  const station = STATION_LIST.find(x => x.id === id)!
  const risk = riskMap[id]
  const answered = Object.keys(riskMap).length > 0
  const waiting = !answered ? (riskError ? 'Weather risk is unavailable. Do not read this as low risk.' : 'Loading weather risk.') : null
  const caveat = regionCaveat(station.region)
  const meter = risk ? scoreMeter(risk.score, risk.level) : null
  const factors = featureRows(risk?.features ?? null)
  const card = summary.state === 'ok' ? summaryCard(summary.data) : null
  const briefing = summary.state === 'ok' ? summary.data.briefing : null
  const rows = ground.state === 'ok' ? ground.data.last30 : []
  const anomalyDays = rows.filter(r => r.anomaly === 'YES').length

  const pickRegion = (r: 'All' | Region) => {
    setRegion(r)
    if (r !== 'All' && station.region !== r) setId(STATION_LIST.find(x => x.region === r)!.id)
  }

  return (
    <div className={w.page} style={themeVars}>
      <header className={w.header}>
        <div className={w.headerLeft}>
          <button className={`${w.button} ${w.noPrint}`} onClick={() => router.push('/')}><ArrowLeft size={11} /> COMMAND CENTER</button>
          <Brain size={14} color={C.accent} />
          <div>
            <div className={w.headerTitle}>AI SUMMARY</div>
            <div className={w.headerSub}>Weather risk now, with ground movement beside it</div>
          </div>
        </div>
        <div className={`${w.headerRight} ${w.noPrint}`}>
          <ThemeToggle />
        </div>
      </header>

      <main className={w.wrap}>
        <section className={w.panel}>
          <h2>TODAY’S BRIEFING</h2>
          {summary.state === 'loading' && <p className={w.empty}>Loading the summary.</p>}
          {summary.state === 'error' && <p className={w.empty} role="alert">The summary could not be loaded.</p>}
          {briefing && <p className={w.headline}>{briefing.headline}</p>}
          {card?.text && <p className={w.aiText}>{card.text}</p>}
          {card?.notice && <p className={w.empty}>No summary: {card.notice}</p>}
          {card?.builtLabel && <p className={w.hint}>{card.builtLabel}.{card.text ? ' Written by AI from the report figures. Check it against the figures on this page.' : ''}</p>}
          {briefing && (
            <div className={s.briefing}>
              <div>
                <h3>SITES TO WATCH</h3>
                {briefing.watch.length === 0 ? <p className={w.empty}>No site has a level.</p> : (
                  <ol>{briefing.watch.map(x => <li key={x.name}><Level level={x.level} /> <b>{x.name}</b> <small>{x.rain24Next === null ? 'forecast unavailable' : `${x.rain24Next} mm in the next 24 h`}</small></li>)}</ol>
                )}
              </div>
              <div>
                <h3>CHANGED SINCE YESTERDAY</h3>
                {briefing.changes === null ? <p className={w.empty}>No report from yesterday to compare with.</p>
                  : briefing.changes.length === 0 ? <p className={w.empty}>No site changed level.</p>
                  : <ol>{briefing.changes.map(c => <li key={c.name}><b>{c.name}</b> <Level level={c.from} /> → <Level level={c.to} /></li>)}</ol>}
              </div>
            </div>
          )}
        </section>

        <section className={w.panel}>
          <h2>SITE</h2>
          <div className={s.filters} style={{ marginTop: 10 }}>
            {REGIONS.map(r => <button key={r} className={w.button} aria-pressed={region === r} onClick={() => pickRegion(r)}>{r.toUpperCase()}</button>)}
          </div>
          <select className={s.select} aria-label="Site" value={id} onChange={e => setId(e.target.value)}>
            {REGIONS.filter((r): r is Region => r !== 'All' && (region === 'All' || r === region)).map(r => (
              <optgroup key={r} label={r}>
                {STATION_LIST.filter(x => x.region === r).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </optgroup>
            ))}
          </select>
          <p className={w.headline}>{station.name}</p>
          <p className={w.hint}>{station.region}</p>
        </section>

        <section className={w.panel}>
          <h2>WEATHER RISK NOW</h2>
          {waiting ? <p className={w.empty}>{waiting}</p> : (
            <>
              <p className={s.current}>
                <Level level={risk?.level} />
                <span>{!risk ? 'No level for this site.' : risk.basis === 'risk model' ? 'From the risk model (experimental).' : 'From the backup rain rule: the risk model did not answer.'}</span>
              </p>
              {meter && risk && (
                <div className={s.meter}>
                  <p>Model score <b>{risk.score!.toFixed(3)}</b></p>
                  <div className={s.bar} role="img" aria-label={`Model score ${risk.score!.toFixed(3)}, ${LEVEL_WORD[risk.level]}. ${meter.note}`}>
                    <span className={s.low}>Low</span><span className={s.medium}>Medium</span><span className={s.high}>High</span>
                    <i style={{ left: `${meter.position}%` }} />
                  </div>
                  <div className={s.ticks} aria-hidden="true">
                    <span style={{ left: '33.33%' }}>{MODEL_CUTS.medium}</span><span style={{ left: '66.67%' }}>{MODEL_CUTS.high}</span>
                  </div>
                  <p className={w.hint}>{meter.note} The score ranks how much today’s weather resembles past event days. It is not the probability of a landslide.</p>
                </div>
              )}
              {factors.length > 0 && (
                <>
                  <dl className={s.cells}>{factors.map(f => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
                  <p className={w.hint}>Today’s inputs to the risk model. Rain and soil moisture are the higher of today and yesterday; temperature and humidity are the mean of both.</p>
                </>
              )}
            </>
          )}
          {caveat && <p className={s.note}>{caveat}</p>}
        </section>

        <section className={w.panel}>
          <h2>OUTLOOK, TODAY AND THE NEXT 4 DAYS</h2>
          {waiting ? <p className={w.empty}>{waiting}</p> : !risk ? <p className={w.empty}>Unavailable for this site.</p> : (
            <dl className={s.cells}>
              {risk.next.map(d => (
                <div key={d.date}>
                  <dt>{dayLabel(d.date)}</dt>
                  <dd><Level level={d.level} /></dd>
                  <small>{d.rainDay === null ? 'Rain unavailable' : `${d.rainDay} mm rain`}</small>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section className={w.panel}>
          <h2>GROUND MOVEMENT (GNSS)</h2>
          {ground.state === 'loading' && <p className={w.empty}>Loading the records.</p>}
          {ground.state === 'error' && <p className={w.empty} role="alert">The records could not be loaded.</p>}
          {ground.state === 'ok' && (ground.data.awaitingGnss || !rows.length
            ? <p className={w.empty}>Awaiting live GNSS data.</p>
            : (
              <>
                {ground.data.movementIsRecent === false && <p className={s.note}>Not current: the last ground movement record is from {prettyDate(rows[rows.length - 1].date)}.</p>}
                <div className={s.chart}><GnssBarChart rows={gnssBars(rows)} /></div>
                <p className={w.hint}>Horizontal velocity in mm/day, last {rows.length} records, {prettyDate(rows[0].date)} to {prettyDate(rows[rows.length - 1].date)}. Anomaly days in these records: {anomalyDays}. Recorded values only; GNSS does not change the weather risk level.</p>
              </>
            ))}
        </section>

        <section className={w.panel}>
          <h2>ALL SITES</h2>
          {waiting ? <p className={w.empty}>{waiting}</p> : (
            <div className={w.scroll}>
              <table>
                <thead><tr><th>Site</th><th>Region</th><th>Today</th><th className={w.num}>Days at High, of 5</th></tr></thead>
                <tbody>
                  {networkRows(STATION_LIST, riskMap).filter(r => region === 'All' || r.region === region).map(r => (
                    <tr key={r.id} className={r.id === id ? s.selected : undefined}>
                      <td className={w.name}><button className={s.pick} onClick={() => setId(r.id)}>{r.name}</button></td>
                      <td>{r.region}</td>
                      <td><Level level={r.level} /></td>
                      <td className={w.num}>{r.level ? r.highDays : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
