import path from 'node:path'
import crypto from 'node:crypto'
import type { DailyReport } from './dailyReport'
import { collectDailyReport } from './dailyReportServer'
import { saveDailyReport } from './dailyReportSave'

// Server only. The handler behind POST /api/daily-report/run, which a daily cron job calls.
// It writes files, so it fails closed: no REPORT_API_KEY configured means nobody can run it.

/** True only for `Authorization: Bearer <key>` with a configured, non-empty key. */
export function isAuthorised(header: string | null, key: string | undefined): boolean {
  if (!key || !header) return false
  const want = Buffer.from(`Bearer ${key}`), got = Buffer.from(header)
  return want.length === got.length && crypto.timingSafeEqual(want, got)
}

export interface RunDeps {
  key: string | undefined
  dir: string
  collect: () => Promise<DailyReport>
}

const defaultDeps = (): RunDeps => ({
  key: process.env.REPORT_API_KEY,
  dir: path.join(process.cwd(), 'reports', 'daily'),
  collect: () => collectDailyReport(),
})

export async function handleRun(req: Request, deps: RunDeps = defaultDeps()): Promise<Response> {
  if (!isAuthorised(req.headers.get('authorization'), deps.key)) {
    return Response.json({ ok: false, error: 'Unauthorised' }, { status: 401 })
  }
  try {
    const report = await deps.collect()
    const files = saveDailyReport(report, deps.dir)
    return Response.json({ ok: true, date: report.date, ...files })
  } catch (e) {
    console.error('[daily-report run]', e)
    return Response.json({ ok: false, error: 'Could not build or save the report' }, { status: 500 })
  }
}
