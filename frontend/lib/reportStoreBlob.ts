import { withCurrentIds } from './stations'
import { del, put, list } from '@vercel/blob'
import type { DailyReport } from './dailyReport'
import { isSnapshotId, metaOf, newestFirst, snapshotId, type ReportStore } from './reportStore'

// Server only. Snapshots as objects in a Vercel Blob store, at daily-reports/<id>.json.

const PREFIX = 'daily-reports/'
const PATHNAME = new RegExp(`^${PREFIX}(\\d{4}-\\d{2}-\\d{2}T\\d{2})\\.json$`)

/** The Blob operations the store needs, so tests can swap in a fake. */
export interface BlobClient {
  put(pathname: string, body: string): Promise<void>                      // overwrites, JSON content type
  list(prefix: string): Promise<{ pathname: string; url: string }[]>      // every page, not just the first
  readText(url: string): Promise<string | null>                           // null when it cannot be read
  del(pathnames: string[]): Promise<void>
}

export function blobStore(client: BlobClient): ReportStore {
  return {
    async put(report: DailyReport) {
      const meta = metaOf(snapshotId(report.generatedAt))
      await client.put(`${PREFIX}${meta.id}.json`, JSON.stringify(report))
      return meta
    },
    async list() {
      const items = await client.list(PREFIX)
      const ids = items.map(i => PATHNAME.exec(i.pathname)?.[1]).filter((id): id is string => !!id)
      return newestFirst(Array.from(new Set(ids)).map(metaOf))
    },
    async get(id) {
      if (!isSnapshotId(id)) return null
      const pathname = `${PREFIX}${id}.json`
      const hit = (await client.list(pathname)).find(i => i.pathname === pathname)
      if (!hit) return null
      const text = await client.readText(hit.url)
      if (text === null) return null
      try { return withCurrentIds(JSON.parse(text) as DailyReport) } catch { return null }
    },
    async remove(ids) {
      const paths = ids.filter(isSnapshotId).map(id => `${PREFIX}${id}.json`)
      if (paths.length) await client.del(paths)
    },
  }
}

export function realBlobClient(token: string): BlobClient {
  return {
    async put(pathname, body) {
      await put(pathname, body, {
        access: 'public', addRandomSuffix: false, allowOverwrite: true,
        contentType: 'application/json', cacheControlMaxAge: 60, token,
      })
    },
    async list(prefix) {
      const out: { pathname: string; url: string }[] = []
      let cursor: string | undefined
      do {
        const page = await list({ prefix, cursor, token })
        for (const b of page.blobs) out.push({ pathname: b.pathname, url: b.url })
        cursor = page.hasMore ? page.cursor : undefined
      } while (cursor)
      return out
    },
    async readText(url) {
      const res = await fetch(url, { cache: 'no-store' })
      return res.ok ? res.text() : null
    },
    async del(pathnames) {
      await del(pathnames, { token })
    },
  }
}
