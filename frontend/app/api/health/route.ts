/**
 * GET /api/health
 * Proxy to the ML backend's /health. Used by BackendGate to detect a cold start.
 */
export const dynamic = 'force-dynamic'

const BACKEND = process.env.WEATHER_RF_URL ?? 'http://127.0.0.1:8000'

export async function GET() {
  try {
    const res = await fetch(`${BACKEND}/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
    return Response.json({ ok: res.ok })
  } catch {
    return Response.json({ ok: false })
  }
}
