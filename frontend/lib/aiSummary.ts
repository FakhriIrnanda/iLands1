import type { DailyReport, SiteReport } from './dailyReport'
import { checkNarrative } from './reportNarrative'

// The AI summary stored with each snapshot. Weather only, restated from a fixed list of facts, rejected if it goes
// beyond them. No file or network access here: the chat call is passed in.

export interface SummaryResult { text: string | null; note: string }
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }
export type ChatFn = (messages: ChatMessage[], signal: AbortSignal) => Promise<string>

export const SUMMARY_BUDGET_MS = 15000
export const SUMMARY_MIN_BUDGET_MS = 4000
export const SUMMARY_MAX_ATTEMPTS = 2

const SYSTEM = 'You restate weather monitoring figures in plain English. Use only the facts given. Copy numbers exactly as written, including decimals; never calculate, round, total or count anything yourself. The +24h, +48h and +72h figures are a forecast, never past days. No thresholds, causes, interpretations, predictions, advice or safety judgements. Plain text, no lists. Write 1 or 2 short sentences, under 300 characters in total. Say only which sites are at High and where the rain stands out; the page lists the rest. Never write most, mostly or majority. If changes since yesterday are given, mention them. '

const MAX_SUMMARY_CHARS = 450
const GENERALISATION = /\b(most|mostly|majority)\b/i          // a count the AI would have had to make itself

const WORD = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' } as const
const mm = (n: number | null) => (n === null ? 'unavailable' : `${n} mm`)

function line(s: SiteReport): string {
  const w = s.weather
  const now = w.level ? `${WORD[w.level]} (${w.basis === 'rain rule' ? 'backup rain rule' : 'risk model'})` : 'no level available'
  const next = w.forecast.map(f => `${f.lead} ${f.rainMm === null ? 'unavailable' : `${f.rainMm} mm${f.level ? ` ${WORD[f.level]}` : ''}`}`).join('; ')
  return `${s.name} (${s.region}): weather risk now ${now}; rain past 24 hours ${mm(w.rainPast24hMm)}; forecast rain ${next}; weather feed ${w.feed}.`
}

function changeLine(b: DailyReport['briefing']): string[] {
  if (!b?.changes) return []
  const list = b.changes.map(c => `${c.name} went from ${WORD[c.from]} to ${WORD[c.to]}`).join('; ')
  return [`Changes since yesterday: ${list || 'no site changed level'}.`]
}

/** The only input to the AI, and the list of numbers it may use. null when there is no level to talk about. */
export function summaryFacts(report: DailyReport): string | null {
  if (!report.sites.some(s => s.weather.level)) return null
  return [`Report date: ${report.date}. Number of sites: ${report.sites.length}.`, ...report.sites.map(line), ...changeLine(report.briefing),
    'Write a short summary of the weather situation.'].join('\n')
}

export async function writeSummary(report: DailyReport, chat: ChatFn | null, budgetMs: number): Promise<SummaryResult> {
  if (!chat) return { text: null, note: 'No AI key is configured.' }
  const facts = summaryFacts(report)
  if (!facts) return { text: null, note: 'No weather level to summarise.' }
  if (budgetMs < SUMMARY_MIN_BUDGET_MS) return { text: null, note: 'Skipped: not enough time left for the AI.' }

  const signal = AbortSignal.timeout(budgetMs)          // shared by all attempts
  const messages: ChatMessage[] = [{ role: 'system', content: SYSTEM }, { role: 'user', content: facts }]
  let reason = ''
  for (let attempt = 0; attempt < SUMMARY_MAX_ATTEMPTS; attempt++) {
    let text: string
    try {
      text = (await chat([...messages], signal)).trim()
    } catch (e) {
      console.error('[ai-summary]', e)
      return { text: null, note: 'The AI service did not answer.' }
    }
    const vague = text.match(GENERALISATION)
    const problem = text.length > MAX_SUMMARY_CHARS ? 'too long' : vague ? `a count you were not given: "${vague[0]}"` : checkNarrative(text, facts)
    if (!problem) return { text: text.replace(/\s+/g, ' '), note: '' }
    reason = problem
    console.warn('[ai-summary] rejected:', problem)
    messages.push({ role: 'assistant', content: text }, { role: 'user', content: `That text was rejected: ${problem}. Rewrite it and follow every rule.` })
  }
  return { text: null, note: `The AI text was rejected by the automatic check (${reason}).` }
}
