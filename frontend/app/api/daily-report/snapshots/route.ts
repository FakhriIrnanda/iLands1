import { listSnapshots } from '@/lib/dailyReportApi'
import { defaultStore } from '@/lib/reportStoreDefault'

// Stored snapshots change once a day: read on each request, never at build time
export const dynamic = 'force-dynamic'

// GET /api/daily-report/snapshots -> { snapshots: [{ id, date, hour }] }, newest first
export const GET = () => listSnapshots(() => defaultStore())
