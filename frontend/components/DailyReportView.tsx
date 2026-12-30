'use client'
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, FileText, Printer, RefreshCw } from 'lucide-react'
import { C } from '@/lib/theme'
import { klDate, type DailyReport, type Feed, type ForecastWindow, type SiteReport } from '@/lib/dailyReport'
import { dailyReports, filterSites, groupByDate, hourlySeries, mytTime, pickDefault, prettyDate, recapHighlights, selectionNotice } from '@/lib/dailyReportView'
import type { SnapshotMeta } from '@/lib/snapshotId'
import type { Region } from '@/lib/stations'
import type { StationRiskLevel } from '@/lib/stationRisk'
import { LEVEL_WORD } from '@/lib/reportSummary'
import { dailyFileName } from '@/lib/reportFileName'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import w from './WeeklyReport.module.css'
import d from './DailyReportView.module.css'
import ThemeToggle from '@/components/ThemeToggle'

const HourlyChart = dynamic(() => import('@/components/HourlyChart'), { ssr: false })

const themeVars = {
  '--deep': C.surfaceDeep, '--surface': C.surface, '--elevated': C.surfaceElevated, '--line': C.border,
  '--text': C.textPrimary, '--muted': C.textSecondary, '--accent': C.accent, '--watch': C.watch,
  '--high': C.critical, '--medium': C.warning, '--low': C.normal,
} as React.CSSProperties

const NA = 'unavailable'
const REGIONS: ('All' | Region)[] = ['All', 'Cameron Highlands', 'Selangor', 'Pahang']

// Shape as well as colour, so risk never depends on colour alone
function Level({ level }: { level: StationRiskLevel | null | undefined }) {
  if (!level) return <span className={`${w.tag} ${w.NONE}`}>{NA}</span>
  return (
    <span className={`${w.tag} ${w[level]}`}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {level === 'HIGH' ? <path d="M8 1 15.5 14.5H.5Z" /> : level === 'MEDIUM' ? <path d="M8 .8 15.2 8 8 15.2.8 8Z" /> : <circle cx="8" cy="8" r="6.5" />}
      </svg>
      {LEVEL_WORD[level]}
    </span>
  )
}

const feedClass = (f: Feed) => (f === 'OK' ? d.ok : f === 'AWAITING' ? d.dim : f === 'STALE' ? d.warn : d.bad)
const num = (v: number | null | undefined) => (v === null || v === undefined ? NA : String(v))

function windowCell(f: ForecastWindow) {
  if (f.rainMm === null) return <span className={d.none}>{NA}</span>
  return <><b>{f.rainMm} mm</b> {f.level && <Level level={f.level} />}</>
}

type Load<T> = { state: 'loading' } | { state: 'error' } | { state: 'ok'; data: T }

export default function DailyReportView() {
  const router = useRouter()
  const [snaps, setSnaps] = useState<Load<SnapshotMeta[]>>({ state: 'loading' })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [report, setReport] = useState<Load<DailyReport>>({ state: 'loading' })
  const [region, setRegion] = useState<'All' | Region>('All')
  const [open, setOpen] = useState<string | null>(null)
  const [reloads, setReloads] = useState(0)

  const refresh = useCallback(() => { setSnaps({ state: 'loading' }); setSelectedId(null); setReloads(n => n + 1) }, [])

  useEffect(() => {
    let live = true
    fetch('/api/daily-report/snapshots')
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then((j: { snapshots: SnapshotMeta[] }) => {
        if (!live) return
        const reports = dailyReports(j.snapshots)
        setSnaps({ state: 'ok', data: reports })
        setSelectedId(pickDefault(reports)?.id ?? null)
      })
      .catch(() => { if (live) setSnaps({ state: 'error' }) })
    return () => { live = false }
  }, [reloads])

  useEffect(() => {
    if (!selectedId) return
    let live = true
    setReport({ state: 'loading' }); setOpen(null)       // never show another day's data under this date
    fetch(`/api/daily-report/snapshots/${selectedId}`)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then((j: DailyReport) => { if (live) setReport({ state: 'ok', data: j }) })
      .catch(() => { if (live) setReport({ state: 'error' }) })
    return () => { live = false }
  }, [selectedId, reloads])

  const list = snaps.state === 'ok' ? snaps.data : []
  const groups = useMemo(() => groupByDate(list), [list])
  const newest = pickDefault(list)
  const selected = list.find(s => s.id === selectedId) ?? null
  const group = groups.find(g => g.date === selected?.date)
  const gi = group ? groups.indexOf(group) : -1
  const notice = snaps.state === 'ok' && (!selected || selected.id === newest?.id) ? selectionNotice(selected, klDate(new Date())) : null
  const r = report.state === 'ok' && selected ? report.data : null
  useDocumentTitle(selected ? dailyFileName(selected.id) : null)

  const sites = r ? filterSites(r.sites, region) : []
  const alertSites = r ? r.sites.filter(s => s.alerts.length) : []
  const alertCount = alertSites.reduce((n, s) => n + s.alerts.length, 0)
  const gapKnown = r ? r.sites.filter(s => s.weather.feed !== 'OFFLINE') : []
  const gapTotal = gapKnown.reduce((n, s) => n + s.weather.gapHours, 0)
  const regionCount = (x: 'All' | Region) => (r ? (x === 'All' ? r.sites.length : r.sites.filter(s => s.region === x).length) : 0)

  const pickDate = (date: string) => { const g = groups.find(x => x.date === date); if (g) setSelectedId(g.snapshots[0].id) }

  return (
    <div className={w.page} style={themeVars}>
      <header className={w.header}>
        <div className={w.headerLeft}>
          <button className={`${w.button} ${w.noPrint}`} onClick={() => router.push('/')}><ArrowLeft size={11} /> COMMAND CENTER</button>
          <FileText size={14} color={C.accent} />
          <div>
            <div className={w.headerTitle}>REPORTS</div>
            <div className={w.headerSub}>Status of all sites, a report every 6 hours</div>
          </div>
        </div>
        <div className={`${w.headerRight} ${w.noPrint}`}>
          <button className={w.button} onClick={refresh} disabled={snaps.state === 'loading'}><RefreshCw size={11} /> {snaps.state === 'loading' ? 'LOADING…' : 'REFRESH'}</button>
          <button className={`${w.button} ${w.primary}`} onClick={() => window.print()} disabled={!r}><Printer size={11} /> PRINT / SAVE PDF</button>
          <ThemeToggle />
        </div>
      </header>

      <main className={w.wrap}>
        {snaps.state === 'loading' && <p className={w.panel}>Loading the saved reports.</p>}
        {snaps.state === 'error' && <p className={w.panel} role="alert">The saved reports could not be loaded. Select Refresh to try again.</p>}
        {notice && <p className={d.notice} role="status">{notice}</p>}

        {snaps.state === 'ok' && groups.length > 0 && (
          <section className={`${w.panel} ${w.noPrint}`}>
            <h2>REPORT DAY</h2>
            <div className={d.picker} style={{ marginTop: 10 }}>
              <button className={w.button} disabled={gi < 0 || gi >= groups.length - 1} onClick={() => pickDate(groups[gi + 1].date)}>← EARLIER DAY</button>
              <label>Date
                <select value={selected?.date ?? ''} onChange={e => pickDate(e.target.value)}>
                  {groups.map(g => <option key={g.date} value={g.date}>{prettyDate(g.date)}</option>)}
                </select>
              </label>
              {group && group.snapshots.length > 1 && (
                <label>Time (MYT)
                  <select value={selectedId ?? ''} onChange={e => setSelectedId(e.target.value)}>
                    {group.snapshots.map(s => <option key={s.id} value={s.id}>{s.hour}:00</option>)}
                  </select>
                </label>
              )}
              <button className={w.button} disabled={gi <= 0} onClick={() => pickDate(groups[gi - 1].date)}>LATER DAY →</button>
            </div>
          </section>
        )}

        {selected && report.state === 'loading' && <p className={w.panel}>Loading the report for {prettyDate(selected.date)}.</p>}
        {selected && report.state === 'error' && <p className={w.panel} role="alert">The report for {prettyDate(selected.date)} could not be loaded. Select Refresh to try again.</p>}

        {r && selected && (
          <>
            <section className={w.panel}>
              <h1>Daily report, {prettyDate(r.date)}</h1>
              <p className={w.hint}>Built {mytTime(r.generatedAt)} MYT. This is a saved snapshot, not live data; times in the table are Malaysia time. {r.sites.some(s => s.weather.reason) ? 'Weather in the table is ECMWF model data (via Open-Meteo), not gauge readings; the risk level uses JPS gauge rain where one is usable. +24, +48 and +72 h show forecast rain only.' : 'Weather is Open-Meteo model data, not gauge readings.'} Weather risk is the verdict; GNSS is shown separately and never changes it.</p>
              <dl className={w.facts}>
                <div><dt>Sites</dt><dd>{r.counts.total} ({Object.entries(r.counts.byRegion).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'})</dd></div>
                <div><dt>Weather feeds</dt><dd>{r.counts.weatherOk} OK, {r.counts.weatherStale} stale, {r.counts.weatherOffline} offline</dd></div>
                <div><dt>GNSS feeds</dt><dd>{r.gnssFeedNote ?? 'All OK'}</dd></div>
                <div><dt>Alerts</dt><dd>{alertCount} on {alertSites.length} site{alertSites.length === 1 ? '' : 's'}</dd></div>
                <div><dt>Missing weather hours</dt><dd>{gapTotal} h{gapKnown.length < r.sites.length ? ` (unknown for ${r.sites.length - gapKnown.length} offline)` : ''}</dd></div>
              </dl>
            </section>

            <RecapPanel sites={r.sites} />

            <section className={w.panel}>
              <h2>ALERTS</h2>
              {alertSites.length === 0 ? <p className={w.hint}>No alerts.</p> : (
                <ul className={d.alertList}>
                  {alertSites.map(s => (
                    <li key={s.id}>
                      <b><Link href={`/station/${s.id}`}>{s.name}</Link>{s.approxCoords ? ' (approx. location)' : ''}</b>
                      <ul>{s.alerts.map((a, i) => <li key={i} style={{ border: 0, background: 'none', padding: 0 }}>{a}</li>)}</ul>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={w.panel}>
              <h2>SITES</h2>
              <div className={`${d.filters} ${w.noPrint}`} role="group" aria-label="Region">
                {REGIONS.map(x => <button key={x} className={w.button} aria-pressed={region === x} onClick={() => setRegion(x)}>{x.toUpperCase()} ({regionCount(x)})</button>)}
              </div>
              <div className={w.scroll}>
                <table className={d.wide}>
                  <thead>
                    <tr>
                      <th>Site</th><th>Weather feed</th><th>GNSS feed</th><th>Level now</th>
                      <th className={w.num}>Temp °C</th><th className={w.num}>RH %</th><th className={w.num}>Wind m/s</th><th className={w.num}>Rain 24 h mm</th>
                      <th>+24 h</th><th>+48 h</th><th>+72 h</th><th className={w.num}>Gap h</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sites.map(s => <SiteRows key={s.id} s={s} open={open === s.id} toggle={() => setOpen(open === s.id ? null : s.id)} />)}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  )
}

/** The hours before this report: how much it rained where, and which levels moved. */
function RecapPanel({ sites }: { sites: SiteReport[] }) {
  const h = recapHighlights(sites)
  if (!h) return <section className={w.panel}><h2>LAST HOURS</h2><p className={w.hint}>This report was saved before the recap was recorded.</p></section>
  const rows = sites.filter(s => s.recent).sort((a, b) => (b.recent!.rainMm ?? -1) - (a.recent!.rainMm ?? -1))
  const times = rows[0].recent!.hours.map(x => x.t.slice(11, 16))
  return (
    <section className={w.panel}>
      <h2>LAST {times.length} HOURS, {h.window} MYT</h2>
      <p className={w.hint}>
        {h.rained.length ? `Rain at ${h.rained.length} of ${rows.length} sites, most at ${h.rained[0].name} (${h.rained[0].rainMm} mm).` : h.unknown ? 'No rain recorded where the figures are complete.' : 'No rain at any site.'}{' '}
        {h.changed.length ? `Level changed: ${h.changed.map(c => `${c.name} ${LEVEL_WORD[c.from]} to ${LEVEL_WORD[c.to]}`).join(', ')}.` : 'No level changed.'}
        {h.unknown > 0 && ` Rain is incomplete for ${h.unknown} site${h.unknown === 1 ? '' : 's'}.`}
      </p>
      <div className={w.scroll}>
        <table className={d.wide}>
          <thead>
            <tr>
              <th>Site</th>{times.map(t => <th key={t} className={w.num}>to {t} mm</th>)}<th className={w.num}>Total mm</th>
              <th>Level at start</th><th>Highest since</th><th>Level now</th><th>Rain from</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(s => (
              <tr key={s.id}>
                <td className={w.name}><Link href={`/station/${s.id}`}>{s.name}</Link></td>
                {s.recent!.hours.map(x => <td key={x.t} className={w.num}>{num(x.rainMm)}</td>)}
                <td className={w.num}><b>{num(s.recent!.rainMm)}</b></td>
                <td><Level level={s.recent!.levelBefore} /></td>
                <td><Level level={s.recent!.levelPeak} /></td>
                <td><Level level={s.weather.level} /></td>
                <td>{s.recent!.source}{s.recent!.readTo && <span className={d.subtle}>read to {s.recent!.readTo.slice(11, 16)}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function SiteRows({ s, open, toggle }: { s: SiteReport; open: boolean; toggle: () => void }) {
  const wx = s.weather
  const points = hourlySeries(s)
  return (
    <Fragment>
      <tr>
        <td className={w.name}>
          <button className={`${d.expand} ${w.noPrint}`} onClick={toggle} aria-expanded={open} aria-label={`Hourly view for ${s.name}`}>{open ? '▾' : '▸'}</button>
          <Link href={`/station/${s.id}`}>{s.name}</Link>{s.approxCoords ? ' (approx. location)' : ''}
        </td>
        <td><b className={feedClass(wx.feed)}>{wx.feed}</b><span className={d.subtle}>{wx.latestAt ? `${mytTime(wx.latestAt)} MYT` : NA}</span></td>
        <td>
          {s.gnss.feed === 'AWAITING'
            ? <span className={d.dim}>Awaiting live GNSS data</span>
            : <><b className={feedClass(s.gnss.feed)}>{s.gnss.feed}</b><span className={d.subtle}>{s.gnss.lastAt ? `last ${s.gnss.lastAt}` : NA}</span></>}
        </td>
        <td><Level level={wx.level} />{wx.level && wx.basis === 'rain rule' && <span className={d.subtle}>rain rule</span>}</td>
        <td className={w.num}>{num(wx.now?.tempC)}</td>
        <td className={w.num}>{num(wx.now?.rhPct)}</td>
        <td className={w.num}>{num(wx.now?.windMs)}</td>
        <td className={w.num}>{num(wx.rainPast24hMm)}</td>
        {wx.forecast.map(f => <td key={f.lead} className={d.small}>{windowCell(f)}</td>)}
        <td className={w.num}>{wx.feed === 'OFFLINE' ? NA : wx.gapHours}</td>
      </tr>
      {open && (
        <tr className={d.chartRow}>
          <td colSpan={12}>
            {points.length > 0
              ? <div className={d.chartBox}><HourlyChart points={points} /></div>
              : <p className={d.none}>{wx.feed === 'OFFLINE' ? 'No weather data for this site.' : 'Hourly data not stored for this report.'}</p>}
          </td>
        </tr>
      )}
    </Fragment>
  )
}
