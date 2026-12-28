import crypto from 'node:crypto'
import type { DailyReport } from './dailyReport'
import { collectDailyReport } from './dailyReportServer'
import type { ReportStore } from './reportStore'
import { SUMMARY_BUDGET_MS, writeSummary, type SummaryResult } from './aiSummary'
import { groqChat } from './aiSummaryServer'
import { buildBriefing, yesterdayOf } from './briefing'
import { addReasons } from './changeReason'
import { expiredSnapshots } from './dailyReportView'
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
  summarise: (report: DailyReport, budgetMs: number) => Promise<SummaryResult>
  now: () => number
}

/** The function limit is 60 s: past this point the report is saved without asking the AI. */
export const RUN_SUMMARY_CUTOFF_MS = 40000

const defaultDeps = (): RunDeps => ({
  secret: process.env.CRON_SECRET,
  collect: () => collectDailyReport(),
  store: () => defaultStore(),
  summarise: (report, budgetMs) => writeSummary(report, groqChat(process.env), budgetMs),
  now: Date.now,
})

// The newest stored report of the day before; a problem here only means there is nothing to compare with
async function yesterdayReport(store: ReportStore, date: string): Promise<DailyReport | null> {
  try {
    const meta = (await store.list()).find(m => m.date === yesterdayOf(date))
    return meta ? await store.get(meta.id) : null
  } catch (e) {
    console.error('[daily-report yesterday]', e)
    return null
  }
}

// Housekeeping after the save: a problem here is only logged, and the next run tries again
async function removeExpired(store: ReportStore, today: string): Promise<void> {
  try {
    const old = expiredSnapshots(await store.list(), today).slice(0, 100).map(m => m.id)
    if (old.length) await store.remove(old)
  } catch (e) {
    console.error('[daily-report cleanup]', e)
  }
}

// The summary is extra: nothing here may stop the report from being saved
async function summaryFor(report: DailyReport, started: number, deps: RunDeps): Promise<SummaryResult> {
  if (deps.now() - started > RUN_SUMMARY_CUTOFF_MS) return { text: null, note: 'Skipped: the report took too long to leave time for the AI.' }
  try {
    return await deps.summarise(report, SUMMARY_BUDGET_MS)
  } catch (e) {
    console.error('[daily-report summary]', e)
    return { text: null, note: 'The AI summary could not be written.' }
  }
}

export async function handleRun(req: Request, deps: RunDeps = defaultDeps()): Promise<Response> {
  if (!isAuthorised(req.headers.get('authorization'), deps.secret)) {
    return Response.json({ ok: false, error: 'Unauthorised' }, { status: 401 })
  }
  try {
    const store = deps.store()
    const started = deps.now()
    const report = await deps.collect()
    const previous = await yesterdayReport(store, report.date)
    report.briefing = addReasons(buildBriefing(report, previous), report)
    report.summary = await summaryFor(report, started, deps)
    const meta = await store.put(report)
    await removeExpired(store, report.date)
    return Response.json({ ok: true, id: meta.id, date: meta.date })
  } catch (e) {
    console.error('[daily-report run]', e)
    const error = e instanceof StorageNotConfiguredError ? e.message : 'Could not build or save the report'
    return Response.json({ ok: false, error }, { status: 500 })
  }
}
