import fs from 'node:fs'
import path from 'node:path'
import type { DailyReport } from './dailyReport'
import { withCurrentIds } from './stations'
import { isSnapshotId, metaOf, newestFirst, snapshotId, type SnapshotMeta } from './snapshotId'

// Where daily report snapshots live. The id helpers are in ./snapshotId (browser-safe) and re-exported here.
export { SNAPSHOT_ID, isSnapshotId, metaOf, newestFirst, snapshotId } from './snapshotId'
export type { SnapshotMeta } from './snapshotId'

export interface ReportStore {
  put(report: DailyReport): Promise<SnapshotMeta>      // overwrites the same id
  list(): Promise<SnapshotMeta[]>                      // newest first
  get(id: string): Promise<DailyReport | null>         // null for unknown, invalid or unreadable
  remove(ids: string[]): Promise<void>                 // ignores anything that is not a snapshot id
}

export function fileStore(dir: string): ReportStore {
  return {
    async put(report) {
      const meta = metaOf(snapshotId(report.generatedAt))
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, `${meta.id}.json`), JSON.stringify(report, null, 2))
      return meta
    },
    async list() {
      let names: string[]
      try { names = fs.readdirSync(dir) } catch { return [] }
      const ids = names.filter(n => n.endsWith('.json')).map(n => n.slice(0, -5)).filter(isSnapshotId)
      return newestFirst(ids.map(metaOf))
    },
    async get(id) {
      if (!isSnapshotId(id)) return null
      try { return withCurrentIds(JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')) as DailyReport) } catch { return null }
    },
    async remove(ids) {
      for (const id of ids.filter(isSnapshotId)) fs.rmSync(path.join(dir, `${id}.json`), { force: true })
    },
  }
}
