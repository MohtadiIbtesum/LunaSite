import { describe, expect, it } from 'vitest'
import { initial, project, shift, unproject } from './planner'

describe('planner controls', () => {
  it('shifts UTC across a month boundary', () => {
    expect(shift({ ...initial, landing_utc: '2028-02-28T14:00:00Z' }, 2).landing_utc)
      .toBe('2028-03-01T14:00:00.000Z')
  })
  it('round trips polar stereographic map coordinates', () => {
    const { x, y } = project(-88.48, -88.34)
    expect(unproject(x, y)).toEqual({ latitude_deg: -88.48, longitude_deg: -88.34, elevation_m: null })
    expect(unproject(2, 2)).toBeNull()
  })
})
