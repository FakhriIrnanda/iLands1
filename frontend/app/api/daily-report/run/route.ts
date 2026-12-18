import { handleRun } from '@/lib/dailyReportRun'

// Live data and a file write: run on each request only, never at build time
export const dynamic = 'force-dynamic'

// POST /api/daily-report/run   (Authorization: Bearer <REPORT_API_KEY>)
// Builds today's report and saves it to reports/daily/<date>.md and .json. Called once a day by scripts/daily-report.sh.
export const POST = (req: Request) => handleRun(req)
