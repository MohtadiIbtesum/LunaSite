import { useEffect, useRef } from 'react'
import type { MouseEvent } from 'react'
import { dateLabel, degrees, hours, project, unproject } from './planner'
import type { Body, Coverage, Result, Scenario, Site } from './types'

export function PolarMap({ sites, scenario, hillshade, coverage, onSite, onCoordinates }: {
  sites: Site[]
  scenario: Scenario
  hillshade: boolean
  coverage?: Coverage
  onSite: (site: Site) => void
  onCoordinates: (coordinates: NonNullable<ReturnType<typeof unproject>>) => void
}) {
  const point = project(scenario.latitude_deg, scenario.longitude_deg)
  function pick(event: MouseEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const coordinates = unproject((event.clientX - bounds.left) * 100 / bounds.width, (event.clientY - bounds.top) * 100 / bounds.height)
    if (coordinates) onCoordinates(coordinates)
  }
  return <section className="panel map-panel" aria-labelledby="map-title">
    <div className="section-title"><h2 id="map-title">South pole</h2><span className="tag">{hillshade ? 'LOLA · 80 m/px source' : 'Terrain image unavailable'}</span></div>
    <div className="polar" onClick={pick}>
      {hillshade && <img src="/api/south-pole.png" alt="Hillshade derived from LOLA south-polar elevations" />}
      <div className="polar-grid" aria-hidden="true"><i /><i /><i /></div>
      <span className="map-n">0°</span><span className="map-e">90° E</span>
      {sites.filter(site => site.latitude_deg <= -80).map(site => {
        const marker = project(site.latitude_deg, site.longitude_deg)
        return <button key={site.id} className="marker" style={{ left: marker.x + '%', top: marker.y + '%' }}
          title={site.name} aria-label={'Select ' + site.name}
          onClick={event => { event.stopPropagation(); onSite(site) }} />
      })}
      {scenario.latitude_deg <= -80 && <span className="selected-marker" style={{ left: point.x + '%', top: point.y + '%' }} />}
    </div>
    <p className="fine">80°S–90°S · {coverage ? 'Selected horizon: ' + coverage : 'Choose a point on the map'}</p>
  </section>
}

const azLeft = 43
const azWidth = 672
const upper = 46
const skyHeight = 218
const colors = { sun: '#f4be57', earth: '#60d7e4', golden: '#b5a0ff' }

export function Sky({ result, index }: { result: Result; index: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const current = result.samples[index]
  useEffect(() => {
    const node = canvas.current
    const ctx = node?.getContext('2d')
    if (!ctx || !node) return
    const altitude = Math.max(12, ...result.samples.flatMap(sample => [sample.sun.elevation_deg, sample.earth.elevation_deg]))
    const bottom = Math.min(-6, current.sun.elevation_deg, current.earth.elevation_deg)
    const x = (az: number) => azLeft + az / 360 * azWidth
    const y = (el: number) => upper + (altitude + 3 - el) / (altitude + 3 - bottom) * skyHeight
    ctx.clearRect(0, 0, node.width, node.height)
    ctx.font = '11px monospace'
    ctx.lineWidth = 1
    for (let az = 0; az <= 360; az += 45) {
      ctx.strokeStyle = '#203042'
      ctx.beginPath(); ctx.moveTo(x(az), upper); ctx.lineTo(x(az), upper + skyHeight); ctx.stroke()
      ctx.textAlign = 'center'; ctx.fillStyle = '#9aaec3'; ctx.fillText(az + '°', x(az), upper + skyHeight + 21)
    }
    const levels = [bottom, 0, 5, ...[15, 30, 45, 60, 75, 90].filter(value => value <= altitude + 1)]
    for (const el of levels) {
      ctx.strokeStyle = el === 0 ? '#537085' : '#203042'
      ctx.beginPath(); ctx.moveTo(azLeft, y(el)); ctx.lineTo(x(360), y(el)); ctx.stroke()
      ctx.textAlign = 'right'; ctx.fillStyle = '#9aaec3'; ctx.fillText(Math.round(el) + '°', azLeft - 7, y(el) + 4)
    }
    ctx.save()
    ctx.beginPath(); ctx.rect(azLeft, upper, azWidth, skyHeight); ctx.clip()
    const horizon = result.horizon.sun
    for (let i = 0; i < horizon.length; i++) {
      const a = horizon[i], b = horizon[(i + 1) % horizon.length]
      if (a == null || b == null) continue
      const left = x(i * 360 / horizon.length), right = x((i + 1) * 360 / horizon.length)
      ctx.fillStyle = '#394457'
      ctx.beginPath(); ctx.moveTo(left, y(a)); ctx.lineTo(right + 0.5, y(b)); ctx.lineTo(right + 0.5, y(bottom)); ctx.lineTo(left, y(bottom)); ctx.fill()
    }
    for (const body of ['sun', 'earth'] as const) {
      ctx.strokeStyle = colors[body]
      ctx.setLineDash(body === 'earth' ? [5, 4] : [2, 4])
      ctx.beginPath()
      let previous: number | null = null
      for (const sample of result.samples) {
        const direction = sample[body]
        const px = x(direction.azimuth_deg), py = y(direction.elevation_deg)
        if (previous === null || Math.abs(previous - direction.azimuth_deg) > 180) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
        previous = direction.azimuth_deg
      }
      ctx.stroke()
      ctx.setLineDash([])
    }
    ctx.restore()
    for (const body of ['sun', 'earth'] as const) {
      const direction = current[body]
      const px = x(direction.azimuth_deg), py = y(direction.elevation_deg)
      ctx.shadowBlur = 15; ctx.shadowColor = colors[body]; ctx.fillStyle = colors[body]
      ctx.beginPath(); ctx.arc(px, py, body === 'sun' ? 5 : 6, 0, 2 * Math.PI); ctx.fill()
      ctx.shadowBlur = 0; ctx.textAlign = px > 638 ? 'right' : 'left'
      ctx.fillText(body === 'sun' ? 'SUN' : 'EARTH', px + (px > 638 ? -11 : 11), py - 9)
    }
  }, [current, result])
  return <section className="panel sky-panel">
    <div className="section-title"><div><h2>Local sky</h2><p>Azimuth clockwise from lunar north</p></div><time className="tag" dateTime={current.utc}>{dateLabel(current.utc)} UTC</time></div>
    <canvas id="local-sky-chart" ref={canvas} width={742} height={297} role="img" aria-label={`Sun azimuth ${degrees(current.sun.azimuth_deg)}, elevation ${degrees(current.sun.elevation_deg)}. Earth azimuth ${degrees(current.earth.azimuth_deg)}, elevation ${degrees(current.earth.elevation_deg)}.`} />
    <div className="sky-values">
      {(['sun', 'earth'] as Body[]).map(body => <span key={body} className={body}><i /> <b>{body === 'sun' ? 'Sun' : 'Earth'}</b> {degrees(current[body].elevation_deg)} elevation · {degrees(current[body].azimuth_deg)} azimuth</span>)}
      <span>{result.terrain_coverage === 'unavailable' ? 'Reference horizon only' : 'Filled area: panel-height terrain horizon'}</span>
    </div>
  </section>
}

export function Timeline({ result, index, onIndex }: { result: Result; index: number; onIndex: (value: number) => void }) {
  const current = result.samples[index]
  const start = Date.parse(result.samples[0].utc)
  const total = result.scenario.duration_hours * 3600
  const elapsed = (Date.parse(current.utc) - start) / 1000
  const basis = result.terrain_coverage === 'unavailable' ? 'geometric' : 'terrain'
  const intervals = result.intervals[basis]
  const selectAt = (fraction: number) => {
    const target = start + fraction * total * 1000
    let nearest = 0
    result.samples.forEach((sample, i) => {
      if (Math.abs(Date.parse(sample.utc) - target) < Math.abs(Date.parse(result.samples[nearest].utc) - target)) nearest = i
    })
    onIndex(nearest)
  }
  const elevation = result.samples.map(sample => ({
    x: (Date.parse(sample.utc) - start) / (1000 * total) * 100,
    y: 50 - sample.sun.elevation_deg * 50 / 90,
  }))
  const futureSet = (body: Body) => intervals[body]?.find(window => window.start_seconds <= elapsed && window.end_seconds > elapsed && window.end_seconds < total)
  const futureRise = (body: Body) => intervals[body]?.find(window => window.start_seconds > elapsed)
  const metrics = result.environment[basis]
  return <section className="panel timeline-panel">
    <div className="section-title"><div><h2>Visibility timeline</h2><p>{basis === 'terrain' ? 'Terrain horizon' : 'Reference sphere'} · {result.scenario.step_minutes}-minute samples</p></div>
      <time className="tag" dateTime={current.utc}>{dateLabel(current.utc)} UTC</time></div>
    <div className="tracks" onClick={event => {
      const bounds = event.currentTarget.getBoundingClientRect()
      const rail = event.currentTarget.querySelector('.track-rail')?.getBoundingClientRect() ?? bounds
      selectAt(Math.min(1, Math.max(0, (event.clientX - rail.left) / rail.width)))
    }}>
      {(['sun', 'earth', 'golden'] as const).map(kind => <div className="track" key={kind}>
        <span>{kind === 'sun' ? 'Sunlight' : kind === 'earth' ? 'Direct to Earth' : 'Golden Hours'}</span>
        <div className="track-rail">
          {intervals[kind] === null && <span className="unknown">Unavailable</span>}
          {intervals[kind]?.map(window => <i key={window.start_seconds} className={'interval ' + kind} style={{ left: window.start_seconds / total * 100 + '%', width: (window.end_seconds - window.start_seconds) / total * 100 + '%' }}
            title={dateLabel(window.start_utc) + ' → ' + dateLabel(window.end_utc) + ' UTC'} />)}
          <i className="now" style={{ left: elapsed / total * 100 + '%' }} />
        </div>
      </div>)}
      <div className="track"><span>Sun elevation</span><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-label={'Sun elevation at selected time ' + degrees(current.sun.elevation_deg)} role="img">
        <line x1="0" x2="100" y1="50" y2="50" stroke="#55667a" vectorEffect="non-scaling-stroke" />
        <polyline points={elevation.map(point => point.x + ',' + point.y).join(' ')} fill="none" stroke={colors.sun} vectorEffect="non-scaling-stroke" />
      </svg></div>
      {basis === 'terrain' && <div className="track"><span>Terrain blocks</span><div className="track-rail">
        {result.samples.slice(0, -1).map((sample, i) => (sample.sun.terrain_blocks || sample.earth.terrain_blocks) && <i key={sample.utc} className="interval blocked" title={dateLabel(sample.utc) + ' UTC'} style={{ left: elevation[i].x + '%', width: (elevation[i + 1].x - elevation[i].x) + '%' }} />)}
      </div></div>}
    </div>
    <div className="set-times">{(['sun', 'earth'] as const).map(body => {
      const event = futureSet(body)
      const rise = futureRise(body)
      const label = body === 'sun' ? 'Sun' : 'Earth'
      return <span key={body}>{event ? label + 'set' : label + 'rise'} <b>{event
        ? dateLabel(event.end_utc) + ' UTC · ' + hours((event.end_seconds - elapsed) / 3600) + ' remaining'
        : rise ? dateLabel(rise.start_utc) + ' UTC' : '—'}</b></span>
    })}</div>
    <p className="fine"><b>Window extrema</b> · Sun max {degrees(metrics.sun.maximum_elevation_deg)} at {dateLabel(metrics.sun.maximum_elevation_utc)} UTC · Earth {degrees(metrics.earth.minimum_elevation_deg)} to {degrees(metrics.earth.maximum_elevation_deg)} · Shadow {hours(metrics.sun.shadow_hours)}</p>
  </section>
}
