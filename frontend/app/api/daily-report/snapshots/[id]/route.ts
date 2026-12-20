import { getSnapshot } from '@/lib/dailyReportApi'
import { defaultStore } from '@/lib/reportStoreDefault'

export const dynamic = 'force-dynamic'

// GET /api/daily-report/snapshots/2026-12-18T07            -> the stored report as JSON
// GET /api/daily-report/snapshots/2026-12-18T07?format=md  -> the same report as Markdown
export const GET = (req: Request, { params }: { params: { id: string } }) =>
  getSnapshot(() => defaultStore(), params.id, new URL(req.url).searchParams.get('format'))
