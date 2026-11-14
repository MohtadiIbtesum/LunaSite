import type { Scenario, Site } from './types'

export const defaultSite = 'malapert'
export const initial: Scenario = {
  latitude_deg: -85.9948, longitude_deg: -0.23578, elevation_m: null,
  landing_utc: '2028-08-05T00:00:00Z', panel_height_m: 1.5, antenna_height_m: 2,
  duration_hours: 24, step_minutes: 20, preset: 'lander', panel_mode: 'horizontal',
  custom_rules: { continuous_sun_hours: 8, dte_hours: 6, critical_sun_deg: 5, critical_hours: 2, marginal_fraction: 0.1 },
}
export const degrees = (value: number) => value.toFixed(2) + '°'
export const hours = (value: number | null | undefined) => value == null ? '—' : value.toFixed(1) + ' h'
export const dateLabel = (value: string) => new Date(value).toISOString().slice(0, 16).replace('T', ' ')
export function shift(scenario: Scenario, days: number): Scenario {
  return { ...scenario, landing_utc: new Date(Date.parse(scenario.landing_utc) + days * 86400000).toISOString() }
}
export function atSite(scenario: Scenario, site: Site): Scenario {
  return { ...scenario, latitude_deg: site.latitude_deg, longitude_deg: site.longitude_deg, elevation_m: site.elevation_m }
}
export function project(lat: number, lon: number) {
  const rad = Math.PI / 180
  const r = 50 * Math.tan((90 + lat) * rad / 2) / Math.tan(5 * rad)
  return { x: 50 + r * Math.sin(lon * rad), y: 50 - r * Math.cos(lon * rad) }
}
export function unproject(x: number, y: number) {
  const rad = Math.PI / 180
  const radius = Math.hypot(x - 50, y - 50)
  if (radius > 50) return null
  return {
    latitude_deg: Number((2 * Math.atan(radius / 50 * Math.tan(5 * rad)) / rad - 90).toFixed(5)),
    longitude_deg: radius === 0 ? 0 : Number((Math.atan2(x - 50, 50 - y) / rad).toFixed(5)),
    elevation_m: null,
  }
}
