'use client'
import { useEffect, useRef, useState } from 'react'
import { useTheme } from '@/lib/useTheme'
import css from './StationDetail.module.css'

// canvas colours per theme (base rgb at the lowest point, what height and light add, contour colours)
const PALETTE = {
  dark:  { base: [8, 20, 34],     rise: [20, 40, 56],     shade: [8, 14, 20],  minor: 'rgba(79,168,232,0.22)', major: 'rgba(79,168,232,0.65)' },
  light: { base: [206, 220, 232], rise: [34, 28, 22],     shade: [16, 14, 12], minor: 'rgba(10,99,159,0.24)',  major: 'rgba(10,99,159,0.62)' },
}

// Contour map behind the station verdict, drawn from public/terrain/<ID>.json (see scripts/fetch_terrain.py).
// If the file is missing the area stays a plain panel; nothing is invented.
interface Terrain { nx: number; ny: number; pinX: number; widthKm: number; heightKm: number; z: number[] }

const STEP = 4            // drawing resolution in px
const CONTOUR_M = 40
const MAJOR_M = 200

export default function StationTerrain({ stationId, label, detail }: { stationId: string; label: string; detail: string }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [terrain, setTerrain] = useState<Terrain | null>(null)
  const [view, setView] = useState<{ x: number; y: number; scale: number } | null>(null)
  const [missing, setMissing] = useState(false)
  const [theme] = useTheme()

  useEffect(() => {
    let cancelled = false
    setTerrain(null); setView(null); setMissing(false)
    fetch(`/terrain/${stationId}.json`)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then(t => { if (!cancelled) setTerrain(t) })
      .catch(() => { if (!cancelled) setMissing(true) })
    return () => { cancelled = true }
  }, [stationId])

  useEffect(() => {
    const el = box.current, cv = canvas.current
    if (!el || !cv) return

    const draw = () => {
      const w = el.clientWidth, h = el.clientHeight, dpr = window.devicePixelRatio || 1
      const g = cv.getContext('2d')
      if (!g || !w || !h) return
      cv.width = w * dpr; cv.height = h * dpr
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (!terrain) return

      const { nx, ny, z, pinX, widthKm, heightKm } = terrain
      const px = w / 2, py = h / 2                                               // the station sits in the middle
      // same scale both ways, large enough that the data covers the whole box
      const pxPerKm = Math.max(w / widthKm, h / heightKm, px / (pinX * widthKm), (w - px) / ((1 - pinX) * widthKm))

      const at = (i: number, j: number) => z[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))]
      // Catmull-Rom smoothing between the elevation samples
      const cr = (a: number, b: number, c: number, d: number, t: number) =>
        b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
      const elevation = (x: number, y: number) => {
        const gx = (pinX + (x - px) / pxPerKm / widthKm) * (nx - 1)
        const gy = (0.5 + (y - py) / pxPerKm / heightKm) * (ny - 1)
        const i = Math.floor(gx), j = Math.floor(gy)
        const [a, b, c, d] = [-1, 0, 1, 2].map(k => cr(at(i - 1, j + k), at(i, j + k), at(i + 1, j + k), at(i + 2, j + k), gx - i))
        return cr(a, b, c, d, gy - j)
      }

      const cols = Math.ceil(w / STEP) + 1, rows = Math.ceil(h / STEP) + 1
      const m: number[][] = []
      for (let j = 0; j <= rows; j++) { m[j] = []; for (let i = 0; i <= cols; i++) m[j][i] = elevation(i * STEP, j * STEP) }
      const lo = Math.min(...z), hi = Math.max(...z), span = Math.max(1, hi - lo)

      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {            // navy hillshade, lit from the north-west
        const t = (m[j][i] - lo) / span
        const s = Math.max(-1, Math.min(1, ((m[j][i + 1] - m[j][i]) + (m[j + 1][i] - m[j][i])) / 9))
        const { base, rise, shade } = PALETTE[theme]
        g.fillStyle = `rgb(${base[0] + t * rise[0] + s * shade[0]},${base[1] + t * rise[1] + s * shade[1]},${base[2] + t * rise[2] + s * shade[2]})`
        g.fillRect(i * STEP, j * STEP, STEP, STEP)
      }

      for (let lv = Math.ceil(lo / CONTOUR_M) * CONTOUR_M; lv < hi; lv += CONTOUR_M) {   // contours (marching squares)
        g.beginPath()
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
          const p: number[][] = []
          const cut = (v1: number, v2: number, x1: number, y1: number, x2: number, y2: number) => {
            if ((v1 < lv) !== (v2 < lv)) { const t = (lv - v1) / (v2 - v1); p.push([(x1 + (x2 - x1) * t) * STEP, (y1 + (y2 - y1) * t) * STEP]) }
          }
          cut(m[j][i], m[j][i + 1], i, j, i + 1, j); cut(m[j][i + 1], m[j + 1][i + 1], i + 1, j, i + 1, j + 1)
          cut(m[j + 1][i], m[j + 1][i + 1], i, j + 1, i + 1, j + 1); cut(m[j][i], m[j + 1][i], i, j, i, j + 1)
          for (let k = 0; k + 1 < p.length; k += 2) {
            g.moveTo(p[k][0], p[k][1]); g.lineTo(p[k + 1][0], p[k + 1][1])
          }
        }
        const major = lv % MAJOR_M === 0
        g.strokeStyle = major ? PALETTE[theme].major : PALETTE[theme].minor
        g.lineWidth = major ? 1.3 : 0.8
        g.stroke()
      }
      setView({ x: px, y: py, scale: pxPerKm })
    }

    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(el)
    return () => observer.disconnect()
  }, [terrain, theme])

  return (
    <div ref={box} className={css.terrain}>
      <canvas ref={canvas} role="img" aria-label={terrain ? `Contour map of the ground around ${label}` : 'No terrain map for this station'} />
      {missing && (
        <p className={css.noMap}><b>No terrain map for {label} yet</b>{detail}</p>
      )}
      {view && (
        <>
          <i className={css.pin} style={{ left: view.x, top: view.y }} title={label} />
          <div className={css.mapNote}>
            <span>{detail}. North is up.</span>
            <span className={css.scale}><i style={{ width: view.scale * 0.5 }} />500 m</span>
            <span>Contours every {CONTOUR_M} m from Open-Meteo, Copernicus DEM, about 200 m samples.</span>
          </div>
        </>
      )}
    </div>
  )
}
