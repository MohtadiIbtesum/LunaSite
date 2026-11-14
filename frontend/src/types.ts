export type Coverage = 'complete' | 'partial' | 'unavailable'
export type Status = 'PASS' | 'MARGINAL' | 'FAIL' | 'INSUFFICIENT DATA'
export type Body = 'sun' | 'earth'
export type WindowKind = Body | 'golden'
export interface Site {
  id: string
  name: string
  latitude_deg: number
  longitude_deg: number
  elevation_m: number | null
  mission: string | null
  status: string
  source_url: string
  coordinate_confidence: string
}
export interface Rules {
  continuous_sun_hours: number
  dte_hours: number
  critical_sun_deg: number
  critical_hours: number
  marginal_fraction: number
}
export interface Scenario {
  latitude_deg: number
  longitude_deg: number
  landing_utc: string
  panel_height_m: number
  antenna_height_m: number
  elevation_m: number | null
  duration_hours: number
  step_minutes: number
  preset: 'lander' | 'rover' | 'relay' | 'custom'
  custom_rules: Rules
  panel_mode: 'horizontal' | 'vertical' | 'tracking' | 'polar_tilt'
}
export interface Direction {
  azimuth_deg: number
  elevation_deg: number
  angular_radius_deg: number
  distance_km: number
  phase_angle_deg?: number
  horizon_deg: number | null
  terrain_state: string | null
  geometric_state: string
  terrain_blocks: boolean | null
}
export interface Sample {
  utc: string
  sun: Direction
  earth: Direction
  panel_index: number | null
}
export interface Window {
  start_utc: string
  end_utc: string
  start_seconds: number
  end_seconds: number
}
export interface Hours {
  total_hours: number
  longest_hours: number
  initial_hours: number
}
export interface Result {
  model: string
  scenario: Scenario
  frame: string
  kernels: string[]
  dem: string | null
  terrain_coverage: Coverage
  elevation_m: number
  warnings: string[]
  horizon: Record<Body, (number | null)[]> & { range_km: number }
  samples: Sample[]
  metrics: Record<'terrain' | 'geometric', Record<WindowKind, { first_24h: Hours | null; window: Hours | null }>>
  intervals: Record<'terrain' | 'geometric', Record<WindowKind, Window[] | null>>
  environment: Record<'terrain' | 'geometric', Record<Body, {
    maximum_elevation_deg: number
    maximum_elevation_utc: string
    minimum_elevation_deg: number
    mean_visible_elevation_deg: number | null
    shadow_intervals: number | null
    shadow_hours: number | null
  }>>
  verdict: {
    status: Status
    limiting_factor: string | null
    rules: { name: string; actual: number | null; required: number; unit: string; status: Status }[]
    settings: Rules
  }
}
export interface DatasetStatus {
  missing_kernels: string[]
  dem_available: boolean
  hillshade_available: boolean
}
