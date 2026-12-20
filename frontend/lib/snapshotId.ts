import { klDate } from './dailyReport'

// Snapshot ids, shared by the server stores and the browser. Pure: no Node imports.
// One snapshot per Kuala Lumpur date + hour, e.g. '2026-12-18T07'.

export interface SnapshotMeta { id: string; date: string; hour: string }

export const SNAPSHOT_ID = /^\d{4}-\d{2}-\d{2}T\d{2}$/

export function isSnapshotId(s: string): boolean {
  return SNAPSHOT_ID.test(s)
}

/** Kuala Lumpur date + 'T' + 2-digit Kuala Lumpur hour. */
export function snapshotId(generatedAt: string | Date): string {
  const d = typeof generatedAt === 'string' ? new Date(generatedAt) : generatedAt
  const hour = new Date(d.getTime() + 8 * 3600 * 1000).getUTCHours()
  return `${klDate(d)}T${String(hour).padStart(2, '0')}`
}

export function metaOf(id: string): SnapshotMeta {
  return { id, date: id.slice(0, 10), hour: id.slice(11, 13) }
}

/** Newest first: ids sort as text because date and hour are zero-padded. */
export function newestFirst(metas: SnapshotMeta[]): SnapshotMeta[] {
  return [...metas].sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
}
