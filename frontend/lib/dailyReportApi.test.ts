import { describe, it, expect, vi, afterEach } from 'vitest'
import type { DailyReport } from './dailyReport'
import type { ReportStore, SnapshotMeta } from './reportStore'
import { getLatestSummary, getSnapshot, getWeek, listSnapshots } from './dailyReportApi'
import { StorageNotConfiguredError } from './reportStoreDefault'

const report: DailyReport = {
  date: '2026-12-18', generatedAt: '2026-12-17T23:05:00.000Z', sites: [],
  counts: { total: 0, byRegion: {}, weatherOk: 0, weatherStale: 0, weatherOffline: 0, gnssOk: 0, gnssStale: 0, gnssOffline: 0, gnssAwaiting: 0 },
  gnssFeedNote: null,
}
const metas: SnapshotMeta[] = [
  { id: '2026-12-18T07', date: '2026-12-18', hour: '07' },
  { id: '2026-12-17T07', date: '2026-12-17', hour: '07' },
]
function store(over: Partial<ReportStore> = {}): ReportStore & { get: ReturnType<typeof vi.fn> } {
  return {
    put: async () => metas[0],
    list: async () => metas,
    get: vi.fn(async (id: string) => (id === '2026-12-18T07' ? report : null)),
    ...over,
  } as ReportStore & { get: ReturnType<typeof vi.fn> }
}
afterEach(() => vi.restoreAllMocks())

describe('listSnapshots', () => {
  it('returns the stored ids, newest first as the store gives them', async () => {
    const res = await listSnapshots(() => store())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ snapshots: metas })
  })
  it('returns an empty list for an empty store', async () => {
    const res = await listSnapshots(() => store({ list: async () => [] }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ snapshots: [] })
  })
  it('returns 500 with a short message when storage fails, without a stack trace', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await listSnapshots(() => { throw new Error('secret token abc at /srv/x.js:1') })
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain('abc')
  })
})

describe('getSnapshot', () => {
  it.each(['../secret', '2026-12-18', ''])('rejects the id %j with 400 and never touches storage', async id => {
    const s = store()
    const res = await getSnapshot(() => s, id, null)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Invalid snapshot id' })
    expect(s.get).not.toHaveBeenCalled()
  })
  it('returns 404 for an unknown valid id', async () => {
    const res = await getSnapshot(() => store(), '2026-12-19T07', null)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'No report for this snapshot' })
  })
  it('returns the report as JSON', async () => {
    const res = await getSnapshot(() => store(), '2026-12-18T07', null)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(report)
  })
  it('returns Markdown with format=md', async () => {
    const res = await getSnapshot(() => store(), '2026-12-18T07', 'md')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8')
    expect(await res.text()).toMatch(/^# iLands daily report - 2026-12-18/)
  })
  it('returns 500 when storage fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await getSnapshot(() => store({ get: async () => { throw new Error('down') } }), '2026-12-18T07', null)
    expect(res.status).toBe(500)
    expect(typeof (await res.json()).error).toBe('string')
  })
})

describe('getWeek', () => {
  const rep = (date: string, tag = ''): DailyReport => ({ ...report, date, generatedAt: `${date}T00:00:00.000Z`, gnssFeedNote: tag })
  const idsOf = (...ids: string[]) => ids.map(id => ({ id, date: id.slice(0, 10), hour: id.slice(11) }))
  function weekStore(list: SnapshotMeta[], reports: Record<string, DailyReport | null>) {
    const calls: string[] = []
    const s: ReportStore = {
      put: async () => list[0],
      remove: async () => {},
      list: async () => list,
      get: async id => { calls.push(id); return reports[id] ?? null },
    }
    return { s, calls }
  }
  const NOW = new Date('2026-12-18T03:00:00Z')

  it('reads the newest snapshot of each date in the week, and nothing else', async () => {
    const { s, calls } = weekStore(
      idsOf('2026-12-18T07', '2026-12-17T13', '2026-12-17T07', '2026-12-16T07', '2026-12-01T07', '2026-12-19T07'),
      { '2026-12-18T07': rep('2026-12-18'), '2026-12-17T13': rep('2026-12-17'), '2026-12-16T07': rep('2026-12-16') },
    )
    const res = await getWeek(() => s, NOW)
    expect(res.status).toBe(200)
    expect(calls.sort()).toEqual(['2026-12-16T07', '2026-12-17T13', '2026-12-18T07'])
    expect((await res.json()).reportedDates).toEqual(['2026-12-16', '2026-12-17', '2026-12-18'])
  })
  it('returns an empty history for an empty store', async () => {
    const res = await getWeek(() => weekStore([], {}).s, NOW)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.reportedDates).toEqual([])
    expect(body.dates).toHaveLength(7)
  })
  it('skips a listed snapshot that cannot be read', async () => {
    const { s } = weekStore(idsOf('2026-12-18T07', '2026-12-17T07'), { '2026-12-17T07': rep('2026-12-17') })
    expect((await (await getWeek(() => s, NOW)).json()).reportedDates).toEqual(['2026-12-17'])
  })
  it('uses the Malaysian date: 23:30 UTC is already the next day', async () => {
    const { s } = weekStore([], {})
    const body = await (await getWeek(() => s, new Date('2026-12-17T23:30:00Z'))).json()
    expect(body.dates[6]).toBe('2026-12-18')
  })
  it('returns 500 without leaking the error text when storage fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await getWeek(() => { throw new Error('token abc123') }, NOW)
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain('abc123')
  })
  it('tells how to fix missing storage', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await getWeek(() => { throw new StorageNotConfiguredError('No storage configured: set BLOB_READ_WRITE_TOKEN') }, NOW)
    expect(res.status).toBe(500)
    expect((await res.json()).error).toContain('BLOB_READ_WRITE_TOKEN')
  })
})

describe('getLatestSummary', () => {
  const ids = ['2026-12-20T20', '2026-12-20T14', '2026-12-20T08', '2026-12-20T02', '2026-12-19T23', '2026-12-19T20', '2026-12-19T17', '2026-12-19T14', '2026-12-19T11']
  const withSummaries = (by: Record<string, DailyReport['summary']>, n = ids.length) => store({
    list: async () => ids.slice(0, n).map(id => ({ id, date: id.slice(0, 10), hour: id.slice(11) })),
    get: vi.fn(async (id: string) => ({ ...report, generatedAt: `${id}:00:00.000Z`, summary: by[id] })),
  })
  const body = async (s: ReportStore) => (await getLatestSummary(() => s)).json()

  it('says there are no reports', async () => {
    expect(await body(withSummaries({}, 0))).toEqual({ id: null, builtAt: null, text: null, briefing: null, note: 'No reports yet.' })
  })
  it('takes the newest snapshot that has text', async () => {
    const s = withSummaries({ '2026-12-20T20': { text: null, note: 'no answer' }, '2026-12-20T14': { text: 'hello', note: '' } })
    expect(await body(s)).toEqual({ id: '2026-12-20T14', builtAt: '2026-12-20T14:00:00.000Z', text: 'hello', briefing: null, note: '' })
  })
  it('falls back to the note of the newest, looking at eight snapshots only', async () => {
    const s = withSummaries({ '2026-12-20T20': { text: null, note: 'no answer' }, '2026-12-19T11': { text: 'old', note: '' } })
    expect(await body(s)).toMatchObject({ id: '2026-12-20T20', text: null, note: 'no answer' })
  })
  it('explains reports saved before summaries', async () => {
    expect((await body(withSummaries({}))).note).toBe('The report was saved before AI summaries existed.')
  })
  it('answers 500 when storage fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await getLatestSummary(() => { throw new Error('x') })).status).toBe(500)
  })
})
