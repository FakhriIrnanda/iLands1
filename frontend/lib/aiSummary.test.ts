import { describe, it, expect, vi, afterEach } from 'vitest'
import type { DailyReport, SiteReport } from './dailyReport'
import { summaryFacts, writeSummary, type ChatFn } from './aiSummary'
import type { WxRisk } from './weatherRisk'

function site(name: string, level: WxRisk | null, rain: number | null = 12.5): SiteReport {
  return {
    id: name, name, region: 'Pahang', approxCoords: false,
    weather: {
      feed: 'OK', latestAt: null, ageMin: 0, now: null, rainPast24hMm: rain, level, basis: level ? 'risk model' : null,
      forecast: [{ lead: '+24h', rainMm: 30, level: 'MEDIUM' }, { lead: '+48h', rainMm: null, level: null }, { lead: '+72h', rainMm: 4, level: 'LOW' }],
      gapHours: 0,
    },
    gnss: { feed: 'OK', lastAt: '2026-12-18', ageDays: 2 }, alerts: [],
  }
}
const report = (sites: SiteReport[]): DailyReport => ({
  date: '2026-12-20', generatedAt: '2026-12-20T00:30:00.000Z', sites,
  counts: { total: sites.length, byRegion: {}, weatherOk: 0, weatherStale: 0, weatherOffline: 0, gnssOk: 0, gnssStale: 0, gnssOffline: 0, gnssAwaiting: 0 },
  gnssFeedNote: null,
})
const good = 'Lembing is at High weather risk, with 12.5 mm of rain in the past 24 hours.'
const replies = (...texts: string[]) => { let i = 0; return vi.fn<ChatFn>(async () => texts[i++]) }
afterEach(() => vi.restoreAllMocks())

describe('summaryFacts', () => {
  it('lists each site with level, rain and forecast, and no GNSS', () => {
    const f = summaryFacts(report([site('Lembing', 'HIGH'), site('Rompin', null, null)]))!
    expect(f).toContain('Lembing (Pahang): weather risk now High (risk model); rain past 24 hours 12.5 mm')
    expect(f).toContain('+24h 30 mm Medium; +48h unavailable; +72h 4 mm Low')
    expect(f).toContain('Rompin (Pahang): weather risk now no level available; rain past 24 hours unavailable')
    expect(f).not.toMatch(/gnss|mm\/day/i)
  })
  it('is null when no site has a level', () => {
    expect(summaryFacts(report([site('Lembing', null)]))).toBeNull()
  })
})

describe('writeSummary', () => {
  const r = report([site('Lembing', 'HIGH')])
  it('says so when there is no key', async () => {
    expect(await writeSummary(r, null, 15000)).toEqual({ text: null, note: 'No AI key is configured.' })
  })
  it('does not call the AI without any level or without time', async () => {
    const chat = replies(good)
    expect((await writeSummary(report([site('Lembing', null)]), chat, 15000)).note).toBe('No weather level to summarise.')
    expect((await writeSummary(r, chat, 1000)).note).toBe('Skipped: not enough time left for the AI.')
    expect(chat).not.toHaveBeenCalled()
  })
  it('keeps a text that passes the check', async () => {
    expect(await writeSummary(r, replies(good), 15000)).toEqual({ text: good, note: '' })
  })
  it('retries once, sending back the rejected text', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const chat = replies('Lembing had 999 mm of rain.', good)
    expect((await writeSummary(r, chat, 15000)).text).toBe(good)
    const second = chat.mock.calls[1][0]
    expect(second.at(-2)).toEqual({ role: 'assistant', content: 'Lembing had 999 mm of rain.' })
    expect(second.at(-1)!.content).toMatch(/^That text was rejected/)
  })
  it('drops the text after two rejections', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const out = await writeSummary(r, replies('You should evacuate.', '999 mm.'), 15000)
    expect(out.text).toBeNull()
    expect(out.note).toMatch(/^The AI text was rejected by the automatic check/)
  })
  it('reports a failed call', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await writeSummary(r, async () => { throw new Error('429') }, 15000)).toEqual({ text: null, note: 'The AI service did not answer.' })
  })
})

describe('briefing in the summary', () => {
  it('puts the changes since yesterday in the facts', () => {
    const r = report([site('Lembing', 'HIGH')])
    r.briefing = { headline: '', watch: [], changes: [{ name: 'Lembing', from: 'MEDIUM', to: 'HIGH' }] }
    expect(summaryFacts(r)).toContain('Changes since yesterday: Lembing went from Medium to High.')
    r.briefing.changes = []
    expect(summaryFacts(r)).toContain('Changes since yesterday: no site changed level.')
  })
})

describe('summary stays short and counts nothing', () => {
  it.each(['Most sites are at Medium risk.', 'The majority are Low.', 'Selangor is mostly Low.', `Lembing is at High risk. ${'x'.repeat(450)}`])('rejects %s', async bad => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await writeSummary(report([site('Lembing', 'HIGH')]), async () => bad, 15000)).text).toBeNull()
  })
})
