import { describe, it, expect, vi } from 'vitest'
import type { DailyReport } from './dailyReport'
import { blobStore, type BlobClient } from './reportStoreBlob'

const report = (generatedAt: string, tag = 'a'): DailyReport => ({
  date: '2026-12-18', generatedAt, sites: [], gnssFeedNote: tag,
  counts: { total: 0, byRegion: {}, weatherOk: 0, weatherStale: 0, weatherOffline: 0, gnssOk: 0, gnssStale: 0, gnssOffline: 0, gnssAwaiting: 0 },
})

/** In-memory stand-in. `list` returns everything the way the real client does after following every page. */
function fakeClient(extra: string[] = []) {
  const objects = new Map<string, string>()
  const client: BlobClient & { objects: Map<string, string> } = {
    objects,
    put: vi.fn(async (pathname: string, body: string) => { objects.set(pathname, body) }),
    list: vi.fn(async (prefix: string) =>
      Array.from(objects.keys()).concat(extra).filter(p => p.startsWith(prefix)).map(p => ({ pathname: p, url: `mem://${p}` }))),
    readText: vi.fn(async (url: string) => objects.get(url.replace('mem://', '')) ?? null),
    del: vi.fn(async (paths: string[]) => { for (const p of paths) objects.delete(p) }),
  }
  return client
}

describe('blobStore', () => {
  it('writes under daily-reports/<id>.json and reads it back', async () => {
    const c = fakeClient()
    const store = blobStore(c)
    const r = report('2026-12-17T23:05:00Z')
    expect(await store.put(r)).toEqual({ id: '2026-12-18T07', date: '2026-12-18', hour: '07' })
    expect(Array.from(c.objects.keys())).toEqual(['daily-reports/2026-12-18T07.json'])
    expect(await store.get('2026-12-18T07')).toEqual(r)
  })
  it('keeps one object when the same hour is saved twice', async () => {
    const c = fakeClient()
    const store = blobStore(c)
    await store.put(report('2026-12-17T23:05:00Z', 'first'))
    await store.put(report('2026-12-17T23:50:00Z', 'second'))
    expect(c.objects.size).toBe(1)
    expect((await store.get('2026-12-18T07'))!.gnssFeedNote).toBe('second')
  })
  it('lists newest first and ignores anything that is not a snapshot', async () => {
    const c = fakeClient(['daily-reports/readme.txt', 'daily-reports/2026-12-18.json', 'daily-reports/sub/2026-12-18T07.json', 'other/2026-12-18T07.json'])
    const store = blobStore(c)
    await store.put(report('2026-12-17T23:00:00Z'))
    await store.put(report('2026-12-18T05:00:00Z'))
    await store.put(report('2026-12-18T23:00:00Z'))
    expect((await store.list()).map(m => m.id)).toEqual(['2026-12-19T07', '2026-12-18T13', '2026-12-18T07'])
  })
  it('removes only the given snapshots and never an invalid id', async () => {
    const c = fakeClient()
    const store = blobStore(c)
    await store.put(report('2026-12-17T23:00:00Z'))
    await store.put(report('2026-12-18T05:00:00Z'))
    await store.remove(['2026-12-18T07', '../secret'])
    expect(c.del).toHaveBeenCalledWith(['daily-reports/2026-12-18T07.json'])
    expect((await store.list()).map(m => m.id)).toEqual(['2026-12-18T13'])
    await store.remove([])
    expect(c.del).toHaveBeenCalledTimes(1)
  })
  it('does not call the client for an invalid id', async () => {
    const c = fakeClient()
    expect(await blobStore(c).get('../secret')).toBeNull()
    expect(c.list).not.toHaveBeenCalled()
    expect(c.readText).not.toHaveBeenCalled()
  })
  it('returns null for an unknown id', async () => {
    expect(await blobStore(fakeClient()).get('2026-12-19T07')).toBeNull()
  })
  it('returns null when the object cannot be read or is not JSON', async () => {
    const c = fakeClient()
    c.objects.set('daily-reports/2026-12-20T07.json', '{broken')
    expect(await blobStore(c).get('2026-12-20T07')).toBeNull()
    c.readText = vi.fn(async () => null)
    c.objects.set('daily-reports/2026-12-21T07.json', '{}')
    expect(await blobStore(c).get('2026-12-21T07')).toBeNull()
  })
})
