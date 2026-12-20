import { NextResponse } from 'next/server'
import { collectDailyReport } from '@/lib/dailyReportServer'
import { renderDailyReportMarkdown } from '@/lib/dailyReportText'

// Live data: run on each request only, never at build time
export const dynamic = 'force-dynamic'

// GET /api/daily-report            -> the report as JSON
// GET /api/daily-report?format=md  -> the same report as Markdown
export async function GET(req: Request) {
  const report = await collectDailyReport()
  if (new URL(req.url).searchParams.get('format') === 'md') {
    return new NextResponse(renderDailyReportMarkdown(report), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
  }
  return NextResponse.json(report)
}
