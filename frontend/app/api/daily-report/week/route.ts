import { getWeek } from '@/lib/dailyReportApi'
import { defaultStore } from '@/lib/reportStoreDefault'

// Stored snapshots change once a day: read on each request, never at build time
export const dynamic = 'force-dynamic'

// GET /api/daily-report/week -> the 7-day history (risk level per site per day) built from the saved daily reports
export const GET = () => getWeek(() => defaultStore())
