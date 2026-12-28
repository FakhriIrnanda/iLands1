'use client'
import { useCallback, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import L from 'leaflet'
import { Marker, useMap, useMapEvents } from 'react-leaflet'
import {
  RAMPS, compass, coverage, gridBounds, hourLabel, insideSet, makeSampler, refGrid, renderLayer,
  type GridSet, type WxKey,
} from '@/lib/wxField'
import WindParticles from './WindParticles'
import VectorBase, { type ColourImage } from './VectorBase'
import css from '../MapDashboard.module.css'

export interface NearestStation { name: string; km: number; level: string | null }

/** Colour layers + wind particles + click-for-values card, all inside the Leaflet map. */
export default function WxLayers({ set, variable, hour, wind, windSpeed, nearest, dark, satellite, playing }: {
  set: GridSet
  playing: boolean
  dark: boolean
  satellite: boolean
  variable: WxKey | 'none'
  hour: number
  wind: boolean
  windSpeed: number
  nearest: (lat: number, lon: number) => NearestStation | null
}) {
  const [pt, setPt] = useState<{ lat: number; lon: number } | null>(null)
  useMapEvents({ click: e => setPt({ lat: e.latlng.lat, lon: e.latlng.lng }) })

  const ref = refGrid(set)
  const { fine, region } = set
  const regionUrl = useMemo(() => (variable === 'none' || !region || !ref ? null
    : renderLayer(region, variable, hour, playing ? 1280 : 2048, { edge: 1, cutout: fine ? gridBounds(fine) : null }, ref)), [region, fine, ref, variable, hour, playing])
  const fineUrl = useMemo(() => (variable === 'none' || !fine || !ref ? null
    : renderLayer(fine, variable, hour, playing ? 640 : 1024, { edge: 0, isFine: true }, ref)), [fine, ref, variable, hour, playing])
  const images = useMemo<ColourImage[]>(() => [
    { id: 'region', url: regionUrl, bounds: region ? gridBounds(region) : [[0, 0], [0, 0]] },
    { id: 'fine', url: fineUrl, bounds: fine ? gridBounds(fine) : [[0, 0], [0, 0]] },
  ], [regionUrl, fineUrl, region, fine])

  return (
    <>
      <VectorBase dark={dark} satellite={satellite} images={images} opacity={variable === 'none' ? 1 : RAMPS[variable].opacity} />
      <WindParticles set={set} hour={hour} speed={windSpeed} enabled={wind} />
      {pt && <ProbeCard set={set} hour={hour} pt={pt} nearest={nearest(pt.lat, pt.lon)} onClose={() => setPt(null)} />}
    </>
  )
}

const POINT = L.divIcon({ className: css.probePoint, iconSize: [18, 18] })

/** Values at the clicked point. The card stays in one corner of the map, so it is never cut off and the map does not move. */
function ProbeCard({ set, hour, pt, nearest, onClose }: {
  set: GridSet; hour: number; pt: { lat: number; lon: number }; nearest: NearestStation | null; onClose: () => void
}) {
  const map = useMap()
  const keepFromMap = useCallback((el: HTMLElement | null) => {      // clicks and scrolling on the card do not reach the map
    if (el) { L.DomEvent.disableClickPropagation(el); L.DomEvent.disableScrollPropagation(el) }
  }, [])
  const { lat, lon } = pt
  const ref = refGrid(set)
  if (!ref) return null
  const t = hourLabel(ref.nowTime, hour)
  const place = `${lat.toFixed(3)}°, ${lon.toFixed(3)}°`
  const near = nearest && nearest.km <= 60 ? nearest : null

  const values = () => {
    const val = (k: Parameters<typeof makeSampler>[1]) => makeSampler(set, k, hour)(lat, lon)
    const percent = (v: number) => String(Math.round(Math.max(0, Math.min(100, v))))
    const u = val('u'), v = val('v')
    const from = (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360
    const fineHere = !!set.fine && lat >= set.fine.lats[0] && lat <= set.fine.lats[set.fine.lats.length - 1] && lon >= set.fine.lons[0] && lon <= set.fine.lons[set.fine.lons.length - 1]
    const cell = (label: string, value: string, unit: string) => <div><span>{label}</span><b>{value}</b> {unit}</div>
    return (
      <>
        <div className={css.cells}>
          {cell('Rain, 3 h', Math.max(0, val('rain3')).toFixed(1), 'mm')}
          {cell('Rain, 24 h', Math.max(0, val('rain24')).toFixed(1), 'mm')}
          {cell('Wind', Math.hypot(u, v).toFixed(1), `m/s from ${compass(from)}`)}
          {cell('Temperature', val('temp').toFixed(1), '°C')}
          {cell('Humidity', percent(val('rh')), '%')}
          {cell('Cloud cover', percent(val('cloud')), '%')}
        </div>
        <p className={css.probeNote}>ECMWF model, not a gauge. {fineHere ? 'Grid of about 15 km here.' : 'Rough here: grid of about 220 km, mountains are missing.'}</p>
      </>
    )
  }

  return (
    <>
      <Marker position={[lat, lon]} icon={POINT} interactive={false} keyboard={false} />
      {createPortal(
        <section ref={keepFromMap} className={css.probe} aria-label="Weather at the selected point" aria-live="polite">
          <button className={css.probeClose} onClick={onClose} aria-label="Close">×</button>
          <b className={css.probeHead}>{near ? `${near.km.toFixed(1)} km from ${near.name}` : place}</b>
          {near && <div className={css.probeTime}>{near.level ? `${near.name}: ${near.level}. ` : ''}Point {place}</div>}
          <div className={css.probeTime}>{t.main} · {t.sub}</div>
          {insideSet(set, lat, lon) ? values() : <p className={css.probeNote}>Outside the weather data. Click inside the coloured area.</p>}
        </section>, map.getContainer())}
    </>
  )
}
