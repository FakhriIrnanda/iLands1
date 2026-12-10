'use client'
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { useMap } from 'react-leaflet'
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet'
import 'maplibre-gl/dist/maplibre-gl.css'
import { SATELLITE } from '@/lib/basemaps'
import type { WxKey } from '@/lib/wxField'

// The same vector base map as the standalone world map (OpenFreeMap "positron", recoloured dark),
// drawn inside Leaflet. The colour layer is a MapLibre image source placed under the borders and labels,
// so place names stay readable on top of the heat map.
const STYLE = 'https://tiles.openfreemap.org/styles/positron'
const ANCHOR = 'boundary_3'

type GL = ReturnType<ReturnType<typeof maplibreGL>['getMaplibreMap']>

function darken(map: GL) {
  const P = (id: string, prop: string, val: unknown) => { if (map.getLayer(id)) { try { map.setPaintProperty(id, prop, val as never) } catch { /* property missing on this layer */ } } }
  P('background', 'background-color', '#26394a')          // land lighter than sea so coastlines read
  P('water', 'fill-color', '#081019'); P('waterway', 'line-color', '#081019')
  ;['park', 'landcover_wood'].forEach(id => P(id, 'fill-color', '#2a4240'))
  ;['landcover_ice_shelf', 'landcover_glacier'].forEach(id => P(id, 'fill-color', '#3a5163'))
  P('landuse_residential', 'fill-color', '#2b3f50'); P('building', 'fill-color', '#2d4252')
  for (const l of map.getStyle().layers as any[]) {
    if (l.type === 'line' && l['source-layer'] === 'transportation') P(l.id, 'line-color', l.id.includes('casing') ? '#26394a' : '#385066')
    if (l.type === 'line' && l['source-layer'] === 'boundary') { P(l.id, 'line-color', '#9db6c9'); P(l.id, 'line-opacity', 0.8) }
    if (l.type === 'symbol') {
      const water = l['source-layer'] === 'water_name' || l['source-layer'] === 'waterway'
      P(l.id, 'text-color', water ? '#7c9db5' : '#dbe6ee'); P(l.id, 'text-halo-color', '#0b1822'); P(l.id, 'text-halo-width', 1.4)
    }
  }
}
function latinNames(map: GL) {                              // names in Latin letters only
  for (const l of map.getStyle().layers as any[]) {
    if (l.type === 'symbol' && ['place', 'water_name'].includes(l['source-layer'])) {
      try { map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']] as never) } catch { /* no text-field */ }
    }
  }
}

export interface ColourImage { id: string; url: string | null; bounds: [[number, number], [number, number]] }

export default function VectorBase({ dark, satellite, images, opacity }: {
  dark: boolean
  satellite: boolean
  images: ColourImage[]       // drawn in order: coarse first, fine last
  opacity: number
}) {
  const lmap = useMap()
  const glRef = useRef<GL | null>(null)
  const latest = useRef({ dark, satellite, images, opacity })
  latest.current = { dark, satellite, images, opacity }

  // push the current props into the style (called on load and on every change)
  const sync = useRef(() => {})
  sync.current = () => {
    const map = glRef.current
    if (!map || !map.getLayer(ANCHOR)) return                 // style not parsed yet; 'styledata' calls again
    const { satellite: sat, images: imgs, opacity: op } = latest.current
    const before = map.getLayer(ANCHOR) ? ANCHOR : undefined
    // satellite photos, under the colour layer
    if (sat && !map.getSource('sat')) {
      map.addSource('sat', { type: 'raster', tiles: [SATELLITE.url], tileSize: 256, maxzoom: SATELLITE.maxZoom })
      map.addLayer({ id: 'sat', type: 'raster', source: 'sat' }, map.getLayer('wx-region') ? 'wx-region' : map.getLayer('wx-fine') ? 'wx-fine' : before)
    }
    if (map.getLayer('sat')) map.setLayoutProperty('sat', 'visibility', sat ? 'visible' : 'none')
    // colour layers (coarse region image, then the fine one on top)
    for (const im of imgs) {
      const lid = 'wx-' + im.id
      if (!im.url) { if (map.getLayer(lid)) map.setLayoutProperty(lid, 'visibility', 'none'); continue }
      const [[latMin, lonMin], [latMax, lonMax]] = im.bounds
      const coordinates: [[number, number], [number, number], [number, number], [number, number]] =
        [[lonMin, latMax], [lonMax, latMax], [lonMax, latMin], [lonMin, latMin]]
      const src = map.getSource(lid) as any
      if (!src) {
        map.addSource(lid, { type: 'image', url: im.url, coordinates })
        map.addLayer({ id: lid, type: 'raster', source: lid, paint: { 'raster-opacity': op, 'raster-fade-duration': 0 } },
          lid === 'wx-region' && map.getLayer('wx-fine') ? 'wx-fine' : before)     // the coarse image always sits under the fine one
      } else src.updateImage({ url: im.url, coordinates })
      map.setLayoutProperty(lid, 'visibility', 'visible')
      map.setPaintProperty(lid, 'raster-opacity', op)
    }
  }

  useEffect(() => {
    const layer = maplibreGL({ style: STYLE, attributionControl: false } as never)
    layer.addTo(lmap)
    const gl = layer.getMaplibreMap()
    glRef.current = gl
    lmap.attributionControl?.addAttribution('<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>')
    const ready = () => {
      latinNames(gl)
      if (latest.current.dark) darken(gl)
      sync.current()
    }
    const retry = () => { const L2 = latest.current; if (gl.getLayer(ANCHOR) && (L2.images.some(i => i.url && !gl.getSource('wx-' + i.id)) || (L2.satellite && !gl.getSource('sat')))) sync.current() }
    gl.on('load', ready); gl.on('styledata', retry)
    return () => { gl.off('load', ready); gl.off('styledata', retry); lmap.removeLayer(layer); glRef.current = null }
  }, [lmap])

  // theme change: restyle from scratch so the light and dark looks both come out clean
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    const gl = glRef.current; if (!gl) return
    gl.once('style.load', () => { latinNames(gl); if (dark) darken(gl); sync.current() })
    gl.setStyle(STYLE, { diff: false })          // a full reload: with a diff, MapLibre sees "same style" and never fires style.load, so the dark colours were not reapplied
  }, [dark])

  useEffect(() => { sync.current() }, [satellite, images, opacity])
  return null
}
