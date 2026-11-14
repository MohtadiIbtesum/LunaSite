import { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { evaluate, request } from './api'
import { PolarMap, Sky, Timeline } from './Charts'
import { atSite, dateLabel, defaultSite, hours, initial, shift } from './planner'
import type { DatasetStatus, Result, Scenario, Site } from './types'
import { Planning } from './Planning'
import { Resilience, scoreLabel } from './Resilience'
import type { ResilienceResult } from './Resilience'
import { FeasibilityMap } from './FeasibilityMap'
import { ReplayPage, ValidationBadge, ValidationPage } from './MissionPages'
import { explorerStops, RoverChallenge, useAudienceMode } from './Explorer'
import { demoStops, Tour } from './Tour'
import { SurfaceView } from './SurfaceView'
import { Assistant } from './Assistant'
import { FieldGuide } from './FieldGuide'
import { readScenario } from './exports'
import './style.css'

function App() {
  const [mode, setMode] = useAudienceMode()
  const [story, setStory] = useState(false)
  const [focusLayer, setFocusLayer] = useState<string>()
  const [demo, setDemo] = useState(false)
  const [demoReplay, setDemoReplay] = useState(false)
  const [demoRecommendation, setDemoRecommendation] = useState(false)
  const [mapVersion, setMapVersion] = useState(0)
  const [mappedName, setMappedName] = useState('')
  const [pinned, setPinned] = useState<{ scenario: Scenario; name: string }>()
  const [mapOpen, setMapOpen] = useState(false)
  const [sites, setSites] = useState<Site[]>([])
  const [dataset, setDataset] = useState<DatasetStatus>()
  const [selected, setSelected] = useState(() => readScenario(location.search) === initial ? defaultSite : 'custom')
  const [scenario, setScenario] = useState<Scenario>(() => readScenario(location.search))
  const [resilience, setResilience] = useState<ResilienceResult>()
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState('')
  const [catalogError, setCatalogError] = useState('')
  const [busy, setBusy] = useState(true)
  const [index, setIndex] = useState(0)
  const [surfaceOpen, setSurfaceOpen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)

  useEffect(() => {
    request<Site[]>('/sites').then(setSites).catch(error => setCatalogError(error.message))
    request<DatasetStatus>('/datasets/status').then(setDataset).catch(error => setCatalogError(error.message))
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      evaluate(scenario, controller.signal).then(data => {
        setResult(data); setBusy(false)
      }).catch((failure: Error) => {
        if (failure.name !== 'AbortError') { setError(failure.message); setBusy(false) }
      })
    }, 180)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [scenario])
  useEffect(() => {
    if (!playing || !result) return
    const timer = window.setInterval(() => {
      setIndex(current => (current + 1) % result.samples.length)
    }, 500 / speed)
    return () => window.clearInterval(timer)
  }, [playing, result, speed])

  const apply = useCallback((next: Scenario) => {
    setBusy(true); setError(''); setResilience(undefined); setResult(undefined); setIndex(0); setPlaying(false); setScenario(next)
  }, [])
  const demoStop = useCallback((stop: number) => {
    const nominal = { ...initial, landing_utc: '2028-07-21T00:00:00.000Z' }
    const ridge = { ...nominal, latitude_deg: -89.4632, longitude_deg: -137.49, duration_hours: 72 }
    if (stop === 0) { setMapOpen(true); setMapVersion(value => value + 1); setSelected(defaultSite); apply(nominal); setDemoReplay(false) }
    setDemoRecommendation(stop === 3)
    if (stop === 1) setPinned({ scenario: { ...nominal, latitude_deg: -88.6834, longitude_deg: -67.9321 }, name: 'de Gerlache Rim' })
    if (stop === 2) {
      setSelected('connecting-ridge'); apply(ridge); setSurfaceOpen(true)
      setPinned({ scenario: ridge, name: 'Connecting Ridge' })
    }
    if (stop === 4) setDemoReplay(true)
  }, [apply])
  const explorerStop = useCallback((stop: number) => {
    if (stop < 2) { setMapOpen(true); setFocusLayer(stop === 0 ? 'status' : 'sun') }
    if (stop === 2 || stop === 3) { setSurfaceOpen(true); setIndex(0); setPlaying(stop === 3) }
    if (stop === 4) apply(shift(initial, 14))
    if (stop > 4) setPlaying(false)
  }, [apply])
  useEffect(() => {
    if (mode !== 'planner') return
    const handler = (event: KeyboardEvent) => {
      if (!event.altKey || (event.target as HTMLElement)?.matches('input, textarea, select, [contenteditable]')) return
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      event.preventDefault()
      apply(shift(scenario, event.key === 'ArrowLeft' ? -1 : 1))
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [scenario, apply, mode])
  function selectSite(site: Site) {
    setSelected(site.id)
    apply(atSite(scenario, site))
  }
  const site = sites.find(item => item.id === selected)
  const title = site?.name ?? (selected === defaultSite ? 'Malapert Massif' : selected === 'map' ? mappedName : 'Custom location')
  const basis = result?.terrain_coverage === 'unavailable' ? 'geometric' : 'terrain'
  const summary = result?.metrics[basis]

  return <>
    <header className="topbar"><div className="brand"><img className="moon-mark" src="/lunasite.svg" alt="" /><b>LunaSite</b></div>
      <span className="header-label">LUNAR MISSION PLANNING</span>
      <div className="audience-switch" aria-label="Audience mode">
        <button aria-pressed={mode === 'planner'} onClick={() => { setMode('planner'); setStory(false) }}>Planner</button>
        <button aria-pressed={mode === 'explorer'} onClick={() => setMode('explorer')}>Explorer</button>
      </div>
      <button className="demo-launch" onClick={() => { setDemoReplay(false); setDemo(true) }}>Demo</button>
      <span className="data-status"><i className={dataset && dataset.missing_kernels.length === 0 ? 'ready' : ''} />JPL DE440 · LOLA</span>
    </header>
    <main className={mode === 'explorer' ? 'workspace explorer-mode' : 'workspace'}>
      <div className="intro"><div><h1>Landing planner</h1><p>Evaluate sunlight, direct-to-Earth visibility, and terrain at a lunar landing site.</p></div>
        <div className="mission-coordinate"><span>SELECTED SITE</span><strong>{title}</strong></div></div>
      {mode === 'explorer' && <section className="panel verdict explorer-intro"><div className="section-title"><div><h2>Why can’t we just land anywhere?</h2><p>Follow the sunlight, look for Earth, and see what happens when a launch date moves.</p></div><button onClick={() => setStory(true)}>Start guided story</button></div></section>}
      {catalogError && <p className="error" role="alert">{catalogError}</p>}
      <details className="map-entry" open={mapOpen} onToggle={event => setMapOpen(event.currentTarget.open)}>
        <summary>Explore the feasibility map</summary>
        {mapOpen && <FeasibilityMap key={mapVersion} base={scenario} focusLayer={focusLayer} hillshade={!!dataset?.hillshade_available}
          onInspect={(next, name) => {
            setSelected('map'); setMappedName(name); apply(next)
            document.getElementById('site-detail')?.scrollIntoView({ block: 'start' })
          }} onPin={(next, name) => setPinned({ scenario: next, name })} />}
      </details>
      <div id="site-detail" className="layout">
        <aside className="side">
          <section className="panel controls">
            <div className="section-title"><h2>Landing scenario</h2></div>
            <label>Search site catalog<input type="search" list="site-catalog" key={selected + (site?.id ?? '')} defaultValue={site ? (site.mission ?? site.name) : ''} placeholder="Select or type name" onChange={event => {
              const match = sites.find(item => (item.mission ?? item.name) === event.target.value)
              if (match) selectSite(match)
            }} /><datalist id="site-catalog">{sites.map(item => <option value={item.mission ?? item.name} key={item.id}>{item.name}</option>)}</datalist></label>
            <div className="fields">
              <label>Latitude °<input type="number" min="-90" max="90" step="any" key={'lat-' + scenario.latitude_deg} defaultValue={scenario.latitude_deg}
                onBlur={event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= -90 && value <= 90 && value !== scenario.latitude_deg) { setSelected('custom'); apply({ ...scenario, latitude_deg: value, elevation_m: null }) } }} /></label>
              <label>Longitude °E<input type="number" min="-180" max="180" step="any" key={'lon-' + scenario.longitude_deg} defaultValue={scenario.longitude_deg}
                onBlur={event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= -180 && value <= 180 && value !== scenario.longitude_deg) { setSelected('custom'); apply({ ...scenario, longitude_deg: value, elevation_m: null }) } }} /></label>
            </div>
            {site && <a href={site.source_url} target="_blank" rel="noreferrer" className="fine">{site.status === 'feature_center' ? 'Approximate feature center' : site.status === 'candidate' ? 'Approximate candidate study point' : 'Verified landing coordinates'} ↗</a>}
            <label>Landing time · UTC<input type="datetime-local" value={dateLabel(scenario.landing_utc).replace(' ', 'T')} onChange={event => {
              if (event.target.value) apply({ ...scenario, landing_utc: new Date(event.target.value + 'Z').toISOString() })
            }} /></label>
            <div className="time-buttons" aria-label="Shift landing date">
              {[-7, -1, 1, 7].map(days => <button key={days} onClick={() => apply(shift(scenario, days))}>{days > 0 ? '+' : '−'}{Math.abs(days)}d</button>)}
            </div>
            <div className="fields">
              <label>Panel (m)<input type="number" min="0" max="50" step="0.1" defaultValue={scenario.panel_height_m}
                onBlur={event => { const v = event.target.valueAsNumber; if (v >= 0 && v <= 50 && v !== scenario.panel_height_m) apply({ ...scenario, panel_height_m: v }) }} /></label>
              <label>Antenna (m)<input type="number" min="0" max="50" step="0.1" defaultValue={scenario.antenna_height_m}
                onBlur={event => { const v = event.target.valueAsNumber; if (v >= 0 && v <= 50 && v !== scenario.antenna_height_m) apply({ ...scenario, antenna_height_m: v }) }} /></label>
            </div>
            <label>Mission rules<select value={scenario.preset} onChange={event => apply({ ...scenario, preset: event.target.value as Scenario['preset'] })}>
              <option value="lander">Short-duration lander</option><option value="rover">Long-lived rover</option><option value="relay">Relay-supported</option><option value="custom">Custom thresholds</option>
            </select></label>
            {scenario.preset === 'custom' && <div className="fields">
              {([['continuous_sun_hours', 'Continuous Sun (h)', 0, 24], ['dte_hours', 'Earth visibility (h)', 0, 24], ['critical_sun_deg', 'Minimum Sun (°)', 0, 90], ['critical_hours', 'Critical window (h)', 0.1, 24], ['marginal_fraction', 'Marginal fraction', 0, 0.5]] as const).map(([key, label, min, max]) =>
                <label key={key}>{label}<input type="number" min={min} max={max} step={0.01} defaultValue={scenario.custom_rules[key]} onBlur={event => {
                  const value = event.target.valueAsNumber
                  if (value >= min && value <= max && value !== scenario.custom_rules[key]) apply({ ...scenario, custom_rules: { ...scenario.custom_rules, [key]: value } })
                }} /></label>)}
            </div>}
            <label>Panel orientation<select value={scenario.panel_mode} onChange={event => apply({ ...scenario, panel_mode: event.target.value as Scenario['panel_mode'] })}>
              <option value="horizontal">Horizontal</option><option value="vertical">Vertical, facing north</option><option value="tracking">Sun tracking</option><option value="polar_tilt">Polar tilt, facing north</option>
            </select></label>
            <label>Time horizon<select value={scenario.duration_hours} onChange={event => apply({ ...scenario, duration_hours: Number(event.target.value) })}>
              <option value={24}>First 24 hours</option><option value={709}>One lunar cycle · ≈29.5 days</option><option value={2160}>90 days</option>
            </select></label>
          </section>
          <PolarMap sites={sites} scenario={scenario} coverage={result?.terrain_coverage} hillshade={!!dataset?.hillshade_available} onSite={selectSite}
            onCoordinates={point => { setSelected('custom'); apply({ ...scenario, ...point }) }} />
        </aside>
        <div className="analysis" aria-busy={busy}>
          <p className="print-context">
            {title} · {scenario.latitude_deg}° latitude, {scenario.longitude_deg}° east · Landing {dateLabel(scenario.landing_utc)} UTC
            {result && <><br />Model {result.model} · Frame {result.frame} · {result.dem ?? 'DEM unavailable'} · {scenario.step_minutes}-minute samples<br />
              Kernels {result.kernels.join(', ')} · Panel {scenario.panel_height_m} m · Antenna {scenario.antenna_height_m} m</>}
          </p>
          <div className={mode === 'explorer' ? 'metrics explorer-metrics' : 'metrics'}>
            <section className="panel stat sun"><span>{mode === 'explorer' ? '☀ Hours in sunlight' : 'Sunlight'}</span><strong>{hours(summary?.sun.first_24h?.total_hours)}</strong><p>{basis === 'geometric' ? 'Reference sphere · first 24 h' : 'First 24 hours'}</p></section>
            <section className="panel stat earth"><span>{mode === 'explorer' ? '◉ Hours to see Earth' : 'Direct to Earth'}</span><strong>{hours(summary?.earth.first_24h?.total_hours)}</strong><p>Earth center · first 24 h</p></section>
            <section className="panel stat golden"><span>{mode === 'explorer' ? '◈ Hours with both' : 'Golden Hours'}</span><strong>{hours(summary?.golden.first_24h?.total_hours)}</strong><p>Simultaneous visibility · first 24 h</p></section>
          </div>
          {busy && <section className="panel placeholder" role="status">Calculating Sun, Earth, and terrain geometry…</section>}
          {error && <section className="panel placeholder error" role="alert">{error} <button onClick={() => apply({ ...scenario })}>Retry</button></section>}
          {result && <>
            <details id="surface-viewport" className="surface-entry" open={surfaceOpen} onToggle={event => setSurfaceOpen(event.currentTarget.open)}>
              <summary>Stand on the Moon</summary>
              {surfaceOpen && <SurfaceView result={result} index={index} onIndex={value => { setPlaying(false); setIndex(value) }} />}
            </details>
            <Sky result={result} index={index} />
            <div className="panel playback">
              <button onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
              <input type="range" aria-label="Simulation time" aria-valuetext={dateLabel(result.samples[index].utc) + ' UTC'} min={0} max={result.samples.length - 1} value={index}
                onChange={event => { setPlaying(false); setIndex(Number(event.target.value)) }} />
              <select aria-label="Playback speed" value={speed} onChange={event => setSpeed(Number(event.target.value))}><option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option></select>
            </div>
            <Timeline result={result} index={index} onIndex={value => { setPlaying(false); setIndex(value) }} />
            <section className="panel verdict">
              <div className="section-title"><h2>Mission verdict</h2><span className={'tag ' + result.verdict.status.toLowerCase().replaceAll(' ', '-')}>{result.verdict.status}</span></div>
              <p>Landing at {title} on {dateLabel(scenario.landing_utc)} UTC yields {hours(summary?.sun.first_24h?.total_hours)} of sunlight and {hours(summary?.earth.first_24h?.total_hours)} of direct-to-Earth visibility in the first 24 hours{basis === 'geometric' ? ' on the reference sphere' : ''}.</p>
              {resilience && <p><strong>Slip-proof: {scoreLabel(resilience.score)}</strong> · {resilience.passes} of {resilience.total} landing times pass outright.</p>}
              <p>{result.verdict.limiting_factor ? 'Limiting condition: ' + result.verdict.limiting_factor : 'All configured mission thresholds are met.'}</p>
              {mode === 'planner' && <ul>{result.verdict.rules.map(rule => <li key={rule.name}><span>{rule.name}</span><b>{rule.actual === null ? 'Unavailable' : rule.actual.toFixed(2) + ' ' + rule.unit} / {rule.required} {rule.unit} · {rule.status}</b></li>)}</ul>}
              {result.warnings.map(warning => <p className="fine" key={warning}>{warning}</p>)}
            </section>
            <Resilience scenario={scenario} onReport={setResilience} />
          </>}
        </div>
      </div>
      {(mode === 'planner' || demo) && <Planning scenario={scenario} name={title} result={result} pinned={pinned} demoRecommendation={demoRecommendation} />}
      {mode === 'explorer' && <RoverChallenge sites={sites} base={scenario} />}
      {story && <Tour stops={explorerStops} timed={false} onStop={explorerStop} onClose={() => setStory(false)} />}
      {mode === 'planner' && <Assistant scenario={scenario} />}
      <FieldGuide />
      {demoReplay && <section id="demo-replay" className="panel verdict"><div className="section-title"><h2>Mission Replay</h2><ValidationBadge /></div><iframe title="Apollo 17 mission replay" src="/backtests?mission=apollo-17" /></section>}
      {demo && <Tour stops={demoStops} timed onStop={demoStop} onClose={() => { setDemo(false); setDemoReplay(false); setDemoRecommendation(false) }} />}
      <footer><span>LunaSite · Lunar environmental planning</span><a href="/backtests">Mission Replay</a><ValidationBadge /><span>All times UTC · {result?.frame ?? 'Moon-fixed coordinates'}</span></footer>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(location.pathname === '/backtests' ? <ReplayPage /> : location.pathname === '/validation' ? <ValidationPage /> : <App />)
