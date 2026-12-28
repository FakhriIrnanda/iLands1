import { describe, it, expect } from 'vitest'
import type { WeatherPayload, WxDay, WxHour } from './weatherTypes'
import type { StationRisk } from './stationRisk'
import { fakeRisk } from './riskSimFake'
import {
  buildDailyReport, classifyGnssFeed, classifyWeatherFeed, countGapHours, klDate,
  type SiteInput,
} from './dailyReport'

const NOW = new Date('2026-12-18T03:00:00Z')                       // 11:00 on 2026-12-18 in Kuala Lumpur
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60000).toISOString()

const hour = (i: number, over: Partial<WxHour> = {}): WxHour =>
  ({ t: `h${i}`, temp: 26, rh: 85, vis: 10, rain: 0.5, wind: 2, dir: 90, ...over })
const days = (rain: (number | null)[] = [5, 6, 7], risk: (WxDay['risk'])[] = ['LOW', 'LOW', 'LOW']): WxDay[] =>
  [0, 1, 2, 3, 4].map(k => ({ label: k ? `d${k}` : 'Today', lead: `+${(k + 1) * 24}h`, rain24: k < rain.length ? rain[k] : 1, risk: k < risk.length ? risk[k] : 'LOW' }))
const wx = (over: Partial<WeatherPayload> = {}): WeatherPayload => ({
  stationId: 'X', lat: 0, lon: 0, fetchedAt: minutesAgo(30), nowTime: '2026-12-18T11:00',
  current: hour(0, { temp: 27.5, rh: 88, wind: 1.5 }),
  past: Array.from({ length: 24 }, (_, i) => hour(i)),
  forecast: Array.from({ length: 144 }, (_, i) => hour(i)),
  soil: [], days: days(), weatherRisk: 'LOW', missingHours: 0, ...over,
})
const risk = (level: StationRisk['level'] = 'LOW'): StationRisk =>
  ({ level, rainDay: 1, basis: 'risk model', next: [] })
const site = (id: string, region: 'Cameron Highlands' | 'Selangor', over: Partial<SiteInput> = {}): SiteInput => ({
  def: { id, name: `Site ${id}`, region }, weather: wx(), risk: risk(), gnssLastAt: null, gnssAnomaly: false, ...over,
})

describe('klDate', () => {
  it('uses the Kuala Lumpur date, not the server date', () => {
    expect(klDate(new Date('2026-12-17T17:30:00Z'))).toBe('2026-12-18')
    expect(klDate(new Date('2026-12-17T15:59:00Z'))).toBe('2026-12-17')
  })
})

describe('days ahead', () => {
  it('shows rain without a level or an alert when the risk model made the level', () => {
    const sim = fakeRisk('LOW', null)
    const s = buildDailyReport([site('A', 'Selangor', { risk: sim, weather: wx({ days: days([60, 6, 7], ['HIGH', 'LOW', 'LOW']) }) })], NOW).sites[0]
    expect(s.weather.forecast[0]).toEqual({ lead: '+24h', rainMm: 60, level: null })
    expect(s.alerts.join()).not.toContain('+24h')
    expect(s.weather.reason).toContain('chance of extreme rain')
  })
})

describe('feed classification', () => {
  it('weather: fresh, stale and offline', () => {
    expect(classifyWeatherFeed(minutesAgo(119), NOW)).toBe('OK')
    expect(classifyWeatherFeed(minutesAgo(121), NOW)).toBe('STALE')
    expect(classifyWeatherFeed(null, NOW)).toBe('OFFLINE')
  })
  it('gnss: ok, stale, offline and awaiting', () => {
    expect(classifyGnssFeed('2026-12-12', NOW)).toBe('OK')
    expect(classifyGnssFeed('2026-12-10', NOW)).toBe('STALE')
    expect(classifyGnssFeed('2026-11-17', NOW)).toBe('OFFLINE')
    expect(classifyGnssFeed(null, NOW)).toBe('AWAITING')
  })
})

describe('countGapHours', () => {
  it('counts missing temp or rain in the past 24 h and the next 72 h only', () => {
    const w = wx()
    w.past[3] = hour(3, { rain: null }); w.past[9] = hour(9, { rain: null })
    w.forecast[71] = hour(71, { temp: null })      // inside the 72 h
    w.forecast[72] = hour(72, { temp: null })      // outside
    expect(countGapHours(w)).toBe(3)
  })
})

describe('buildDailyReport', () => {
  const eleven = [
    ...['RNGT', 'TNRT', 'BRCH', 'HKNT', 'RLTR'].map(id => site(id, 'Cameron Highlands', { gnssLastAt: '2026-12-08' })),
    ...['FT01', 'FT29', 'FT31', 'FT55A', 'FT55B', 'FT68'].map(id => site(id, 'Selangor')),
  ]

  it('reports 11 sites, 5 in Cameron Highlands and 6 in Selangor', () => {
    const r = buildDailyReport(eleven, NOW)
    expect(r.date).toBe('2026-12-18')
    expect(r.counts.total).toBe(11)
    expect(r.counts.byRegion).toEqual({ 'Cameron Highlands': 5, Selangor: 6 })
    expect(r.counts.weatherOk).toBe(11)
    expect(r.counts.gnssStale).toBe(5)
    expect(r.counts.gnssAwaiting).toBe(6)
  })

  it('never turns a missing forecast window into 0 mm or LOW', () => {
    const r = buildDailyReport([site('A', 'Selangor', { weather: wx({ days: days([null, 3, 4], [null, 'LOW', 'LOW']) }) })], NOW)
    expect(r.sites[0].weather.forecast[0]).toEqual({ lead: '+24h', rainMm: null, level: null })
    expect(r.sites[0].weather.forecast[1]).toEqual({ lead: '+48h', rainMm: 3, level: 'LOW' })
  })

  it('has no level when the risk could not be computed, and says so', () => {
    const s = buildDailyReport([site('A', 'Selangor', { risk: null })], NOW).sites[0]
    expect(s.weather.level).toBeNull()
    expect(s.alerts.join(' ')).toMatch(/risk level unavailable/i)
  })

  it('treats a failed weather fetch as OFFLINE with nothing invented', () => {
    const s = buildDailyReport([site('A', 'Selangor', { weather: null })], NOW).sites[0]
    expect(s.weather.feed).toBe('OFFLINE')
    expect(s.weather.now).toBeNull()
    expect(s.weather.rainPast24hMm).toBeNull()
    expect(s.weather.forecast.every(f => f.rainMm === null && f.level === null)).toBe(true)
    expect(s.alerts.join(' ')).toMatch(/offline/i)
  })

  it('alerts on MEDIUM/HIGH now or ahead, and on data gaps', () => {
    const w = wx({ days: days([5, 60, 7], ['LOW', 'HIGH', 'LOW']) })
    w.forecast[10] = hour(10, { rain: null })
    const s = buildDailyReport([site('A', 'Selangor', { weather: w, risk: risk('MEDIUM') })], NOW).sites[0]
    const text = s.alerts.join(' | ')
    expect(text).toMatch(/MEDIUM/)
    expect(text).toMatch(/\+48h.*HIGH/)
    expect(text).toMatch(/1 hours? of missing weather data/)
    expect(s.weather.gapHours).toBe(1)
  })

  it('reports a stale feed with its age', () => {
    const s = buildDailyReport([site('A', 'Selangor', { weather: wx({ fetchedAt: minutesAgo(200) }) })], NOW).sites[0]
    expect(s.weather.feed).toBe('STALE')
    expect(s.weather.ageMin).toBe(200)
    expect(s.alerts.join(' ')).toMatch(/stale/i)
  })

  it('does not raise a GNSS anomaly alert from a stale feed, and summarises stale feeds once', () => {
    const stale = ['A', 'B', 'C', 'D', 'E'].map(id => site(id, 'Cameron Highlands', { gnssLastAt: '2026-12-08', gnssAnomaly: true }))
    const r = buildDailyReport(stale, NOW)
    for (const s of r.sites) expect(s.alerts.join(' ')).not.toMatch(/GNSS/i)
    expect(r.gnssFeedNote).toMatch(/5 stale/)
  })

  it('raises a GNSS anomaly alert when the reading is recent', () => {
    const s = buildDailyReport([site('A', 'Cameron Highlands', { gnssLastAt: '2026-12-17', gnssAnomaly: true })], NOW).sites[0]
    expect(s.gnss.feed).toBe('OK')
    expect(s.alerts.join(' ')).toMatch(/GNSS anomaly/)
  })

  it('treats a site with no GNSS reading as awaiting, not as an alert', () => {
    const r = buildDailyReport([site('A', 'Selangor')], NOW)
    expect(r.sites[0].gnss).toEqual({ feed: 'AWAITING', lastAt: null, ageDays: null })
    expect(r.sites[0].alerts).toEqual([])
    expect(r.gnssFeedNote).toMatch(/1 awaiting/)
  })

  it('calls a GNSS feed with no reading for over 30 days offline', () => {
    const r = buildDailyReport([site('A', 'Cameron Highlands', { gnssLastAt: '2026-04-04' })], NOW)
    expect(r.sites[0].gnss.feed).toBe('OFFLINE')
    expect(r.gnssFeedNote).toMatch(/1 offline/)
  })

  it('has no GNSS note when every feed is ok', () => {
    expect(buildDailyReport([site('A', 'Cameron Highlands', { gnssLastAt: '2026-12-17' })], NOW).gnssFeedNote).toBeNull()
  })

  it('carries the approximate-location flag and the current readings', () => {
    const s = buildDailyReport([{ ...site('A', 'Selangor'), def: { id: 'A', name: 'A', region: 'Selangor', approxCoords: true } }], NOW).sites[0]
    expect(s.approxCoords).toBe(true)
    expect(s.weather.now).toEqual({ tempC: 27.5, rhPct: 88, windMs: 1.5 })
    expect(s.weather.rainPast24hMm).toBe(12)         // 24 h x 0.5 mm
  })
})

describe('hourly series', () => {
  const one = (w: WeatherPayload | null) => buildDailyReport([site('A', 'Selangor', { weather: w })], NOW).sites[0]
  it('holds 24 past hours then the next 72 forecast hours', () => {
    const w = wx()
    w.past.forEach((h, i) => { h.t = `p${i}`; h.rain = i })
    w.forecast.forEach((h, i) => { h.t = `f${i}`; h.temp = 20 + i / 100 })
    const hourly = one(w).hourly!
    expect(hourly).toHaveLength(96)
    expect(hourly.slice(0, 24).every(p => p.forecast === false)).toBe(true)
    expect(hourly.slice(24).every(p => p.forecast === true)).toBe(true)
    expect(hourly[5]).toEqual({ t: 'p5', rain: 5, temp: 26, forecast: false })
    expect(hourly[95]).toEqual({ t: 'f71', rain: 0.5, temp: 20.71, forecast: true })
  })
  it('does not pad when the source has fewer hours', () => {
    const w = wx({ past: Array.from({ length: 10 }, (_, i) => hour(i)) })
    expect(one(w).hourly).toHaveLength(82)
  })
  it('is empty with no weather', () => {
    expect(one(null).hourly).toEqual([])
  })
  it('keeps a missing rain value as null, not 0', () => {
    const w = wx()
    w.past[2] = hour(2, { rain: null })
    expect(one(w).hourly![2].rain).toBeNull()
  })
})
