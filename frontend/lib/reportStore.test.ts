import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { DailyReport } from './dailyReport'
import { fileStore, isSnapshotId, snapshotId, metaOf, type ReportStore } from './reportStore'

const report = (generatedAt: string, tag = 'a'): DailyReport => ({
  date: '2026-12-18', generatedAt, sites: [], gnssFeedNote: tag,
  counts: { total: 0, byRegion: {}, weatherOk: 0, weatherStale: 0, weatherOffline: 0, gnssOk: 0, gnssStale: 0, gnssOffline: 0, gnssAwaiting: 0 },
})

describe('snapshot ids', () => {
  it('uses the Kuala Lumpur date and hour', () => {
    expect(snapshotId('2026-12-17T23:05:00Z')).toBe('2026-12-18T07')
    expect(snapshotId('2026-12-18T00:05:00Z')).toBe('2026-12-18T08')
    expect(snapshotId('2026-12-17T15:59:00Z')).toBe('2026-12-17T23')
    expect(snapshotId(new Date('2026-12-17T23:05:00Z'))).toBe('2026-12-18T07')
  })
  it('accepts only the id shape', () => {
    expect(isSnapshotId('2026-12-18T07')).toBe(true)
    for (const bad of ['2026-12-18', '../x', '2026-12-18T7', '', '2026-12-18T07.json', '../2026-12-18T07'])
      expect(isSnapshotId(bad)).toBe(false)
  })
  it('splits an id into date and hour', () => {
    expect(metaOf('2026-12-18T07')).toEqual({ id: '2026-12-18T07', date: '2026-12-18', hour: '07' })
  })
})

describe('fileStore', () => {
  let dir: string
  let store: ReportStore
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-')); store = fileStore(dir) })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('puts a report under its snapshot id', async () => {
    const meta = await store.put(report('2026-12-17T23:05:00Z'))
    expect(meta).toEqual({ id: '2026-12-18T07', date: '2026-12-18', hour: '07' })
    expect(fs.existsSync(path.join(dir, '2026-12-18T07.json'))).toBe(true)
  })
  it('keeps one file when the same hour is saved twice', async () => {
    await store.put(report('2026-12-17T23:05:00Z', 'first'))
    await store.put(report('2026-12-17T23:40:00Z', 'second'))
    expect(fs.readdirSync(dir)).toEqual(['2026-12-18T07.json'])
    expect((await store.get('2026-12-18T07'))!.gnssFeedNote).toBe('second')
  })
  it('lists newest first and ignores unrelated files', async () => {
    await store.put(report('2026-12-18T05:00:00Z'))   // 13:00 on the 18th
    await store.put(report('2026-12-17T23:00:00Z'))   // 07:00 on the 18th
    await store.put(report('2026-12-18T23:00:00Z'))   // 07:00 on the 19th
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'x')
    fs.writeFileSync(path.join(dir, '2026-12-18.md'), 'x')
    fs.writeFileSync(path.join(dir, '.DS_Store'), 'x')
    expect((await store.list()).map(m => m.id)).toEqual(['2026-12-19T07', '2026-12-18T13', '2026-12-18T07'])
  })
  it('lists nothing when the folder does not exist yet', async () => {
    expect(await fileStore(path.join(dir, 'missing')).list()).toEqual([])
  })
  it('removes the given snapshots only; an unknown or unsafe id is ignored', async () => {
    await store.put(report('2026-12-17T23:00:00Z'))
    await store.put(report('2026-12-18T05:00:00Z'))
    await store.remove(['2026-12-18T07', '2026-01-01T07', '../secret'])
    expect(fs.readdirSync(dir)).toEqual(['2026-12-18T13.json'])
  })
  it('round-trips a report', async () => {
    const r = report('2026-12-17T23:05:00Z')
    await store.put(r)
    expect(await store.get('2026-12-18T07')).toEqual(r)
  })
  it('returns null for an unknown id, an unsafe id and a broken file', async () => {
    expect(await store.get('2026-12-19T07')).toBeNull()
    fs.writeFileSync(path.join(path.dirname(dir), 'secret.json'), '{"leak":true}')
    expect(await store.get('../secret')).toBeNull()
    fs.rmSync(path.join(path.dirname(dir), 'secret.json'))
    fs.writeFileSync(path.join(dir, '2026-12-20T07.json'), '{not json')
    expect(await store.get('2026-12-20T07')).toBeNull()
  })
})
