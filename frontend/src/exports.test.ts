import { describe, expect, it } from 'vitest'
import { readScenario, scenarioCsv } from './exports'
import { initial } from './planner'
import type { Result } from './types'

describe('scenario export', () => {
  it('round trips scenario coordinates and model settings', () => {
    const scenario = { ...initial, latitude_deg: -88, panel_height_m: 4, custom_rules: { ...initial.custom_rules, dte_hours: 7 } }
    const search = '?' + new URLSearchParams({ scenario: JSON.stringify(scenario) }).toString()
    expect(readScenario(search)).toEqual(scenario)
    expect(readScenario('?scenario=%7B')).toEqual(initial)
  })

  it('includes units and preserves quoted provenance in CSV', () => {
    const position = { azimuth_deg: 15, elevation_deg: 0.6, angular_radius_deg: 0.27, horizon_deg: null, terrain_state: null }
    const result = {
      model: 'test-model', frame: 'test-frame', kernels: ['one', 'two'], dem: null,
      terrain_coverage: 'unavailable', scenario: initial, warnings: ['Test "warning"'],
      samples: [{ utc: initial.landing_utc, sun: position, earth: position, panel_index: null }],
    } as Result
    const [head, row] = scenarioCsv(result).split('\r\n')
    expect(head).toContain('"sun_elevation_deg"')
    expect(row).toContain('"Test ""warning"""')
    expect(row).toContain('"test-model","test-frame","","one | two","unavailable"')
  })
})
