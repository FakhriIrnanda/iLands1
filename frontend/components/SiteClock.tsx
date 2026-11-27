'use client'
import { useEffect, useState } from 'react'
import css from './MapDashboard.module.css'

// Date and time at the monitoring site (Malaysia), whatever time zone the viewer's computer is in.
const SITE = { timeZone: 'Asia/Kuala_Lumpur' }

export default function SiteClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])
  return (
    <time className={css.clock} dateTime={now.toISOString()}>
      <b>{now.toLocaleTimeString('en-GB', SITE)} <abbr title="Malaysia Time, UTC+8">MYT</abbr></b>
      <span>{now.toLocaleDateString('en-GB', { ...SITE, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
    </time>
  )
}
