import { describe, it, expect, afterEach, vi } from 'vitest'
import type { DailyReport } from './dailyReport'
import { handleRun, isAuthorised } from './dailyReportRun'
import { metaOf, type ReportStore } from './reportStore'
import { StorageNotConfiguredError } from './reportStoreDefault'

describe('isAuthorised', () => {
  it('rejects when no key is configured, even for "Bearer undefined"', () => {
    expect(isAuthorised('Bearer undefined', undefined)).toBe(false)
    expect(isAuthorised('Bearer ', '')).toBe(false)
  })
  it('rejects a missing, malformed or wrong header, whatever its length', () => {
    expect(isAuthorised(null, 'secret')).toBe(false)
    expect(isAuthorised('secret', 'secret')).toBe(false)
    expect(isAuthorised('Bearer wrong', 'secret')).toBe(false)
    expect(isAuthorised('Bearer a-much-longer-wrong-value', 'secret')).toBe(false)
  })
  it('accepts the exact bearer key', () => {
    expect(isAuthorised('Bearer secret', 'secret')).toBe(true)
  })
})

const report: DailyReport = {
  date: '2026-12-18', generatedAt: '2026-12-17T23:05:00.000Z', sites: [],
  counts: { total: 11, byRegion: {}, weatherOk: 11, weatherStale: 0, weatherOffline: 0, gnssOk: 0, gnssStale: 0, gnssOffline: 0, gnssAwaiting: 0 },
  gnssFeedNote: null,
}
function memStore(): ReportStore & { saved: DailyReport[] } {
  const saved: DailyReport[] = []
  return {
    saved,
    put: async r => { saved.push(r); return { id: '2026-12-18T07', date: '2026-12-18', hour: '07' } },
    list: async () => [], get: async () => null, remove: async () => {},
  }
}
afterEach(() => { vi.restoreAllMocks() })

const extra = { summarise: async () => ({ text: 'ok', note: '' }), now: () => 0 }

describe('handleRun', () => {
  const req = (auth?: string, method = 'GET') => new Request('http://localhost/api/daily-report/run', { method, headers: auth ? { authorization: auth } : {} })

  it('returns 401 and builds nothing without the right secret (fails closed)', async () => {
    const store = memStore(); let collected = 0
    const deps = { ...extra, secret: undefined, collect: async () => { collected++; return report }, store: () => store }
    expect((await handleRun(req('Bearer undefined'), deps)).status).toBe(401)
    expect((await handleRun(req('Bearer anything'), deps)).status).toBe(401)
    expect((await handleRun(req(), { ...deps, secret: 'secret' })).status).toBe(401)
    expect((await handleRun(req('Bearer wrong'), { ...deps, secret: 'secret' })).status).toBe(401)
    expect(collected).toBe(0)
    expect(store.saved).toEqual([])
  })

  it.each(['GET', 'POST'])('builds and stores the snapshot on %s with the right secret', async method => {
    const store = memStore()
    const res = await handleRun(req('Bearer secret', method), { ...extra, secret: 'secret', collect: async () => report, store: () => store })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, id: '2026-12-18T07', date: '2026-12-18' })
    expect(store.saved).toEqual([{ ...report, briefing: { headline: '0 of 0 sites at High weather risk', watch: [], changes: null }, summary: { text: 'ok', note: '' } }])
  })

  it('returns 500, not ok, when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = { ...memStore(), put: async () => { throw new Error('disk full') } }
    const res = await handleRun(req('Bearer secret'), { ...extra, secret: 'secret', collect: async () => report, store: () => store })
    expect(res.status).toBe(500)
    expect((await res.json()).ok).toBe(false)
  })

  it('says how to fix missing storage', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await handleRun(req('Bearer secret'), {
      ...extra, secret: 'secret', collect: async () => report,
      store: () => { throw new StorageNotConfiguredError('No storage configured: set BLOB_READ_WRITE_TOKEN (create a Blob store in the Vercel project)') },
    })
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.ok).toBe(false)
    expect(body.error).toContain('BLOB_READ_WRITE_TOKEN')
  })

  it('returns 500 when the report cannot be collected', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = memStore()
    const res = await handleRun(req('Bearer secret'), { ...extra, secret: 'secret', collect: async () => { throw new Error('boom') }, store: () => store })
    expect(res.status).toBe(500)
    expect((await res.json()).ok).toBe(false)
    expect(store.saved).toEqual([])
  })
})

describe('handleRun summary', () => {
  const req = () => new Request('http://localhost/api/daily-report/run', { headers: { authorization: 'Bearer secret' } })
  const run = async (over: Partial<Parameters<typeof handleRun>[1] & object>) => {
    const store = memStore()
    const res = await handleRun(req(), { ...extra, secret: 'secret', collect: async () => ({ ...report }), store: () => store, ...over })
    return { res, saved: store.saved[0] }
  }

  it('gives the summariser the full budget', async () => {
    const summarise = vi.fn(async () => ({ text: 't', note: '' }))
    await run({ summarise })
    expect(summarise).toHaveBeenCalledWith(expect.anything(), 15000)
  })
  it('still saves when the summariser throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { res, saved } = await run({ summarise: async () => { throw new Error('boom') } })
    expect(res.status).toBe(200)
    expect(saved.summary).toEqual({ text: null, note: 'The AI summary could not be written.' })
  })
  it('skips the summary when the report used too much of the time limit', async () => {
    const summarise = vi.fn(async () => ({ text: 't', note: '' }))
    let t = 0
    const { saved } = await run({ summarise, now: () => t, collect: async () => { t = 41000; return { ...report } } })
    expect(summarise).not.toHaveBeenCalled()
    expect(saved.summary).toEqual({ text: null, note: 'Skipped: the report took too long to leave time for the AI.' })
  })
})

describe('handleRun cleanup', () => {
  const req = () => new Request('http://localhost/x', { headers: { authorization: 'Bearer secret' } })
  const old = ['2026-11-01T08', '2026-11-01T07'].map(metaOf)
  const deps = { ...extra, secret: 'secret', collect: async () => ({ ...report }) }
  it('deletes old hourly snapshots after saving and keeps the daily report', async () => {
    const remove = vi.fn(async () => {})
    const res = await handleRun(req(), { ...deps, store: () => ({ ...memStore(), list: async () => old, remove }) })
    expect(res.status).toBe(200)
    expect(remove).toHaveBeenCalledWith(['2026-11-01T08'])
  })
  it('deletes nothing when the save fails, and a failed cleanup does not fail the run', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const remove = vi.fn(async () => { throw new Error('no') })
    const store = { ...memStore(), list: async () => old, remove }
    expect((await handleRun(req(), { ...deps, store: () => ({ ...store, put: async () => { throw new Error('full') } }) })).status).toBe(500)
    expect(remove).not.toHaveBeenCalled()
    expect((await handleRun(req(), { ...deps, store: () => store })).status).toBe(200)
  })
})

describe('handleRun briefing', () => {
  it('compares with the newest report of yesterday and hands it to the summariser', async () => {
    const yesterday = { ...report, date: '2026-12-17' }
    const store = { ...memStore(), list: async () => [{ id: '2026-12-17T20', date: '2026-12-17', hour: '20' }], get: vi.fn(async () => yesterday) }
    const summarise = vi.fn(async (r: DailyReport) => ({ text: r.briefing!.changes ? 'compared' : 'not', note: '' }))
    await handleRun(new Request('http://localhost/x', { headers: { authorization: 'Bearer secret' } }),
      { ...extra, summarise, secret: 'secret', collect: async () => ({ ...report }), store: () => store })
    expect(store.get).toHaveBeenCalledWith('2026-12-17T20')
    expect(store.saved[0].summary!.text).toBe('compared')
  })
})
