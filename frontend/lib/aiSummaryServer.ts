import type { ChatFn } from './aiSummary'

// Server only. The Groq call behind the AI summary. null when no key is configured.
export function groqChat(env: Record<string, string | undefined>): ChatFn | null {
  const apiKey = env.GROQ_API_KEY
  if (!apiKey) return null
  return async (messages, signal) => {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: env.GROQ_MODEL ?? 'openai/gpt-oss-120b',
        max_tokens: 1200, reasoning_effort: 'low', temperature: 0.2, messages,
      }),
      signal,
      cache: 'no-store',
    })
    const data = await res.json()
    if (!res.ok) throw new Error(`Groq ${res.status}: ${data?.error?.message ?? 'no message'}`)
    return data.choices?.[0]?.message?.content ?? ''
  }
}
