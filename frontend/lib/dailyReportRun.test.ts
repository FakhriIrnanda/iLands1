import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { DailyReport } from './dailyReport'
import { handleRun, isAuthorised } from './dailyReportRun'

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
  date: '2026-12-18', generatedAt: '2026-12-18T03:00:00.000Z', sites: [],
  counts: { total: 11, byRegion: {}, weatherOk: 11, weatherStale: 0, weatherOffline: 0, gnssOk: 0, gnssStale: 0, gnssOffline: 0, gnssAwaiting: 0 },
  gnssFeedNote: null,
}
const dirs: string[] = []
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'daily-run-')); dirs.push(d); return d }
afterEach(() => { vi.restoreAllMocks(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

describe('handleRun', () => {
  const req = (auth?: string) => new Request('http://localhost/api/daily-report/run', { method: 'POST', headers: auth ? { authorization: auth } : {} })

  it('returns 401 and writes nothing without the right key (fails closed)', async () => {
    const dir = tmp(); let collected = 0
    const deps = { key: undefined, dir, collect: async () => { collected++; return report } }
    expect((await handleRun(req('Bearer anything'), deps)).status).toBe(401)
    expect((await handleRun(req(), { ...deps, key: 'secret' })).status).toBe(401)
    expect(collected).toBe(0)
    expect(fs.readdirSync(dir)).toEqual([])
  })

  it('collects, saves and reports the files with the right key', async () => {
    const dir = tmp()
    const res = await handleRun(req('Bearer secret'), { key: 'secret', dir, collect: async () => report })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ ok: true, date: '2026-12-18' })
    expect(fs.existsSync(body.md)).toBe(true)
    expect(fs.existsSync(body.json)).toBe(true)
  })

  it('returns 500 and says so when the report cannot be collected', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await handleRun(req('Bearer secret'), { key: 'secret', dir: tmp(), collect: async () => { throw new Error('boom') } })
    expect(res.status).toBe(500)
    expect((await res.json()).ok).toBe(false)
  })
})
