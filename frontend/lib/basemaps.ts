// Base maps for the dashboard.
//
// SATELLITE: Esri World Imagery. Its terms for use without an ArcGIS account or API key have NOT been confirmed,
// so it is on only in local development. To enable it in a deployed build, first confirm the terms (and add an API key
// if they require one), then set NEXT_PUBLIC_ENABLE_SATELLITE=1. The tiles are shown unmodified (no CSS filters).
export const SATELLITE_ENABLED = process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_ENABLE_SATELLITE === '1'

export const SATELLITE = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  attribution: 'Tiles &copy; Esri. Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
  maxZoom: 17,
}
export const STREET = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  maxZoom: 19,
}
