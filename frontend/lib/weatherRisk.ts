// Weather risk rules — pure functions, safe on both server and client.
//
// Thresholds are taken from the antecedent-rainfall rules already used in
// app/api/multisource/route.ts (classifyRainfall: >20 mm moderate, >50 mm high
// per 24 h). Only the 24 h part is used here because the weather feed carries
// no 7-day history. Rain is the only input for now; wind/visibility do not
// affect the score.

export type WxRisk = 'LOW' | 'MEDIUM' | 'HIGH'

export const RAIN_24H_MM = { medium: 20, high: 50 }

export function classifyRain24h(mm: number): WxRisk {
  if (mm >= RAIN_24H_MM.high)   return 'HIGH'
  if (mm >= RAIN_24H_MM.medium) return 'MEDIUM'
  return 'LOW'
}

const ORDER: Record<WxRisk, number> = { LOW: 0, MEDIUM: 1, HIGH: 2 }

export function worstRisk(...rs: (WxRisk | null | undefined)[]): WxRisk {
  let worst: WxRisk = 'LOW'
  for (const r of rs) if (r && ORDER[r] > ORDER[worst]) worst = r
  return worst
}
