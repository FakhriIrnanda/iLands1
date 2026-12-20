import { handleRun } from '@/lib/dailyReportRun'

// Live data and a storage write: run on each request only, never at build time
export const dynamic = 'force-dynamic'
export const maxDuration = 60

// GET or POST /api/daily-report/run   (Authorization: Bearer <CRON_SECRET>)
// Builds the report and stores one snapshot per Kuala Lumpur date + hour (the same hour overwrites).
// Vercel Cron calls it with GET once a day (see vercel.json); scripts/daily-report.sh and external schedulers can use either method.
export const GET = (req: Request) => handleRun(req)
export const POST = (req: Request) => handleRun(req)
