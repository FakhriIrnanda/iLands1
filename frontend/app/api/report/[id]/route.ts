import { NextResponse } from 'next/server'
import { parseStationCSV } from '@/lib/parseCSV'
import { STATION_LIST } from '@/lib/stations'
import { getStationRisk } from '@/lib/stationRiskServer'
import { getRecentDailyRain } from '@/lib/openMeteo'
import { checkNarrative } from '@/lib/reportNarrative'
import { rainWindow, summaryFacts } from '@/lib/reportSummary'
import type { ReportPayload, ReportStation } from '@/lib/reportTypes'

export const dynamic = 'force-dynamic'

async function buildStation(s: (typeof STATION_LIST)[number]): Promise<ReportStation> {
  const [risk, rain] = await Promise.all([
    getStationRisk(s),
    getRecentDailyRain(s.lat, s.lon, 30).then(r => r.daily).catch(e => { console.error('[report rain]', s.id, e); return null }),
  ])
  const rows = parseStationCSV(s.id)
  const last7 = rows.slice(-7), prev7 = rows.slice(-14, -7)
  const avg = (r: typeof rows) => {
    const v = r.map(x => x.h_vel_mmday).filter((x): x is number => x !== null)
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
  }
  return {
    id: s.id, name: s.name, risk, rain,
    movement: {
      start: last7[0]?.date ?? '', end: last7[last7.length - 1]?.date ?? '',
      avgHVel: avg(last7) ?? 0, prevAvgHVel: avg(prev7),
      anomalyDays: last7.filter(r => r.anomaly_any === 'YES').length,
    },
  }
}

// ─── AI summary: weather only, from a fixed list of facts, rejected if it goes beyond them ───
async function writeNarrative(facts: string): Promise<ReportPayload['narrative']> {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) return { text: null, note: 'No AI key is configured.' }
  let reason = '', rejected = ''
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL ?? 'openai/gpt-oss-120b',
          max_tokens: 1200, reasoning_effort: 'low', temperature: 0.2,
          messages: [
            { role: 'system', content: 'You restate monitoring figures in plain English. Use only the facts given. Copy numbers exactly as written, including decimals; never calculate, round, total or count anything yourself. The 5-day figures are a forecast of today and the coming days, never past days. No thresholds, causes, interpretations, predictions, advice or safety judgements. Plain text, no headings, no lists. Write 2 or 3 short sentences, under 450 characters. Give the overall picture; do not repeat the figures for every station, the tables already show them.' },
            { role: 'user', content: facts },
            ...(rejected ? [{ role: 'assistant', content: rejected }, { role: 'user', content: `That text was rejected: ${reason}. Rewrite it and follow every rule.` }] : []),
          ],
        }),
        signal: AbortSignal.timeout(20000),
      })
      const data = await res.json()
      if (!res.ok) { console.error('[report] Groq error', res.status, data?.error?.message); return { text: null, note: 'The AI service did not answer.' } }
      const text: string = (data.choices?.[0]?.message?.content ?? '').trim()
      const problem = checkNarrative(text, facts)
      if (!problem) return { text, note: '' }
      reason = problem
      rejected = text
      console.warn('[report] AI summary rejected:', problem)
    } catch (e) {
      console.error('[report]', e)
      return { text: null, note: 'The AI service did not answer.' }
    }
  }
  return { text: null, note: `The AI text was rejected by the automatic check (${reason}).` }
}

export async function GET() {
  try {
    const stations = await Promise.all(STATION_LIST.map(buildStation))
    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
    const movementEnd = stations.map(s => s.movement.end).sort().pop() ?? ''
    const anyWeather = stations.some(s => s.risk || rainWindow(s.rain, today, 7))
    const narrative = anyWeather
      ? await writeNarrative(summaryFacts(stations, today))
      : { text: null, note: 'No weather data to summarise.' }
    const payload: ReportPayload = { generatedAt: new Date().toISOString(), today, movementEnd, stations, narrative }
    return NextResponse.json(payload)
  } catch (e) {
    console.error('[report]', e)
    return NextResponse.json({ error: 'Failed to generate report' }, { status: 500 })
  }
}
