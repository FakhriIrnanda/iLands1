import crypto from 'node:crypto'
import type { DailyReport } from './dailyReport'
import { collectDailyReport } from './dailyReportServer'
import type { ReportStore } from './reportStore'
import { defaultStore, StorageNotConfiguredError } from './reportStoreDefault'

// Server only. The handler behind /api/daily-report/run, which Vercel Cron (GET) or any scheduler (GET or POST) calls.
// It stores a snapshot, so it fails closed: no CRON_SECRET configured means nobody can run it.

/** True only for `Authorization: Bearer <secret>` with a configured, non-empty secret. */
export function isAuthorised(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false
  const want = Buffer.from(`Bearer ${secret}`), got = Buffer.from(header)
  return want.length === got.length && crypto.timingSafeEqual(want, got)
}

export interface RunDeps {
  secret: string | undefined
  collect: () => Promise<DailyReport>
  store: () => ReportStore          // a factory, so a missing-storage error is caught inside the handler
}

const defaultDeps = (): RunDeps => ({
  secret: process.env.CRON_SECRET,
  collect: () => collectDailyReport(),
  store: () => defaultStore(),
})

export async function handleRun(req: Request, deps: RunDeps = defaultDeps()): Promise<Response> {
  if (!isAuthorised(req.headers.get('authorization'), deps.secret)) {
    return Response.json({ ok: false, error: 'Unauthorised' }, { status: 401 })
  }
  try {
    const store = deps.store()
    const report = await deps.collect()
    const meta = await store.put(report)
    return Response.json({ ok: true, id: meta.id, date: meta.date })
  } catch (e) {
    console.error('[daily-report run]', e)
    const error = e instanceof StorageNotConfiguredError ? e.message : 'Could not build or save the report'
    return Response.json({ ok: false, error }, { status: 500 })
  }
}
