// Guard for the AI summary on the report page. It lowers the risk of invented content; it cannot prove the text is right
// (for example it does not catch a real number attached to the wrong station), so the page still labels the text as AI.

export const MAX_NARRATIVE_CHARS = 800

// Things the report data never contains: thresholds, causes, predictions, advice and safety judgements
const NOT_IN_DATA = /\b(threshold|recommend\w*|should|must|advis\w*|because|due to|caus\w*|failure|outage|malfunction|likely|may|might|could|suggest\w*|indicat\w*|evacuat\w*|stable|stability|safe\w*|normal|schedule|maintain\w*)\b/i

// "one" is left out because it is also an ordinary word
const SPELLED = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty']
const SPELLED_RE = new RegExp(`\\b(${SPELLED.join('|')})\\b`, 'gi')

// The 5-day figures are today plus a 4-day forecast, so they must never be told as something that already happened
const FORECAST_AS_HISTORY = /\bpersist\w*|\b(?:have|has|had) been\b|\b(?:past|last|previous|preceding) (?:five|5) days\b/i

const numbers = (text: string) => [
  ...(text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number),
  ...(text.match(SPELLED_RE) ?? []).map(w => SPELLED.indexOf(w.toLowerCase()) + 2),
]

/** Returns why the text must be rejected, or null when it passes. */
export function checkNarrative(text: string, facts: string): string | null {
  const t = text.trim()
  if (!t) return 'empty'
  if (t.length > MAX_NARRATIVE_CHARS) return 'too long'
  const banned = t.match(NOT_IN_DATA)
  if (banned) return `wording not supported by the data: "${banned[0]}"`
  const history = t.match(FORECAST_AS_HISTORY)
  if (history) return `forecast described as past: "${history[0]}"`
  const allowed = new Set(numbers(facts))
  const unknown = numbers(t).find(n => !allowed.has(n))
  return unknown === undefined ? null : `number not in the data: ${unknown}`
}
