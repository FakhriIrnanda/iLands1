'use client'
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { useMap } from 'react-leaflet'
import { coverage, makeSampler, type GridSet } from '@/lib/wxField'

// Wind particles drawn on a canvas inside the map. Same look as the standalone world map: thin trails
// that fade out, coloured by speed. Speeds here are local (Cameron winds are mostly 0-6 m/s).
const BASE_PX_PER_MS = 0.17    // screen pixels per drawn frame per (m/s) at 1x
const FRAME_MS = 30              // draw about 30 times a second, so the speed is the same on 60 Hz and 120 Hz screens
const MAX_AGE = 90              // frames
const FADE = 0.955              // lower = shorter trails
export const WIND_COLOURS: [number, string][] = [
  [0, '#7fb8ff'], [1, '#5fe0e8'], [2, '#7cf08a'], [3, '#e6f06a'], [4.5, '#ffc24d'], [6, '#ff8a4d'], [8, '#ff4d6d'], [11, '#ff7be5'],
]
export const WIND_LEGEND_MAX = 12
export const windGradient = () =>
  `linear-gradient(to right, ${WIND_COLOURS.map(([v, c]) => `${c} ${(v / WIND_LEGEND_MAX * 100).toFixed(1)}%`).join(', ')})`

interface P { lat: number; lon: number; plat: number; plon: number; age: number }

export default function WindParticles({ set, hour, speed, enabled }: { set: GridSet; hour: number; speed: number; enabled: boolean }) {
  const map = useMap()
  const live = useRef({ speed, enabled, set })
  live.current.speed = speed; live.current.enabled = enabled; live.current.set = set
  const wind = useRef<{ u: (lat: number, lon: number) => number; v: (lat: number, lon: number) => number } | null>(null)

  // wind field for the hour: replaced in place, particles keep flying
  useEffect(() => {
    wind.current = { u: makeSampler(set, 'u', hour), v: makeSampler(set, 'v', hour) }
  }, [set, hour])

  useEffect(() => {
    const pane = map.getPane('wxwind') ?? map.createPane('wxwind')
    pane.style.zIndex = '450'; pane.style.pointerEvents = 'none'
    const canvas = document.createElement('canvas')
    canvas.style.position = 'absolute'; canvas.style.pointerEvents = 'none'
    pane.appendChild(canvas)
    const ctx = canvas.getContext('2d')!

    let W = 0, H = 0, parts: P[] = [], moving = false, raf = 0, last = 0, cleared = false
    let rect = { x0: 0, y0: 0, x1: 0, y1: 0 }          // visible part of the data area, in screen px

    const place = () => { L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0])) }
    const layout = () => {
      const s = map.getSize(), dpr = window.devicePixelRatio || 1
      W = s.x; H = s.y
      canvas.width = W * dpr; canvas.height = H * dpr
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px'
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineWidth = 1.4; ctx.lineCap = 'round'
      const cov = coverage(live.current.set)
      if (!cov) { parts = []; return }
      const [[a, b], [c, d]] = cov
      const p0 = map.latLngToContainerPoint([c, b]), p1 = map.latLngToContainerPoint([a, d])
      rect = { x0: Math.max(0, p0.x), y0: Math.max(0, p0.y), x1: Math.min(W, p1.x), y1: Math.min(H, p1.y) }
      place()
      const area = Math.max(0, rect.x1 - rect.x0) * Math.max(0, rect.y1 - rect.y0)
      const n = Math.min(6000, Math.round(area / 240))
      parts = Array.from({ length: n }, () => spawn({} as P))
      ctx.clearRect(0, 0, W, H)
    }
    const spawn = (p: P): P => {
      const x = rect.x0 + Math.random() * Math.max(0, rect.x1 - rect.x0), y = rect.y0 + Math.random() * Math.max(0, rect.y1 - rect.y0)
      const ll = map.containerPointToLatLng([x, y])
      p.lat = p.plat = ll.lat; p.lon = p.plon = ll.lng; p.age = Math.floor(Math.random() * MAX_AGE)
      return p
    }
    const bucket = (v: number) => { let k = 0; for (let i = 0; i < WIND_COLOURS.length; i++) if (v >= WIND_COLOURS[i][0]) k = i; return k }

    const step = (now: number) => {
      raf = requestAnimationFrame(step)
      if (now - last < FRAME_MS) return
      last = now
      const { enabled: on, speed: mult, set: cur } = live.current, F = wind.current
      if (!on) {                                        // switched off: wipe the trails, draw nothing
        if (!cleared) { ctx.clearRect(0, 0, W, H); cleared = true }
        return
      }
      if (cleared) { cleared = false; layout() }          // switched back on: start fresh
      if (!F || moving || !parts.length) return
      ctx.globalCompositeOperation = 'destination-in'
      ctx.fillStyle = `rgba(0,0,0,${FADE})`; ctx.fillRect(0, 0, W, H)
      ctx.globalCompositeOperation = 'source-over'
      const cov = coverage(cur)
      if (!cov) return
      const [[la, lo], [lb, ld]] = cov
      const ppd = 256 * Math.pow(2, map.getZoom()) / 360          // screen px per degree at the equator
      const segs: number[][] = WIND_COLOURS.map(() => [])
      for (const p of parts) {
        if (p.age++ > MAX_AGE || p.lat < la || p.lat > lb || p.lon < lo || p.lon > ld) { spawn(p); continue }
        const u = F.u(p.lat, p.lon), v = F.v(p.lat, p.lon)
        if (!Number.isFinite(u) || !Number.isFinite(v)) { spawn(p); continue }
        const cosLat = Math.max(0.2, Math.cos(p.lat * Math.PI / 180))
        p.plat = p.lat; p.plon = p.lon
        p.lon += (u * BASE_PX_PER_MS * mult) / ppd / cosLat
        p.lat += (v * BASE_PX_PER_MS * mult) / ppd
        const a = map.latLngToContainerPoint([p.plat, p.plon]), b = map.latLngToContainerPoint([p.lat, p.lon])
        if (a.x < -20 || a.x > W + 20 || a.y < -20 || a.y > H + 20) continue
        segs[bucket(Math.hypot(u, v))].push(a.x, a.y, b.x, b.y)
      }
      for (let k = 0; k < segs.length; k++) {
        const s = segs[k]; if (!s.length) continue
        ctx.strokeStyle = WIND_COLOURS[k][1]; ctx.beginPath()
        for (let i = 0; i < s.length; i += 4) { ctx.moveTo(s[i], s[i + 1]); ctx.lineTo(s[i + 2], s[i + 3]) }
        ctx.stroke()
      }
    }

    const halt = () => { moving = true; ctx.clearRect(0, 0, W, H) }
    const resume = () => { moving = false; layout() }
    map.on('movestart zoomstart', halt)
    map.on('moveend zoomend resize', resume)
    layout(); raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
      map.off('movestart zoomstart', halt); map.off('moveend zoomend resize', resume)
      canvas.remove()
    }
  }, [map])

  return null
}
