import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { request } from './api'
import { dateLabel, degrees, hours } from './planner'
import type { Body, Result } from './types'
import type { Look, SurfaceMesh } from './SurfaceScene'

const Scene = lazy(() => import('./SurfaceScene'))

class SurfaceBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <p role="status">3D rendering is unavailable. Use the 2D panorama.</p> : this.props.children }
}

export function SurfaceView({ result, index, onIndex }: { result: Result; index: number; onIndex: (index: number) => void }) {
  const [low, setLow] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [look, setLook] = useState<Look>({ az: result.samples[index].earth.azimuth_deg, elevation: 2 })
  const [mesh, setMesh] = useState<SurfaceMesh>()
  const [failure, setFailure] = useState('')
  const drag = useRef<{ x: number; y: number } | null>(null)
  const current = result.samples[index]
  const { latitude_deg, longitude_deg, antenna_height_m } = result.scenario

  useEffect(() => {
    if (fallback) return
    const controller = new AbortController()
    setMesh(undefined)
    setFailure('')
    if (latitude_deg > -80 || result.terrain_coverage === 'unavailable') return
    request<SurfaceMesh>('/surface-mesh', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
      body: JSON.stringify({ latitude_deg, longitude_deg, low_detail: low }),
    }).then(data => { if (!controller.signal.aborted) setMesh(data) })
      .catch(error => { if (!controller.signal.aborted) setFailure(error.message) })
    return () => controller.abort()
  }, [latitude_deg, longitude_deg, result.terrain_coverage, low, fallback])

  const basis = result.terrain_coverage === 'complete' ? 'terrain' : 'geometric'
  const windows = result.intervals[basis]
  const duration = result.scenario.duration_hours * 3600
  const start = Date.parse(result.samples[0].utc)
  const elapsed = (Date.parse(current.utc) - start) / 1000
  const firstSet = (body: Body) => windows[body]?.find(window => window.end_seconds > elapsed && window.end_seconds < duration)
  const shadowStart = windows.sun?.flatMap((window, i, all) => i ? [[all[i - 1].end_seconds, window.start_seconds]] : [[0, window.start_seconds]]) ?? []
  if (windows.sun?.length) shadowStart.push([windows.sun[windows.sun.length - 1].end_seconds, duration])
  if (windows.sun?.length === 0) shadowStart.push([0, duration])
  const shadow = shadowStart.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0]
  const moments: { label: string; second?: number; body: Body }[] = [
    { label: 'Sunset', second: firstSet('sun')?.end_seconds, body: 'sun' },
    { label: 'Earthset', second: firstSet('earth')?.end_seconds, body: 'earth' },
    { label: 'Longest shadow', second: shadow && shadow[1] > shadow[0] ? shadow[0] : undefined, body: 'sun' },
    { label: 'Golden hour', second: windows.golden?.[0]?.start_seconds, body: 'earth' },
  ]
  function jump(second: number, body: Body) {
    const at = result.samples.findIndex(sample => Date.parse(sample.utc) >= start + second * 1000)
    if (at < 0) return
    onIndex(at)
    const target = result.samples[at][body]
    setLook({ az: target.azimuth_deg, elevation: Math.max(-16, Math.min(65, target.elevation_deg)) })
  }
  function turn(azimuth: number, elevation: number) {
    setLook(value => ({ az: (value.az + azimuth + 360) % 360, elevation: Math.max(-45, Math.min(75, value.elevation + elevation)) }))
  }
  const unavailable = result.terrain_coverage === 'unavailable'
  const lineOfSight = current.earth.horizon_deg == null ? null : current.earth.elevation_deg > current.earth.horizon_deg

  return <section className="panel surface-view" aria-label="Stand on the Moon">
    <div className="section-title"><div><h2>Stand on the Moon</h2><p>Look around the selected landing site at the current simulation time.</p></div><span className="tag">N · {degrees(look.az)}</span></div>
    <div className="surface-actions">
      <button aria-pressed={fallback} onClick={() => setFallback(!fallback)}>{fallback ? 'Enable 3D' : 'Use 2D panorama'}</button>
      <button aria-pressed={low} disabled={fallback} onClick={() => setLow(!low)}>{low ? 'Higher detail' : 'Lower detail'}</button>
      {moments.map(moment => <button key={moment.label} disabled={moment.second == null} onClick={() => jump(moment.second!, moment.body)}>{moment.label}</button>)}
    </div>
    {fallback || unavailable || failure ? <p className="fine">{failure || (unavailable ? 'LOLA mesh unavailable here. Use the synchronized Local sky panorama below.' : '2D panorama active. See the synchronized Local sky below.')}</p> :
      <div className="surface-stage" tabIndex={0} aria-label="Look around the lunar surface using arrow keys, drag, or touch"
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { x: event.clientX, y: event.clientY }
        }} onPointerMove={event => {
          if (!drag.current) return
          turn((drag.current.x - event.clientX) * 0.18, (event.clientY - drag.current.y) * 0.18)
          drag.current = { x: event.clientX, y: event.clientY }
        }} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
        onKeyDown={event => {
          if (!event.key.startsWith('Arrow')) return
          event.preventDefault()
          turn(event.key === 'ArrowLeft' ? -5 : event.key === 'ArrowRight' ? 5 : 0, event.key === 'ArrowUp' ? 5 : event.key === 'ArrowDown' ? -5 : 0)
        }}>
        <SurfaceBoundary><Suspense fallback={<p>Loading 3D renderer…</p>}>
          {mesh ? <Scene mesh={mesh} sample={current} look={look} low={low} observerHeight={Math.max(0.5, antenna_height_m)} /> : <p>Sampling the local LOLA surface…</p>}
        </Suspense></SurfaceBoundary>
      </div>}
    <div className="sky-values">
      <span>{dateLabel(current.utc)} UTC</span><span className="sun">Sun {degrees(current.sun.elevation_deg)}</span>
      <span className="earth">Earth {degrees(current.earth.elevation_deg)}</span>
      <span className={lineOfSight ? 'earth' : ''}>● DTE {lineOfSight === null ? 'unknown' : lineOfSight ? 'line of sight' : 'obstructed'}</span>
      {current.earth.terrain_blocks && <span>Earth blocked by terrain at azimuth {degrees(current.earth.azimuth_deg)}</span>}
      {(['sun', 'earth'] as const).map(body => {
        const event = firstSet(body)
        return event && <span key={body}>{body === 'sun' ? 'Sunset' : 'Earthset'} in {hours((event.end_seconds - elapsed) / 3600)}</span>
      })}
    </div>
    <label>Surface simulation time<input type="range" min={0} max={result.samples.length - 1} value={index} onChange={event => onIndex(Number(event.target.value))} /></label>
    <p className="fine">24 km LOLA terrain per axis from the observer. Earth phase uses SPICE; its texture orientation, stars, and surface grain are illustrative. Visibility uses the full horizon engine.</p>
  </section>
}
