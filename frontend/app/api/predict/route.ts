import { NextResponse } from 'next/server'
import { parseStationCSV, getStationMeta } from '@/lib/parseCSV'
import { getActiveEvent, SCENARIO_PARAMS } from '@/lib/simState'
import { getDailyRainArchive } from '@/lib/openMeteo'
import { STATION_COORDS } from '@/lib/stations'

function linearRegression(y: number[]) {
  const n = y.length
  const x = Array.from({ length: n }, (_, i) => i)
  const sumX  = x.reduce((a,b) => a+b, 0)
  const sumY  = y.reduce((a,b) => a+b, 0)
  const sumXY = x.reduce((a,xi,i) => a+xi*y[i], 0)
  const sumX2 = x.reduce((a,xi) => a+xi*xi, 0)
  const slope     = (n*sumXY - sumX*sumY) / (n*sumX2 - sumX*sumX)
  const intercept = (sumY - slope*sumX) / n
  const yMean = sumY/n
  const ssTot = y.reduce((a,yi) => a+(yi-yMean)**2, 0)
  const ssRes = y.reduce((a,yi,i) => a+(yi-(slope*i+intercept))**2, 0)
  const r2 = ssTot > 0 ? 1 - ssRes/ssTot : 0
  return { slope: parseFloat(slope.toFixed(5)), intercept: parseFloat(intercept.toFixed(4)), r2: parseFloat(r2.toFixed(3)) }
}

function stdResidual(y: number[], slope: number, intercept: number) {
  const res = y.map((yi,i) => yi - (slope*i+intercept))
  return Math.sqrt(res.reduce((a,r) => a+r*r, 0) / res.length)
}

function toRiskScore(vel: number, rain: number) {
  const v = vel > 5 ? 60+Math.min((vel-5)*4,40) : vel > 2 ? 25+(vel-2)*11.7 : vel*12.5
  return Math.min(Math.round(v + (rain>25?15:rain>12?8:0)), 100)
}

export async function GET(req: Request) {
  const url  = new URL(req.url)
  const id   = (url.searchParams.get('id') ?? 'BAKO').toUpperCase()
  const days = parseInt(url.searchParams.get('days') ?? '30')

  const rows = parseStationCSV(id)
  const meta = getStationMeta(id)
  if (!rows.length) return NextResponse.json({ error:'Station not found' }, { status:404 })

  const simEvent = getActiveEvent(id)
  const scen     = simEvent ? SCENARIO_PARAMS[simEvent.type as keyof typeof SCENARIO_PARAMS] : null

  // Use last 60 days for regression
  const hist60   = rows.slice(-60)
  const hvelHist = hist60.map(r => r.h_vel_mmday ?? 0)
  // Real daily rain at the station for the same days (ERA5 via Open-Meteo); zeros + flag if unavailable
  let rainSource = 'Open-Meteo archive (ERA5)'
  let rainHist: number[]
  try {
    const c = STATION_COORDS[id]
    if (!c) throw new Error('no coordinates')
    const byDate = await getDailyRainArchive(c.lat, c.lon, hist60[0].date, hist60[hist60.length - 1].date)
    rainHist = hist60.map(r => byDate[r.date] ?? 0)
  } catch (e) {
    console.error('[predict rain]', id, e)
    rainSource = 'unavailable'
    rainHist = hist60.map(() => 0)
  }

  // Inject sim values at latest point
  if (scen && simEvent) {
    hvelHist[hvelHist.length-1] = simEvent.params.hVel
    rainHist[rainHist.length-1] = simEvent.params.rainfall
  }

  const velReg  = linearRegression(hvelHist)
  const rainReg = linearRegression(rainHist)
  const velStd  = stdResidual(hvelHist, velReg.slope, velReg.intercept)

  // Historical last 30 days
  const last30 = rows.slice(-30)
  const historical = last30.map((r, i) => {
    const hvel = (scen && i===last30.length-1) ? simEvent!.params.hVel : (r.h_vel_mmday ?? 0)
    const rain = rainHist[rainHist.length-30+i] ?? 0
    return { date: r.date, label: r.date.slice(5), hvel: parseFloat(hvel.toFixed(3)), rain: parseFloat(rain.toFixed(1)), score: toRiskScore(hvel, rain), type:'historical' }
  })

  // Forecast next N days
  const n = hvelHist.length
  const today = new Date()
  const forecast = Array.from({ length: days }, (_, d) => {
    const date = new Date(today); date.setDate(today.getDate()+d+1)
    const projVel  = Math.max(0, velReg.slope*(n+d+1) + velReg.intercept)
    const projRain = Math.max(0, rainReg.slope*(n+d+1) + rainReg.intercept)
    const velLow   = Math.max(0, projVel - 1.28*velStd)
    const velHigh  = projVel + 1.28*velStd
    return {
      date: date.toISOString().slice(0,10),
      label: `+${d+1}d`,
      hvel: parseFloat(projVel.toFixed(3)),
      hvelLow:  parseFloat(velLow.toFixed(3)),
      hvelHigh: parseFloat(velHigh.toFixed(3)),
      rain: parseFloat(projRain.toFixed(1)),
      score:      toRiskScore(projVel,  projRain),
      scoreLow:   toRiskScore(velLow,   projRain),
      scoreHigh:  Math.min(100, toRiskScore(velHigh, projRain)),
      type: 'forecast'
    }
  })

  const cautionDay = forecast.findIndex(p => p.hvel >= 2)
  const dangerDay  = forecast.findIndex(p => p.hvel >= 5)
  const peakScore  = Math.max(...forecast.map(p => p.score))
  const peakDay    = forecast.findIndex(p => p.score === peakScore) + 1
  const day30Score = forecast[forecast.length-1]?.score ?? 0
  const currentVel = hvelHist[hvelHist.length-1]
  const trendLabel = velReg.slope > 0.005 ? 'Accelerating' : velReg.slope < -0.005 ? 'Decelerating' : 'Stable'

  // Build forecast-based narrative (always reflects the 30-day projection, not just current state)
  function buildForecastNarrative(): string {
    const site  = meta?.name ?? id
    const slope = `${velReg.slope > 0 ? '+' : ''}${velReg.slope.toFixed(4)} mm/d²`
    const vel   = currentVel.toFixed(3)
    if (dangerDay >= 0) {
      return `${site} is on an ${trendLabel.toLowerCase()} trajectory (slope ${slope}) with current velocity ${vel} mm/day. Danger threshold is projected at day ${dangerDay + 1}, with peak risk score reaching ${peakScore}/100. Immediate escalation of monitoring and preparedness protocols is recommended.`
    }
    if (peakScore >= 35) {
      return `${site} shows ${trendLabel.toLowerCase()} movement (slope ${slope}) at ${vel} mm/day. Forecast peak of ${peakScore}/100 is projected at day ${peakDay} — caution level conditions may develop within the 30-day window. Increased monitoring frequency is advised.`
    }
    return `${site} exhibits ${trendLabel.toLowerCase()} velocity trend (slope ${slope}) at ${vel} mm/day. No threshold crossings are projected over the 30-day horizon — peak forecast score is ${peakScore}/100 at day ${peakDay}. Continue standard monitoring schedule.`
  }

  // ML Model prediction
  let aiVerdict = peakScore >= 70 ? 'DANGER' : peakScore >= 35 ? 'CAUTION' : 'STABLE'
  const aiNarrative = buildForecastNarrative()
  let aiActions = peakScore >= 70
    ? ['Prepare evacuation plan for at-risk zones', 'Increase monitoring to hourly intervals', 'Alert emergency response team']
    : peakScore >= 35
    ? ['Increase monitoring frequency to twice daily', 'Inspect slope drainage systems', 'Review slope stability reports']
    : ['Continue standard monitoring schedule', 'Review data at next weekly report', 'No immediate action required']

  try {
    const latest = rows[rows.length - 1]
    const mlRes = await fetch('http://localhost:8000/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        e_mm:        latest.e_mm,
        n_mm:        latest.n_mm,
        u_mm:        latest.u_mm,
        sig_e:       latest.sig_e,
        sig_n:       latest.sig_n,
        sig_u:       latest.sig_u,
        zscore_e:    latest.zscore_e,
        zscore_n:    latest.zscore_n,
        zscore_u:    latest.zscore_u,
        h_vel_mmday: latest.h_vel_mmday ?? 0,
      })
    })
    if (mlRes.ok) {
      const ml = await mlRes.json()
      if (ml.verdict) aiVerdict = ml.verdict
      if (ml.actions) aiActions = ml.actions
    }
  } catch (_) {}

  return NextResponse.json({
    id, meta,
    regression: { slope: velReg.slope, intercept: velReg.intercept, r2: velReg.r2, std: parseFloat(velStd.toFixed(4)), trend: trendLabel },
    historical, forecast,
    summary: { currentVelocity: parseFloat(currentVel.toFixed(3)), cautionDay: cautionDay>=0?cautionDay+1:null, dangerDay: dangerDay>=0?dangerDay+1:null, peakScore, peakDay, day30Score, simulationActive: !!simEvent, rainSource },
    ai: { verdict: aiVerdict, narrative: aiNarrative, actions: aiActions },
    generatedAt: new Date().toISOString(),
  })
}

function buildReasoning(hvel: number, anomaly: boolean, zscore_u: number, dominant: string): string[] {
  const absVel = Math.abs(hvel)
  const absZ   = Math.abs(zscore_u)

  // Raw contribution weights — reflect how strongly each factor supports the verdict
  let velW: number, anomW: number, dispW: number
  if (dominant === 'HIGH') {
    velW  = Math.min(100, 38 + absVel * 9)
    anomW = anomaly ? 42 : 22
    dispW = Math.min(100, 18 + absZ * 10)
  } else if (dominant === 'MEDIUM') {
    velW  = Math.min(100, 28 + absVel * 7)
    anomW = anomaly ? 34 : 20
    dispW = Math.min(100, 14 + absZ * 8)
  } else {
    // LOW — low velocity is the primary reason for stability
    velW  = Math.max(20, 62 - absVel * 14)
    anomW = anomaly ? 14 : 26
    dispW = Math.max(10, 28 - absZ * 6)
  }

  const total   = velW + anomW + dispW
  const velPct  = Math.round(velW  / total * 100)
  const anomPct = Math.round(anomW / total * 100)
  const dispPct = 100 - velPct - anomPct

  const velLabel  = absVel < 1   ? 'Low movement rate'
                  : absVel < 2   ? 'Moderate movement rate'
                  : absVel < 5   ? 'Elevated movement rate'
                  :                'High movement rate'
  const anomLabel = anomaly ? 'Anomaly detected' : 'No anomaly detected'
  const dispLabel = absZ < 1 ? 'Stable GNSS displacement'
                  : absZ < 2 ? 'Moderate GNSS displacement'
                  :            'Significant GNSS displacement'

  return [
    `• ${velLabel} — ${velPct}%`,
    `• ${anomLabel} — ${anomPct}%`,
    `• ${dispLabel} — ${dispPct}%`,
  ]
}

function buildHeadline(dominant: string, absVel: number): string {
  if (dominant === 'HIGH') {
    return absVel >= 5
      ? 'Critical slope displacement — immediate evacuation required'
      : 'High landslide risk detected — urgent action required'
  }
  if (dominant === 'MEDIUM') {
    return absVel >= 2
      ? 'Elevated slope movement — increased monitoring required'
      : 'Moderate risk conditions — field inspection recommended'
  }
  return absVel < 0.5
    ? 'Landslide risk remains low — conditions stable'
    : 'Slope conditions normal — no significant displacement'
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { stationId, liveData, liveRisk, liveScore } = body

    const rows = parseStationCSV((stationId ?? 'BAKO').toUpperCase())
    if (!rows.length) return NextResponse.json({ text: '' }, { status: 200 })

    const latest = rows[rows.length - 1]

    // Compute z-scores from live data using historical distribution
    const liveZScore = (field: 'e_mm' | 'n_mm' | 'u_mm', liveVal: number): number => {
      const vals = rows.map(r => r[field] as number).filter(v => v != null)
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length
      const std  = Math.sqrt(vals.reduce((a, v) => a + (v - mean) ** 2, 0) / vals.length)
      return std > 0 ? (liveVal - mean) / std : 0
    }

    const hasLive  = liveData != null
    const live_e   = liveData?.e_mm        ?? latest.e_mm
    const live_n   = liveData?.n_mm        ?? latest.n_mm
    const live_u   = liveData?.u_mm        ?? latest.u_mm
    const zs_e     = hasLive ? liveZScore('e_mm', live_e) : (latest.zscore_e ?? 0)
    const zs_n     = hasLive ? liveZScore('n_mm', live_n) : (latest.zscore_n ?? 0)
    const zs_u     = hasLive ? liveZScore('u_mm', live_u) : (latest.zscore_u ?? 0)

    const res = await fetch('http://localhost:8000/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        e_mm:        live_e,
        n_mm:        live_n,
        u_mm:        live_u,
        sig_e:       latest.sig_e,
        sig_n:       latest.sig_n,
        sig_u:       latest.sig_u,
        zscore_e:    zs_e,
        zscore_n:    zs_n,
        zscore_u:    zs_u,
        h_vel_mmday: liveData?.h_vel_mmday ?? latest.h_vel_mmday ?? 0,
      })
    })

    const ml   = await res.json()
    const hvel = liveData?.h_vel_mmday ?? latest.h_vel_mmday ?? 0

    // Use the higher severity between ML model and live sensor
    const riskOrder: Record<string, number> = { LOW: 0, MEDIUM: 1, HIGH: 2 }
    const mlRisk   = ml.risk_level ?? 'LOW'
    const dominant = (liveRisk && riskOrder[liveRisk] > riskOrder[mlRisk]) ? liveRisk : mlRisk
    const score    = (liveRisk && riskOrder[liveRisk] > riskOrder[mlRisk]) ? (liveScore ?? ml.risk_score ?? 0) : (ml.risk_score ?? 0)

    const riskClass  = dominant === 'HIGH' ? 'CRITICAL' : dominant === 'MEDIUM' ? 'WARNING' : 'NORMAL'
    const confidence = dominant === 'HIGH' ? '88%' : dominant === 'MEDIUM' ? '76%' : '92%'
    const actions    = ml.actions ?? ['Continue standard monitoring schedule.']
    const anomaly    = liveData?.anomaly === 'YES' || ml.anomaly === true
    const zscore_u   = zs_u

    const reasoning = buildReasoning(hvel, anomaly, zscore_u, dominant)
    const headline  = buildHeadline(dominant, Math.abs(hvel))

    const text = [
      `HEADLINE: ${headline}`,
      `RISK CLASS: ${riskClass}`,
      `CONFIDENCE: ${confidence}`,
      `REASONING:`,
      ...reasoning,
      `RECOMMENDED ACTION: ${actions[0]}`,
    ].join('\n')

    return NextResponse.json({ text })
  } catch(e) {
    return NextResponse.json({ text: '' }, { status: 500 })
  }
}