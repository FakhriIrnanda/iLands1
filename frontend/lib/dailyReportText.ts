import type { DailyReport, Feed, ForecastWindow, SiteReport } from './dailyReport'

// Markdown for the daily report. Any value that is not known prints "unavailable": never 0 and never LOW.

const NA = 'unavailable'
const cell = (s: string) => s.replace(/\|/g, '\\|')
const label = (s: SiteReport) => cell(s.name + (s.approxCoords ? ' (approx. location)' : ''))
const num = (v: number | null) => (v === null ? NA : String(v))
const table = (head: string[], body: string[][]) =>
  [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...body.map(r => `| ${r.join(' | ')} |`)].join('\n')

/** 'YYYY-MM-DD HH:mm' in Kuala Lumpur time from an ISO instant. */
const myt = (iso: string | null) =>
  iso === null || Number.isNaN(Date.parse(iso)) ? NA : new Date(Date.parse(iso) + 8 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ')

const gnssFeed = (f: Feed) => (f === 'AWAITING' ? 'Awaiting live data' : f)
const windowCell = (w: ForecastWindow) => (w.rainMm === null ? NA : `${w.rainMm} mm${w.level ? ` ${w.level}` : ''}`)

export function renderDailyReportMarkdown(r: DailyReport): string {
  const out: string[] = [`# iLands daily report - ${r.date}`, '']

  out.push('## Feed status', '')
  out.push(`Weather: ${r.counts.weatherOk} OK, ${r.counts.weatherStale} stale, ${r.counts.weatherOffline} offline of ${r.counts.total} sites`, '')
  if (r.gnssFeedNote) out.push(r.gnssFeedNote, '')
  out.push(table(
    ['Site', 'Region', 'Weather feed', 'Latest data (MYT)', 'GNSS feed', 'GNSS last record'],
    r.sites.map(s => [label(s), s.region, s.weather.feed, myt(s.weather.latestAt), gnssFeed(s.gnss.feed), s.gnss.lastAt ?? 'none yet']),
  ), '')

  const recent = r.sites.filter(s => s.recent)
  if (recent.length) {
    out.push(`## Last ${recent[0].recent!.hours.length} hours (${recent[0].recent!.from.slice(11)} to ${recent[0].recent!.to.slice(11)} MYT)`, '')
    out.push(table(
      ['Site', 'Rain mm', 'Rain from', 'Level at start', 'Highest since', 'Level now'],
      recent.map(s => [label(s), num(s.recent!.rainMm), s.recent!.source, s.recent!.levelBefore ?? NA, s.recent!.levelPeak ?? NA, s.weather.level ?? NA]),
    ), '')
  }

  out.push('## Alerts', '')
  const withAlerts = r.sites.filter(s => s.alerts.length)
  if (!withAlerts.length) out.push('No alerts.')
  for (const s of withAlerts) {
    out.push(`- **${s.name}${s.approxCoords ? ' (approx. location)' : ''}**`)
    for (const a of s.alerts) out.push(`  - ${a}`)
  }
  out.push('')

  out.push('## Forecast', '')
  out.push(table(
    ['Site', 'Level now', '+24h', '+48h', '+72h', 'Gap hours'],
    r.sites.map(s => [
      label(s),
      s.weather.level ? s.weather.level + (s.weather.basis === 'rain rule' ? ' (rain rule)' : '') : NA,
      ...s.weather.forecast.map(windowCell),
      s.weather.feed === 'OFFLINE' ? NA : String(s.weather.gapHours),      // no feed: the gap count is unknown, not 0
    ]),
  ), '')

  out.push('## Latest readings', '')
  out.push(table(
    ['Site', 'Temp °C', 'RH %', 'Wind m/s', 'Rain last 24 h mm'],
    r.sites.map(s => [label(s), num(s.weather.now?.tempC ?? null), num(s.weather.now?.rhPct ?? null), num(s.weather.now?.windMs ?? null), num(s.weather.rainPast24hMm)]),
  ), '')

  return out.join('\n')
}
