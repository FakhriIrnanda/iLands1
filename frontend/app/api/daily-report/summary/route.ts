import { getLatestSummary } from '@/lib/dailyReportApi'
import { defaultStore } from '@/lib/reportStoreDefault'

// Written by the run job a few times a day: read on each request, never at build time
export const dynamic = 'force-dynamic'

// GET /api/daily-report/summary -> { id, builtAt, text, note }
export const GET = () => getLatestSummary(() => defaultStore())
