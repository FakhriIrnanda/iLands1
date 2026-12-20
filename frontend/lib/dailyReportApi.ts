import { klDate, type DailyReport } from './dailyReport'
import { renderDailyReportMarkdown } from './dailyReportText'
import { buildWeekHistory, weekDates } from './weekHistory'
import { isSnapshotId, type ReportStore, type SnapshotMeta } from './reportStore'
import { StorageNotConfiguredError } from './reportStoreDefault'

// Server only. Read-only handlers behind /api/daily-report/snapshots and /api/daily-report/snapshots/[id].
// Nothing here builds a report: it only reads what the daily job stored.

function failure(e: unknown): Response {
  console.error('[daily-report snapshots]', e)
  const error = e instanceof StorageNotConfiguredError ? e.message : 'Could not read the stored reports'
  return Response.json({ error }, { status: 500 })
}

export async function listSnapshots(store: () => ReportStore): Promise<Response> {
  try {
    return Response.json({ snapshots: await store().list() })
  } catch (e) {
    return failure(e)
  }
}

export async function getSnapshot(store: () => ReportStore, id: string, format: string | null): Promise<Response> {
  if (!isSnapshotId(id)) return Response.json({ error: 'Invalid snapshot id' }, { status: 400 })
  try {
    const report = await store().get(id)
    if (!report) return Response.json({ error: 'No report for this snapshot' }, { status: 404 })
    if (format === 'md') {
      return new Response(renderDailyReportMarkdown(report), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
    }
    return Response.json(report)
  } catch (e) {
    return failure(e)
  }
}

/** The 7-day history for the Weekly tab: the newest stored snapshot of each date in the week, summarised. */
export async function getWeek(store: () => ReportStore, now: Date = new Date()): Promise<Response> {
  try {
    const st = store()
    const today = klDate(now)
    const list = await st.list()                                   // newest first
    const metas = weekDates(today).map(date => list.find(m => m.date === date)).filter((m): m is SnapshotMeta => !!m)
    const reports = (await Promise.all(metas.map(m => st.get(m.id)))).filter((r): r is DailyReport => !!r)
    return Response.json(buildWeekHistory(reports, today))
  } catch (e) {
    return failure(e)
  }
}

const SUMMARY_LOOKBACK = 8                     // about 24 hours of 3-hourly runs

/** The newest recent AI summary for the AI Summary page, or the reason there is none. */
export async function getLatestSummary(store: () => ReportStore): Promise<Response> {
  try {
    const st = store()
    const metas = (await st.list()).slice(0, SUMMARY_LOOKBACK)
    let fallback: object | null = null
    for (const m of metas) {
      const r = await st.get(m.id)
      if (!r) continue
      if (r.summary?.text) return Response.json({ id: m.id, builtAt: r.generatedAt, text: r.summary.text, briefing: r.briefing ?? null, note: '' })
      fallback ??= { id: m.id, builtAt: r.generatedAt, text: null, briefing: r.briefing ?? null, note: r.summary?.note ?? 'The report was saved before AI summaries existed.' }
    }
    return Response.json(fallback ?? { id: null, builtAt: null, text: null, briefing: null, note: 'No reports yet.' })
  } catch (e) {
    return failure(e)
  }
}
