import fs from 'node:fs'
import path from 'node:path'
import type { DailyReport } from './dailyReport'
import { renderDailyReportMarkdown } from './dailyReportText'

/** Writes <dir>/<date>.md and <dir>/<date>.json (creating dir). The same date is overwritten, never duplicated. */
export function saveDailyReport(report: DailyReport, dir: string): { md: string; json: string } {
  fs.mkdirSync(dir, { recursive: true })
  const md = path.join(dir, `${report.date}.md`)
  const json = path.join(dir, `${report.date}.json`)
  fs.writeFileSync(md, renderDailyReportMarkdown(report))
  fs.writeFileSync(json, JSON.stringify(report, null, 2))
  return { md, json }
}
