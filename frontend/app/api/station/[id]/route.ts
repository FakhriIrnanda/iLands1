import { NextResponse } from 'next/server'
import { parseStationCSV, getStationMeta, STATION_COORDS } from '@/lib/parseCSV'
import { getRecentDailyRain } from '@/lib/openMeteo'
import { getActiveEvent } from '@/lib/simState'
import { isRecentRecord } from '@/lib/movementAge'
import { stationDef } from '@/lib/stations'
import { awaitingStationMeta } from '@/lib/awaitingGnss'

// Live rain at the station (Open-Meteo): last 30 days incl. today, today's total, 7-day total and peak.
// If Open-Meteo is unreachable the field is null and the page shows "unavailable" instead of invented numbers.
async function liveRain(id: string) {
  const c = STATION_COORDS[id]
  if (!c) return null
  try {
    const { daily, fetchedAt } = await getRecentDailyRain(c.lat, c.lon, 30)
    const last7 = daily.slice(-7).map(d => d.rain)
    return {
      daily,                                               // [{ date, rain }] oldest -> today
      today: daily[daily.length - 1]?.rain ?? 0,
      total7d: Math.round(last7.reduce((a, b) => a + b, 0) * 10) / 10,
      peak7d: Math.max(0, ...last7),
      source: 'ECMWF via Open-Meteo (live)',
      fetchedAt,
    }
  } catch (e) {
    console.error('[station live rain]', id, e)
    return null
  }
}

// A recorded anomaly only counts as active while the GNSS record is recent. A running simulation always counts.

// Generate alert history from anomaly rows
function generateAlerts(rows: any[], latestAnomaly: string, latestRisk: string, latestScore: number, simulated: boolean) {
  const current = simulated || isRecentRecord(rows[rows.length - 1]?.date)
  const alerts: any[] = []
  let inAlert = false
  const last90 = rows.slice(-90)

  last90.forEach((r, i) => {
    const isLast = i === last90.length - 1
    if (r.anomaly_any === 'YES' && !inAlert) {
      inAlert = true
      const severity = r.risk_score > 70 ? 'CRITICAL' : r.risk_score > 40 ? 'WARNING' : 'WATCH'
      // Last row + still anomaly = ACTIVE, otherwise Resolved
      const ongoing = isLast && latestAnomaly === 'YES'
      const isActive = ongoing && current
      alerts.push({
        id: alerts.length + 1,
        date: r.date,
        severity: isActive ? (latestScore > 70 ? 'CRITICAL' : latestScore > 40 ? 'WARNING' : 'WATCH') : severity,
        trigger: r.zscore_u > 3 ? 'Z-score exceeded 3σ threshold' :
                 r.h_vel_mmday && r.h_vel_mmday > 5 ? 'Horizontal velocity > 5mm/day' :
                 'Displacement anomaly detected',
        riskScore: isActive ? latestScore : r.risk_score,
        resolved: !ongoing,          // still ongoing in an old record: unknown, not resolved
        active: isActive,
      })
    } else if (r.anomaly_any === 'NO') {
      inAlert = false
    }
  })

  // Also add a live active alert if latest is anomaly but not captured above
  if (latestAnomaly === 'YES' && current) {
    const alreadyActive = alerts.some(a => a.active)
    if (!alreadyActive) {
      alerts.unshift({
        id: 0,
        date: rows[rows.length-1].date,
        severity: latestScore > 70 ? 'CRITICAL' : latestScore > 40 ? 'WARNING' : 'WATCH',
        trigger: 'Active anomaly — live displacement exceeding threshold',
        riskScore: latestScore,
        resolved: false,
        active: true,
      })
    }
  }

  return alerts.slice(-10).reverse()
}

// Simulate geotechnical sensors
function simulateSensors(riskScore: number, phase: string) {
  const isAnomaly = riskScore > 50
  return {
    inclinometer: {
      value: parseFloat((isAnomaly ? 2.1 + Math.random() * 1.5 : 0.3 + Math.random() * 0.4).toFixed(2)),
      unit: '°', status: isAnomaly ? 'WARNING' : 'NORMAL', label: 'Tilt Angle'
    },
    piezometer: {
      value: parseFloat((isAnomaly ? 85 + Math.random() * 20 : 45 + Math.random() * 15).toFixed(1)),
      unit: 'kPa', status: isAnomaly ? 'ELEVATED' : 'NORMAL', label: 'Pore Water Pressure'
    },
    soilMoisture: {
      value: parseFloat((isAnomaly ? 72 + Math.random() * 15 : 38 + Math.random() * 12).toFixed(1)),
      unit: '%', status: isAnomaly ? 'HIGH' : 'NORMAL', label: 'Soil Moisture'
    },
    crackMeter: {
      value: parseFloat((isAnomaly ? 3.2 + Math.random() * 2 : 0.1 + Math.random() * 0.3).toFixed(2)),
      unit: 'mm', status: isAnomaly ? 'WARNING' : 'NORMAL', label: 'Crack Width'
    },
  }
}

// System status simulation
function systemStatus() {
  return {
    gnss: { status: 'ONLINE', signal: 92 + Math.floor(Math.random() * 8), satellites: 10 + Math.floor(Math.random() * 4) },
    communication: { status: 'ONLINE', latency: 120 + Math.floor(Math.random() * 80) },
    battery: { level: 78 + Math.floor(Math.random() * 20), solar: true, charging: true },
    lastSync: new Date().toISOString(),
  }
}

export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const id = params.id.toUpperCase()
  const def = stationDef(id)
  if (!def) return NextResponse.json({ error: 'Station not found' }, { status: 404 })
  const meta = getStationMeta(id)
  if (!meta) {
    // Known station, no ground movement records yet: weather stays live, everything from GNSS says so explicitly
    return NextResponse.json({
      meta: awaitingStationMeta(def),
      awaitingGnss: true,
      timeseries: [],
      liveRain: await liveRain(id),
      last30: [],
      riskDistribution: null,
      movementIsRecent: false,
      simulationActive: !!getActiveEvent(id),
      anomalyCount: 0,
      totalDays: 0,
      alerts: [],
      systemStatus: null,
      summary: null,
    })
  }

  const allRows = parseStationCSV(id)
  const rows = allRows.slice(-365).map((r) => ({
    date: r.date,
    e: r.e_mm, n: r.n_mm, u: r.u_mm,
    e_vel: r.e_vel_mmday, n_vel: r.n_vel_mmday,
    u_vel: r.u_vel_mmday, h_vel: r.h_vel_mmday,
    zscore_e: r.zscore_e, zscore_n: r.zscore_n, zscore_u: r.zscore_u,
    anomaly: r.anomaly_any, risk: r.risk_level, score: r.risk_score,
  }))

  // Live rain (Open-Meteo) is returned separately: the GNSS records end earlier than today, so their dates do not line up with it
  const rain = await liveRain(id)
  const timeseriesWithRainfall = rows

  // Last 30 days for correlation chart
  const last30 = timeseriesWithRainfall.slice(-30)

  const riskDist = {
    LOW:    allRows.filter(r => r.risk_level === 'LOW').length,
    MEDIUM: allRows.filter(r => r.risk_level === 'MEDIUM').length,
    HIGH:   allRows.filter(r => r.risk_level === 'HIGH').length,
  }

  const latest = allRows[allRows.length - 1]
  
  // Check if simulation is active — override anomaly/risk for alert generation
  const simEvent = getActiveEvent(id)
  const liveAnomaly = simEvent ? 'YES' : latest.anomaly_any
  const liveRisk    = simEvent ? (simEvent.type === 'landslide' ? 'HIGH' : simEvent.type === 'medium' ? 'MEDIUM' : 'LOW') : latest.risk_level
  const liveScore   = simEvent ? simEvent.params.hVel > 5 ? 95 : simEvent.params.hVel > 2 ? 52 : 5 : latest.risk_score
  
  const alerts = generateAlerts(allRows, liveAnomaly, liveRisk, liveScore, !!simEvent)
  const sysStatus = systemStatus()

  // Movement trend: compare last 7 days velocity vs prev 7 days
  const last7  = allRows.slice(-7)
  const prev7  = allRows.slice(-14, -7)
  const avgVelLast = last7.reduce((s,r) => s + (r.h_vel_mmday ?? 0), 0) / 7
  const avgVelPrev = prev7.reduce((s,r) => s + (r.h_vel_mmday ?? 0), 0) / 7
  const trend = avgVelLast > avgVelPrev * 1.2 ? 'INCREASING' :
                avgVelLast < avgVelPrev * 0.8 ? 'DECREASING' : 'STABLE'

  // Rainfall influence: check if high rainfall days correlate with anomaly
  const avgRainfall7 = rain ? rain.total7d / 7 : 0
  const rainfallInfluence = avgRainfall7 > 20 ? 'DETECTED' : 'NOT DETECTED'

  // Overall status
  const overallStatus = latest.risk_score > 70 ? 'CRITICAL' :
                        latest.risk_score > 35 ? 'WARNING' : 'STABLE'

  return NextResponse.json({
    meta,
    timeseries: timeseriesWithRainfall,
    liveRain: rain,
    last30,
    riskDistribution: riskDist,
    movementIsRecent: isRecentRecord(latest.date),
    simulationActive: !!simEvent,
    anomalyCount: allRows.filter(r => r.anomaly_any === 'YES').length,
    totalDays: allRows.length,
    alerts,
    systemStatus: sysStatus,
    summary: {
      trend,
      rainfallInfluence,
      overallStatus,
      avgVel7: parseFloat(avgVelLast.toFixed(3)),
      avgRainfall7: parseFloat(avgRainfall7.toFixed(1)),
      rainSource: rain ? rain.source : 'unavailable',
    }
  })
}