import { describe, it, expect, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { DailyReport } from './dailyReport'
import { saveDailyReport } from './dailyReportSave'

const report = (date: string, total = 1): DailyReport => ({
  date, generatedAt: `${date}T03:00:00.000Z`, sites: [],
  counts: { total, byRegion: {}, weatherOk: 0, weatherStale: 0, weatherOffline: 0, gnssOk: 0, gnssStale: 0, gnssOffline: 0, gnssAwaiting: 0 },
  gnssFeedNote: null,
})

const dirs: string[] = []
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'daily-report-')); dirs.push(d); return d }
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

describe('saveDailyReport', () => {
  it('writes <date>.md and <date>.json, creating the folder', () => {
    const dir = path.join(tmp(), 'nested', 'daily')
    const out = saveDailyReport(report('2026-12-18'), dir)
    expect(out.md).toBe(path.join(dir, '2026-12-18.md'))
    expect(out.json).toBe(path.join(dir, '2026-12-18.json'))
    expect(fs.readFileSync(out.md, 'utf8').startsWith('# MyLandslide daily report - 2026-12-18')).toBe(true)
  })

  it('writes JSON that parses back to the same report', () => {
    const r = report('2026-12-18', 11)
    expect(JSON.parse(fs.readFileSync(saveDailyReport(r, tmp()).json, 'utf8'))).toEqual(r)
  })

  it('overwrites the same date instead of adding files', () => {
    const dir = tmp()
    saveDailyReport(report('2026-12-18', 1), dir)
    const out = saveDailyReport(report('2026-12-18', 2), dir)
    expect(fs.readdirSync(dir).sort()).toEqual(['2026-12-18.json', '2026-12-18.md'])
    expect(JSON.parse(fs.readFileSync(out.json, 'utf8')).counts.total).toBe(2)
  })

  it('keeps a different day as its own pair of files', () => {
    const dir = tmp()
    saveDailyReport(report('2026-12-18'), dir)
    saveDailyReport(report('2026-12-19'), dir)
    expect(fs.readdirSync(dir)).toHaveLength(4)
  })
})
