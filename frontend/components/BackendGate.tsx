'use client'

import { useEffect, useState } from 'react'
import { GATE_KEY } from '@/lib/gateKey'

const DURATION_S = 20 // longest the screen can stay up
const MIN_S = 10 // shortest, so the screen can be seen even when the server is already awake
const FINISH_MS = 400 // how long the completed state stays visible
const POLL_MS = 2_000
const SWEEP_S = 4

// `until` is the share of the progress bar at which each step is ticked.
const STEPS = [
  { until: 0.2, text: 'Contacting prediction server' },
  { until: 0.45, text: 'Waking up the server' },
  { until: 0.75, text: 'Loading machine-learning model' },
  { until: 1, text: 'Preparing dashboard' },
]

// Decorative sensor points: angle (degrees clockwise from the top) and distance from the centre (% of radius).
const BLIPS = [
  { angle: 38, dist: 62 },
  { angle: 104, dist: 34 },
  { angle: 161, dist: 76 },
  { angle: 232, dist: 52 },
  { angle: 287, dist: 80 },
  { angle: 331, dist: 38 },
]

// Slope contour lines drawn under the radar sweep, from the outer foot to the summit.
const CONTOURS = [
  'M18 112C14 74 46 34 88 28s58 12 82 28 20 52 2 78-34 46-72 44-78-28-82-66Z',
  'M38 110c-2-28 24-58 54-62s40 12 60 24 12 38-2 56-26 34-52 30-58-20-60-48Z',
  'M58 106c0-18 18-38 38-40s26 12 40 20 6 24-6 34-18 22-36 18-36-14-36-32Z',
  'M78 102c2-10 12-20 24-19s14 10 22 15-1 14-9 18-10 11-20 7-19-11-17-21Z',
  'M94 99c2-4 7-8 12-6s5 6 8 9-3 6-6 7-6 4-10 1-5-7-4-11Z',
]

const CSS = `
        /* set by the script in layout.tsx, so a skipped screen is never painted while JavaScript loads */
        :root[data-gate='skip'] .gate{display:none}
        .gate{position:fixed;inset:0;z-index:9999;overflow-y:auto;display:flex;flex-direction:column;align-items:center;
          background:radial-gradient(ellipse at 50% 30%,var(--c-surface) 0%,var(--c-deep) 68%);color:var(--c-text);
          padding:24px 16px;font-family:'IBM Plex Sans',system-ui,sans-serif}
        .gate-body{margin:auto 0;width:min(380px,100%);display:flex;flex-direction:column;align-items:center}

        .scope{position:relative;flex:none;width:min(260px,68vw,36vh);aspect-ratio:1;border-radius:50%;
          border:1px solid color-mix(in srgb,var(--c-accent) 45%,transparent);
          box-shadow:0 0 60px color-mix(in srgb,var(--c-accent) 16%,transparent),inset 0 0 40px color-mix(in srgb,var(--c-accent) 10%,transparent)}
        .scope svg{position:absolute;inset:0;width:100%;height:100%}
        .scope .contour{fill:none;stroke:var(--c-accent);stroke-width:.8;stroke-dasharray:1;stroke-dashoffset:1;animation:gate-draw 2.4s ease-out forwards}
        .scope .grid{fill:none;stroke:var(--c-accent);stroke-width:.5;opacity:.2}
        .sweep{position:absolute;inset:0;border-radius:50%;animation:gate-spin ${SWEEP_S}s linear infinite;
          background:conic-gradient(transparent 0deg,transparent 260deg,color-mix(in srgb,var(--c-accent) 40%,transparent) 359deg,var(--c-accent) 360deg)}
        .blip{position:absolute;width:8px;height:8px;margin:-4px;border-radius:50%;background:var(--c-accent);opacity:.2;
          animation:gate-blip ${SWEEP_S}s ease-out infinite}

        .gate h1{font-size:30px;font-weight:600;letter-spacing:-.01em;margin:28px 0 0}
        .gate-sub{color:var(--c-muted);font-size:14px;margin:6px 0 0;text-align:center}

        .progress{width:100%;display:flex;align-items:center;gap:12px;margin-top:28px}
        .track{flex:1;height:4px;border-radius:999px;background:var(--c-elevated);overflow:hidden}
        .track div{height:100%;background:var(--c-accent);box-shadow:0 0 12px var(--c-accent);transition:width .1s linear}
        .pct{min-width:4ch;text-align:right;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums}

        .steps{list-style:none;margin:18px 0 0;padding:0;width:100%;font-size:14px}
        .steps li{display:flex;align-items:center;gap:12px;padding:5px 0;color:var(--c-muted);opacity:.55;transition:opacity .3s,color .3s}
        .steps li[data-state='past']{opacity:1}
        .steps li[data-state='now']{opacity:1;color:var(--c-text);font-weight:500}
        .mark{flex:none;width:16px;height:16px;border-radius:50%;border:1.5px solid currentColor;display:grid;place-items:center}
        li[data-state='past'] .mark{border-color:var(--c-accent);background:var(--c-accent);color:var(--c-on-accent)}
        li[data-state='past'] .mark::after{content:'';width:4px;height:7px;margin-top:-2px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg)}
        li[data-state='now'] .mark{border-color:color-mix(in srgb,var(--c-accent) 30%,transparent);border-top-color:var(--c-accent);animation:gate-spin .9s linear infinite}

        .gate-foot{width:100%;border-top:1px solid var(--c-border);margin-top:16px;padding-top:12px;display:flex;flex-wrap:wrap;
          justify-content:space-between;gap:4px 16px;color:var(--c-muted);font-size:12px;font-variant-numeric:tabular-nums}

        @keyframes gate-spin{to{transform:rotate(360deg)}}
        @keyframes gate-draw{to{stroke-dashoffset:0}}
        @keyframes gate-blip{0%{opacity:1;box-shadow:0 0 14px 3px var(--c-accent)}45%,100%{opacity:.2;box-shadow:0 0 0 0 transparent}}
        @media (prefers-reduced-motion:reduce){
          .sweep{display:none}
          .blip{animation:none;opacity:.8}
          .scope .contour{animation:none;stroke-dashoffset:0}
          li[data-state='now'] .mark{animation:none}
        }
`

/**
 * Full-screen loading screen shown when the app is first opened in a tab.
 * - Stays at least MIN_S seconds, and longer while /api/health says the backend (HF Space) is still asleep.
 * - After DURATION_S it enters the dashboard anyway.
 * - Once it has finished with the backend awake, reloads in the same tab skip it.
 */
export default function BackendGate({ children }: { children: React.ReactNode }) {
  const [done, setDone] = useState(false)
  const [elapsed, setElapsed] = useState(0) // seconds
  const [serverReady, setServerReady] = useState(false)

  useEffect(() => {
    try {
      if (sessionStorage.getItem(GATE_KEY) === '1') {
        setDone(true)
        return
      }
    } catch {}

    const start = Date.now()
    let stopped = false
    let ready = false
    let retry: ReturnType<typeof setTimeout> | undefined
    let leave: ReturnType<typeof setTimeout> | undefined

    const tick = setInterval(() => {
      const s = (Date.now() - start) / 1000
      setElapsed(s)
      if (s >= DURATION_S || (ready && s >= MIN_S)) {
        clearInterval(tick)
        leave = setTimeout(() => {
          if (ready) {
            try { sessionStorage.setItem(GATE_KEY, '1') } catch {}
          }
          setDone(true)
        }, FINISH_MS)
      }
    }, 100)

    const poll = async () => {
      try {
        const r = await fetch('/api/health', { cache: 'no-store' })
        const j = await r.json()
        if (j.ok) {
          if (!stopped) {
            ready = true
            setServerReady(true)
          }
          return
        }
      } catch {}
      if (!stopped) retry = setTimeout(poll, POLL_MS)
    }
    poll()

    return () => {
      stopped = true
      clearInterval(tick)
      clearTimeout(retry)
      clearTimeout(leave)
    }
  }, [])

  if (done) return <>{children}</>

  // the bar runs over MIN_S when the server is awake, and over DURATION_S while it is not
  const total = serverReady ? MIN_S : DURATION_S
  const progress = Math.min(elapsed / total, 1)
  const pct = Math.floor(progress * 100)
  const found = STEPS.findIndex(s => progress < s.until)
  const current = found === -1 ? STEPS.length : found // past the last index = every step ticked

  return (
    <div className="gate">
      {/* raw HTML: as a text child the quotes get escaped on the server and hydration fails */}
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      <div className="gate-body">
        <div className="scope" aria-hidden="true">
          <svg viewBox="0 0 200 200">
            {CONTOURS.map((d, i) => (
              <path key={d} className="contour" d={d} pathLength={1}
                style={{ opacity: 0.22 + i * 0.1, animationDelay: `${i * 0.25}s` }} />
            ))}
            <circle className="grid" cx="100" cy="100" r="33" />
            <circle className="grid" cx="100" cy="100" r="66" />
            <path className="grid" d="M100 0v200M0 100h200" />
          </svg>
          <div className="sweep" />
          {BLIPS.map(b => {
            const rad = (b.angle * Math.PI) / 180
            return (
              <span key={b.angle} className="blip" style={{
                left: `${(50 + Math.sin(rad) * b.dist / 2).toFixed(2)}%`,
                top: `${(50 - Math.cos(rad) * b.dist / 2).toFixed(2)}%`,
                // negative delay lines each flash up with the sweep passing over it, from the first frame
                animationDelay: `${((b.angle / 360 - 1) * SWEEP_S).toFixed(2)}s`,
              }} />
            )
          })}
        </div>

        <h1>MyLandslide</h1>
        <p className="gate-sub">Intelligent Landslide Monitoring System</p>

        <div className="progress">
          <div className="track" role="progressbar" aria-label="Loading dashboard" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <div style={{ width: `${progress * 100}%` }} />
          </div>
          <span className="pct">{pct}%</span>
        </div>

        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.text} data-state={i < current ? 'past' : i === current ? 'now' : 'next'}
              aria-current={i === current ? 'step' : undefined}>
              <span className="mark" aria-hidden="true" />
              {s.text}
            </li>
          ))}
        </ol>

        <div className="gate-foot">
          <span role="status">{serverReady ? 'Server is ready' : 'Waiting for the server'}</span>
        </div>
      </div>
    </div>
  )
}
