'use client'
import { useMemo, useState } from 'react'
import { Popup, useMapEvents } from 'react-leaflet'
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
      {pt && <ProbeCard key={`${pt.lat},${pt.lon}`} set={set} hour={hour} pt={pt} nearest={nearest(pt.lat, pt.lon)} onClose={() => setPt(null)} />}
    </>
  )
}

function ProbeCard({ set, hour, pt, nearest, onClose }: {
  set: GridSet; hour: number; pt: { lat: number; lon: number }; nearest: NearestStation | null; onClose: () => void
}) {
  const { lat, lon } = pt
  const ref = refGrid(set)
  if (!ref) return null
  const t = hourLabel(ref.nowTime, hour)
  if (!insideSet(set, lat, lon)) {
    return (
      <Popup position={[lat, lon]} className={css.probe} eventHandlers={{ remove: onClose }}>
        <div className={css.probeHead}>{lat.toFixed(3)}°, {lon.toFixed(3)}°</div>
        <div className={css.probeNote}>Outside the weather data. Click inside the coloured area.</div>
      </Popup>
    )
  }
  const val = (k: Parameters<typeof makeSampler>[1]) => makeSampler(set, k, hour)(lat, lon)
  const u = val('u'), v = val('v')
  const speed = Math.hypot(u, v)
  const from = (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360
  const row = (label: string, value: string) => <div className={css.probeRow}><span>{label}</span><b>{value}</b></div>
  const fineHere = !!set.fine && lat >= set.fine.lats[0] && lat <= set.fine.lats[set.fine.lats.length - 1] && lon >= set.fine.lons[0] && lon <= set.fine.lons[set.fine.lons.length - 1]
  return (
    <Popup position={[lat, lon]} className={css.probe} eventHandlers={{ remove: onClose }} minWidth={210}>
      <div className={css.probeHead}>{lat.toFixed(3)}°, {lon.toFixed(3)}°</div>
      <div className={css.probeTime}>{t.main} · {t.sub}</div>
      {row('Wind', `${speed.toFixed(1)} m/s from ${compass(from)} (${Math.round(from)}°)`)}
      {row('Temperature', `${val('temp').toFixed(1)} °C`)}
      {row('Rain, 3 h', `${Math.max(0, val('rain3')).toFixed(1)} mm`)}
      {row('Rain, 24 h', `${Math.max(0, val('rain24')).toFixed(1)} mm`)}
      {row('Cloud cover', `${Math.round(Math.max(0, Math.min(100, val('cloud'))))} %`)}
      {row('Humidity', `${Math.round(Math.max(0, Math.min(100, val('rh'))))} %`)}
      {nearest && nearest.km <= 60 && <div className={css.probeNote}>Nearest station: {nearest.name}, {nearest.km.toFixed(1)} km{nearest.level ? ` · ${nearest.level}` : ''}</div>}
      <div className={css.probeNote}>
        Open-Meteo model grid, {fineHere ? '~15 km here' : '~220 km here, so local detail such as mountains is missing'}. Not a gauge reading.
      </div>
    </Popup>
  )
}
