import type { Result, Scenario } from './types'
import { initial } from './planner'

const csvField = (value: unknown) => '"' + String(value ?? '').replaceAll('"', '""') + '"'

export function scenarioCsv(result: Result) {
  const metadata = [result.model, result.frame, result.dem, result.kernels.join(' | '), result.terrain_coverage,
    JSON.stringify(result.scenario), result.warnings.join(' | ')]
  return [
    ['utc', 'sun_azimuth_deg', 'sun_elevation_deg', 'sun_radius_deg', 'sun_horizon_deg', 'sun_terrain_state',
      'earth_azimuth_deg', 'earth_elevation_deg', 'earth_radius_deg', 'earth_horizon_deg', 'earth_terrain_state',
      'relative_panel_index', 'model', 'frame', 'dem', 'kernels', 'coverage', 'scenario_json', 'warnings'],
    ...result.samples.map(sample => [sample.utc, sample.sun.azimuth_deg, sample.sun.elevation_deg,
      sample.sun.angular_radius_deg, sample.sun.horizon_deg, sample.sun.terrain_state, sample.earth.azimuth_deg,
      sample.earth.elevation_deg, sample.earth.angular_radius_deg, sample.earth.horizon_deg, sample.earth.terrain_state,
      sample.panel_index, ...metadata]),
  ].map(row => row.map(csvField).join(',')).join('\r\n')
}

export function download(name: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const anchor = Object.assign(document.createElement('a'), { href: url, download: name })
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function shareUrl(result: Result) {
  const url = new URL(window.location.href)
  url.searchParams.set('scenario', JSON.stringify(result.scenario))
  return url.href
}

export function readScenario(search: string): Scenario {
  const data = new URLSearchParams(search).get('scenario')
  if (!data) return initial
  try {
    const value = JSON.parse(data)
    if (!value || typeof value.latitude_deg !== 'number' || Math.abs(value.latitude_deg) > 90 ||
        typeof value.longitude_deg !== 'number' || Math.abs(value.longitude_deg) > 180 ||
        typeof value.landing_utc !== 'string' || !Number.isFinite(Date.parse(value.landing_utc))) return initial
    return { ...initial, ...value, custom_rules: { ...initial.custom_rules, ...value.custom_rules } }
  } catch { return initial }
}

export function downloadSky(result: Result) {
  const chart = document.querySelector<HTMLCanvasElement>('#local-sky-chart')
  if (!chart) return
  const output = document.createElement('canvas')
  output.width = chart.width
  output.height = chart.height + 135
  const context = output.getContext('2d')
  if (!context) return
  context.fillStyle = '#0a131e'
  context.fillRect(0, 0, output.width, output.height)
  context.drawImage(chart, 0, 32)
  context.fillStyle = '#e9eff7'
  context.font = '14px monospace'
  context.fillText('LunaSite · Local sky · ' + result.scenario.landing_utc + ' landing', 14, 22)
  context.font = '11px monospace'
  const lines = [
    chart.getAttribute('aria-label') ?? '',
    `${result.model} · ${result.frame} · terrain ${result.terrain_coverage} · ${result.dem ?? 'reference sphere'}`,
    'Lat ' + result.scenario.latitude_deg + '° · Lon ' + result.scenario.longitude_deg + '° E · panel ' + result.scenario.panel_height_m + ' m',
    ...result.warnings,
  ]
  const words = lines.flatMap(line => line.match(/.{1,105}(?:\s|$)|\S+?(?:\s|$)/g) ?? [])
  words.forEach((line, index) => context.fillText(line.trim(), 14, chart.height + 40 + index * 14))
  const anchor = Object.assign(document.createElement('a'), { href: output.toDataURL(), download: 'lunasite-local-sky.png' })
  anchor.click()
}