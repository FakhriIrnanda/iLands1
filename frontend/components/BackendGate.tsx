'use client'

import { useEffect, useRef, useState } from 'react'

const MAX_WAIT_MS = 30_000
const POLL_MS = 2_000

const STEPS = [
  { until: 5, text: 'Contacting prediction server…' },
  { until: 12, text: 'Waking up the server…' },
  { until: 22, text: 'Loading machine-learning model…' },
  { until: 30, text: 'Almost ready…' },
]

type Phase = 'loading' | 'done'

/**
 * Full-screen loading gate shown until the backend (HF Space) is awake.
 * - Polls /api/health every 2s; passes as soon as the backend answers.
 * - After 30s enters the dashboard automatically even if the backend is still asleep.
 * - Preview/demo: open any page with ?loading=demo to simulate a cold backend.
 */
export default function BackendGate({ children }: { children: React.ReactNode }) {
  const [phase, setPhase] = useState<Phase>('loading')
  const [elapsed, setElapsed] = useState(0) // seconds
  const demo = useRef(false)

  useEffect(() => {
    demo.current = new URLSearchParams(window.location.search).get('loading') === 'demo'
    try {
      if (!demo.current && sessionStorage.getItem('backend-ready') === '1') {
        setPhase('done')
        return
      }
    } catch {}

    const start = Date.now()
    let stopped = false

    const finish = (ok: boolean) => {
      if (stopped) return
      stopped = true
      // Backend ready OR 30s elapsed → enter the dashboard either way
      if (ok) {
        try { sessionStorage.setItem('backend-ready', '1') } catch {}
      }
      setPhase('done')
    }

    const tick = setInterval(() => {
      const ms = Date.now() - start
      setElapsed(Math.min(ms / 1000, MAX_WAIT_MS / 1000))
      if (ms >= MAX_WAIT_MS) finish(false)
    }, 250)

    const poll = async () => {
      if (stopped || demo.current) return
      try {
        const r = await fetch('/api/health', { cache: 'no-store' })
        const j = await r.json()
        if (j.ok) return finish(true)
      } catch {}
      setTimeout(poll, POLL_MS)
    }
    poll()

    return () => { stopped = true; clearInterval(tick) }
  }, [])

  if (phase === 'done') return <>{children}</>

  const pct = Math.min((elapsed / (MAX_WAIT_MS / 1000)) * 100, 100)
  const step = STEPS.find(s => elapsed < s.until) ?? STEPS[STEPS.length - 1]
  const remaining = Math.max(Math.ceil(MAX_WAIT_MS / 1000 - elapsed), 0)

  return (
    <div className="gate">
      <style>{`
        .gate{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;
          background:radial-gradient(circle at 50% 40%,var(--c-surface) 0%,var(--c-deep) 70%);color:var(--c-text);padding:24px;text-align:center}
        .radar{position:relative;width:120px;height:120px;margin-bottom:32px}
        .radar span{position:absolute;inset:0;border-radius:50%;border:2px solid var(--c-accent);animation:ping 2.4s ease-out infinite;opacity:0}
        .radar span:nth-child(2){animation-delay:.8s}
        .radar span:nth-child(3){animation-delay:1.6s}
        .radar i{position:absolute;left:50%;top:50%;width:14px;height:14px;margin:-7px;border-radius:50%;background:var(--c-accent);box-shadow:0 0 18px var(--c-accent)}
        @keyframes ping{0%{transform:scale(.2);opacity:.9}100%{transform:scale(1);opacity:0}}
        .bar{width:min(360px,80vw);height:6px;border-radius:999px;background:var(--c-elevated);overflow:hidden;margin:22px 0 10px}
        .bar div{height:100%;background:linear-gradient(90deg,var(--c-elevated),var(--c-accent));transition:width .25s linear}
              `}</style>

      <div className="radar"><span /><span /><span /><i /></div>
      <h1 style={{ fontSize: 22, fontWeight: 600, margin: 0 }}>MyLandslide</h1>
      <p style={{ color: 'var(--c-muted)', fontSize: 14, margin: '6px 0 0' }}>
        Intelligent Landslide Monitoring System
      </p>

      <div className="bar"><div style={{ width: `${pct}%` }} /></div>
      <p style={{ fontSize: 14, margin: 0 }}>{step.text}</p>
      <p style={{ color: 'var(--c-muted)', fontSize: 12, margin: '6px 0 0' }}>
        The server sleeps when idle — first load can take up to 30 seconds ({remaining}s)
      </p>
    </div>
  )
}
