import { useEffect, useRef, useState } from 'react'
import { request } from './api'
import { dateLabel, degrees, hours, project, shift } from './planner'
import type { Scenario } from './types'

type Cell = [number, number, number, number, number | null, number, string | null, ...Array<number | string | null>]
type Tile = [number, number]
interface Grid {
  extent_km: number
  spacing_km: number
  tile: Tile | null
  columns: string[]
  cells: Cell[]
}
type Job = { status: 'ready'; grid: Grid } | { status: 'working'; id: string; done: number; total: number } |
  { status: 'failed'; error: string }
const states = ['Insufficient data', 'Fail', 'Marginal', 'Pass']
const colors = ['#384352', '#7956a3', '#f1c45b', '#46d7ba']
const limits = ['#e9b05d', '#59c9f2', '#e697c2', '#a3d692']
const cache = new Map<string, Grid>()
const layers = [
  ['status', 'Overall feasibility'], ['sun', 'Sunlight'], ['earth', 'Direct to Earth'],
  ['golden', 'Golden Hours'], ['limiting_factor', 'Limiting factor'], ['slip_proof', 'Slip-Proof Score'],
] as const

function lookup(cell: Cell, grid: Grid, key: string) {
  return cell[grid.columns.indexOf(key)]
}
function metric(cell: Cell, grid: Grid, key: string) {
  const value = lookup(cell, grid, key)
  return typeof value === 'number' ? value : null
}
function color(cell: Cell, data: Grid, layer: string, period: number) {
  if (layer === 'status') return colors[cell[5]]
  if (layer === 'limiting_factor') {
    if (!cell[5]) return colors[0]
    const reason = cell[6] ?? ''
    if (reason.startsWith('Continuous')) return limits[0]
    if (reason.startsWith('Earth')) return limits[1]
    if (reason.startsWith('Terrain')) return limits[2]
    if (reason.startsWith('Minimum')) return limits[3]
    return colors[3]
  }
  const value = metric(cell, data, layer === 'slip_proof' ? layer : layer + '_' + period + 'h')
  const cap = layer === 'slip_proof' ? 100 : period
  return value === null ? colors[0] : `hsl(${260 - value / cap * 105} 60% ${29 + value / cap * 34}%)`
}

function view(grid: Grid) {
  const { extent_km: extent, spacing_km: spacing, tile } = grid
  return tile ? [(tile[0] * 8 - 0.5) * spacing, ((tile[1] + 1) * 8 - 0.5) * spacing, 8 * spacing]
    : [-extent, extent, extent * 2]
}

export function FeasibilityMap({ base, hillshade, onInspect, onPin, focusLayer }: {
  base: Scenario; hillshade: boolean; focusLayer?: string
  onInspect: (scenario: Scenario, name: string) => void
  onPin: (scenario: Scenario, name: string) => void
}) {
  const [settings, setSettings] = useState<Scenario>(base)
  const [offset, setOffset] = useState(0)
  const [range, setRange] = useState(30)
  const [spacing, setSpacing] = useState(1)
  const [tile, setTile] = useState<Tile | null>(null)
  const [layer, setLayer] = useState<string>(focusLayer ?? 'status')
  useEffect(() => { if (focusLayer) setLayer(focusLayer) }, [focusLayer])
  const [period, setPeriod] = useState(24)
  const [contours, setContours] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [job, setJob] = useState<Job>()
  const [selected, setSelected] = useState<Cell>()
  const [hover, setHover] = useState<Cell>()
  const [retry, setRetry] = useState(0)
  const anchor = useRef<HTMLDivElement>(null)
  const scenario = shift(settings, offset)
  const payload = JSON.stringify({ scenario, spacing_km: tile ? spacing : 1, tile, assessment_days: contours ? 3 : 0, include_resilience: layer === 'slip_proof' })

  useEffect(() => {
    const controller = new AbortController()
    let timer: number
    const hit = cache.get(payload)
    if (hit) {
      setJob({ status: 'ready', grid: hit })
      return
    }
    setJob(undefined)
    async function poll(next?: Job) {
      try {
        const value = next ?? await request<Job>('/feasibility-grid', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, signal: controller.signal,
        })
        if (controller.signal.aborted) return
        setJob(value)
        if (value.status === 'ready') {
          if (cache.size >= 24) {
            const oldest = cache.keys().next().value
            if (oldest) cache.delete(oldest)
          }
          cache.set(payload, value.grid)
        }
        if (value.status === 'working') {
          timer = window.setTimeout(async () => {
            try {
              await poll(await request<Job>('/feasibility-grid/' + value.id, { signal: controller.signal }))
            } catch (error) {
              if (!controller.signal.aborted) setJob({ status: 'failed', error: (error as Error).message })
            }
          }, 400)
        }
      } catch (error) {
        if (!controller.signal.aborted) setJob({ status: 'failed', error: (error as Error).message })
      }
    }
    timer = window.setTimeout(() => void poll(), 220)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [payload, retry])

  useEffect(() => {
    if (!playing || job?.status !== 'ready') return
    const id = window.setTimeout(() => {
      setSelected(undefined)
      setHover(undefined)
      setOffset(value => value >= range ? 0 : value + 1)
    }, 650)
    return () => window.clearTimeout(id)
  }, [offset, range, job, playing])

  useEffect(() => {
    setSelected(undefined)
    setHover(undefined)
  }, [payload])

  const data = job?.status === 'ready' ? job.grid : undefined
  const chosen = hover ?? selected
  const [left, top, width] = data ? view(data) : [-1, 1, 2]
  const setTime = (value: string) => {
    if (value && Number.isFinite(Date.parse(value + 'Z'))) {
      setSettings({ ...settings, landing_utc: new Date(value + 'Z').toISOString() })
      setOffset(0)
    }
  }
  function mapScenario(cell: Cell) {
    return { ...scenario, latitude_deg: cell[2], longitude_deg: cell[3], elevation_m: null }
  }
  function cellName(cell: Cell) {
    return `Grid ${cell[2].toFixed(4)}°, ${cell[3].toFixed(4)}° E`
  }
  function zoom(cell: Cell) {
    setTile([Math.floor(cell[0] / (spacing * 8)), Math.floor(cell[1] / (spacing * 8))])
  }

  return <section className="panel feasibility-map" aria-labelledby="feasibility-title">
    <div className="section-title"><div><h2 id="feasibility-title">Where can we land?</h2><p>Screen the lunar south pole by landing date, visibility and mission rules.</p></div>
      <button onClick={() => { setSettings(base); setOffset(0) }}>Use current scenario</button></div>
    <div className="feasibility-layout">
      <div>
        <div ref={anchor} className="feasibility-image">
          {hillshade && !data?.tile && <img src="/api/south-pole.png" alt="" />}
          {data && <svg viewBox={`${left} ${-top} ${width} ${width}`} aria-label="Feasibility grid" role="group">
            <defs>
              <pattern id="missing-grid" width={data.spacing_km / 4} height={data.spacing_km / 4} patternUnits="userSpaceOnUse">
                <path d={`M 0 0 L ${data.spacing_km / 4} ${data.spacing_km / 4}`} stroke="#b9c9da" strokeWidth={data.spacing_km / 22} opacity=".46"/>
              </pattern>
            </defs>
            {data.tile && hillshade && <image href="/api/south-pole.png" x={-data.extent_km} y={-data.extent_km}
              width={data.extent_km * 2} height={data.extent_km * 2} />}
            {data.cells.map(cell => {
              const key = cell[0] + ':' + cell[1]
              const half = data.spacing_km / 2
              const contour = lookup(cell, data, 'contour')
              return <g key={key}>
                <rect x={cell[0] - half} y={-cell[1] - half} width={2 * half} height={2 * half}
                  fill={color(cell, data, layer, period)} opacity=".78" role="button" tabIndex={selected === cell || (!selected && cell === data.cells[0]) ? 0 : -1}
                  aria-label={cellName(cell) + ', ' + states[cell[5]]} onMouseEnter={() => setHover(cell)} onMouseLeave={() => setHover(undefined)}
                  onClick={() => setSelected(cell)} onFocus={() => setHover(cell)} onBlur={() => setHover(undefined)}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(cell) }
                    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
                      event.preventDefault()
                      const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
                      const dy = event.key === 'ArrowDown' ? -1 : event.key === 'ArrowUp' ? 1 : 0
                      const next = data.cells.findIndex(point => point[0] === cell[0] + dx * data.spacing_km && point[1] === cell[1] + dy * data.spacing_km)
                      if (next >= 0) anchor.current?.querySelectorAll<SVGRectElement>('rect[role=button]')[next]?.focus()
                    }
                  }}
                  stroke={selected === cell ? 'white' : contour === 'always' ? '#83ffe3' : contour === 'date_only' ? '#fff0ac' : contour === 'never' ? '#d5a8ff' : '#142338'}
                  strokeDasharray={contour === 'never' ? '3 2' : undefined} vectorEffect="non-scaling-stroke">
                  <title>{cellName(cell)} · {states[cell[5]]} · {cell[4] === null ? 'Elevation unavailable' : cell[4].toFixed(0) + ' m'}{cell[6] ? ' · ' + cell[6] : ''}</title>
                </rect>
                {!cell[5] && <rect x={cell[0] - half} y={-cell[1] - half} width={2 * half} height={2 * half} fill="url(#missing-grid)" pointerEvents="none" />}
              </g>
            })}
            {settings.latitude_deg <= -80 && (() => {
              const point = project(settings.latitude_deg, settings.longitude_deg)
              return <circle cx={(point.x - 50) * data.extent_km / 50} cy={(point.y - 50) * data.extent_km / 50}
                r={data.spacing_km * 0.16} fill="white" pointerEvents="none" />
            })()}
          </svg>}
          {!data && <div className="feasibility-progress" role="status">{job?.status === 'working' ?
            <>Calculating terrain and visibility <progress value={job.done} max={job.total} /> {job.done} / {job.total} cells</> :
            job?.status === 'failed' ? <>{job.error} <button onClick={() => setRetry(value => value + 1)}>Retry map</button></> : 'Loading feasibility map…'}</div>}
        </div>
        <p className="fine">{data?.tile ? `${data.spacing_km} km detail tile` : '50 km regional screening · choose a cell to open a detail tile'}. Each cell represents its center; the map does not assess landing hazards.</p>
        <div className="map-legend">
          {layer === 'status' ? states.map((state, i) => <span key={state}><i style={{ background: colors[i] }} />{state}</span>) :
            layer === 'limiting_factor' ? ['Sunlight', 'Earth visibility', 'Terrain', 'Sun elevation'].map((text, i) =>
              <span key={text}><i style={{ background: limits[i] }} />{text}</span>) :
              <><span>{layer === 'slip_proof' ? '0%' : '0 h'}</span><i className="hour-scale" /><span>{layer === 'slip_proof' ? '100%' : period + ' h'}</span><span>Hatched · insufficient data</span></>}
        </div>
      </div>
      <div className="map-controls">
        <label>Map base date · UTC<input type="datetime-local" value={dateLabel(settings.landing_utc).replace(' ', 'T')} onChange={event => setTime(event.target.value)} /></label>
        <div className="time-buttons map-play">
          <button onClick={() => setPlaying(!playing)}>{playing ? 'Pause dates' : 'Play dates'}</button>
          <label title="Adjust the playback window">Playback window<select value={range} onChange={event => { setRange(Number(event.target.value)); setOffset(0) }}>
            <option value={30}>30 days</option><option value={90}>90 days</option><option value={180}>180 days</option>
          </select></label>
        </div>
        <label>Landing date · {dateLabel(scenario.landing_utc)} UTC<input aria-label="Map landing date offset" type="range" min={0} max={range} value={offset}
          onChange={event => { setPlaying(false); setOffset(Number(event.target.value)) }} /></label>
        <label>Map layer<select value={layer} onChange={event => setLayer(event.target.value)}>{layers.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <div className="fields">
          <label>Metrics window<select value={period} onChange={event => setPeriod(Number(event.target.value))}>{[24, 48, 72].map(value => <option key={value} value={value}>{value} h</option>)}</select></label>
          <label>Detail spacing<select value={spacing} onChange={event => { setSpacing(Number(event.target.value)); setTile(null) }}>{[0.5, 1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value} km</option>)}</select></label>
        </div>
        <label>Map mission rules<select value={settings.preset} onChange={event => setSettings({ ...settings, preset: event.target.value as Scenario['preset'] })}>
          <option value="lander">Short-duration lander</option><option value="rover">Long-lived rover</option><option value="relay">Relay-supported</option><option value="custom">Custom</option>
        </select></label>
        {settings.preset === 'custom' && ([
          ['continuous_sun_hours', 'Minimum continuous sunlight', 24, 'h'],
          ['dte_hours', 'Minimum Earth visibility', 24, 'h'],
          ['critical_sun_deg', 'Minimum Sun elevation', 90, '°'],
        ] as const).map(([key, label, max, unit]) => <label key={key}>{label} · {settings.custom_rules[key]} {unit}
          <input type="range" min={0} max={max} step={0.5} aria-label={label} value={settings.custom_rules[key]}
            onChange={event => setSettings({ ...settings, custom_rules: { ...settings.custom_rules, [key]: Number(event.target.value) } })} /></label>)}
        <details><summary>Panel and antenna settings</summary>
          <label>Map panel orientation<select value={settings.panel_mode} onChange={event => setSettings({ ...settings, panel_mode: event.target.value as Scenario['panel_mode'] })}>
            <option value="horizontal">Horizontal</option><option value="vertical">Vertical, facing north</option><option value="tracking">Sun tracking</option><option value="polar_tilt">Polar tilt</option>
          </select></label>
          {([['panel_height_m', 'Panel height'], ['antenna_height_m', 'Antenna height']] as const).map(([key, label]) =>
            <label key={key}>{label} · {settings[key]} m<input aria-label={label} type="range" min={0} max={50} step={0.5} value={settings[key]}
              onChange={event => setSettings({ ...settings, [key]: Number(event.target.value) })} /></label>)}
          <p className="fine">Orientation affects the site detail’s relative panel index. Map feasibility uses geometric illumination and mast height.</p>
        </details>
        <label className="check-field"><input type="checkbox" checked={contours} onChange={event => setContours(event.target.checked)} /> Outline strict passes across ±3 days</label>
        {contours && <p className="fine">Mint · always passes. Yellow · passes on selected date only. Dashed purple · never passes in the sampled window.</p>}
        {layer === 'slip_proof' && <p className="fine">±30 days sampled daily. Marginal dates count for half credit.</p>}
        {chosen && data && <aside className="map-cell">
          <strong>{degrees(chosen[2])}, {degrees(chosen[3])} E · {states[chosen[5]]}</strong>
          <p>{chosen[4] === null ? 'Elevation unavailable' : chosen[4].toFixed(0) + ' m elevation'}{chosen[6] && ' · ' + chosen[6]}</p>
          <p>Sun {hours(metric(chosen, data, 'sun_' + period + 'h'))} · Earth {hours(metric(chosen, data, 'earth_' + period + 'h'))} · Golden {hours(metric(chosen, data, 'golden_' + period + 'h'))}</p>
          {layer === 'slip_proof' && <p>Slip-proof: {metric(chosen, data, 'slip_proof')?.toFixed(1) ?? '—'}{metric(chosen, data, 'slip_proof') !== null && '%'}</p>}
          <p>Longest in 72 h · Sun {hours(metric(chosen, data, 'longest_sun_h'))} · Earth {hours(metric(chosen, data, 'longest_earth_h'))}</p>
        </aside>}
        {selected && <div className="map-actions">
          <button onClick={() => onInspect(mapScenario(selected), cellName(selected))}>Open site detail</button>
          <button onClick={() => onPin(mapScenario(selected), cellName(selected))}>Pin cell</button>
          {!tile && <button onClick={() => zoom(selected)}>Open detail tile</button>}
        </div>}
        {tile && <button onClick={() => setTile(null)}>Back to regional map</button>}
      </div>
    </div>
  </section>
}
