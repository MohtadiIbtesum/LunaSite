import { useEffect, useState } from 'react'
import { evaluate } from './api'
import { dateLabel, hours, shift } from './planner'
import { download } from './exports'
import type { Result, Scenario, Site, Window } from './types'
import type { TourStop } from './Tour'

export const explorerStops: TourStop[] = [
  { title: 'Why can’t we just land anywhere?', caption: 'Pick a date to see where the Moon offers both sunlight and a view of Earth.', target: 'feasibility-title', seconds: 20 },
  { title: 'See the shape of the Moon', caption: 'A digital elevation model (DEM) maps surface height. This one comes from laser measurements made by the Lunar Orbiter Laser Altimeter (LOLA).', target: 'feasibility-title', seconds: 20 },
  { title: 'Look above the ridges', caption: 'The terrain horizon mask gives the height of the skyline in every direction. It lets us check whether a ridge blocks the Sun or Earth.', target: 'surface-viewport', seconds: 20 },
  { title: 'Find home', caption: 'Direct-to-Earth (DTE) visibility asks whether the lander can see the center of Earth. The Moon’s apparent wobble, called libration, moves Earth across the sky.', target: 'surface-viewport', seconds: 20 },
  { title: 'Move the launch date', caption: 'An ephemeris gives the positions of the Sun and Earth over time. A schedule shift can change the surface environment completely.', target: 'site-detail', seconds: 20 },
  { title: 'Leave room for delays', caption: 'Slip resilience looks at many potential landing times. Find a site that can still work when the launch date moves.', target: 'resilience-title', seconds: 20 },
  { title: 'Keep the rover alive', caption: 'Choose a site and date to see how a simple battery and communication model responds during two weeks on the Moon.', target: 'rover-challenge', seconds: 20 },
]

function visible(windows: Window[], second: number) {
  return windows.some(window => window.start_seconds <= second && second < window.end_seconds)
}

function simulate(result: Result) {
  const terrain = result.intervals.terrain
  if (result.terrain_coverage !== 'complete' || !terrain.sun || !terrain.earth) return null
  let battery = 24
  let survived = true
  let contact = 0
  const trace: { hour: number; battery: number; link: boolean; sunlight: boolean; alive: boolean }[] = []
  const start = Date.parse(result.samples[0].utc)
  for (let i = 0; i < result.samples.length - 1; i++) {
    const current = result.samples[i], next = result.samples[i + 1]
    const left = (Date.parse(current.utc) - start) / 1000
    const right = (Date.parse(next.utc) - start) / 1000
    const hour = (right - left) / 3600
    const sun = visible(terrain.sun, (left + right) / 2)
    const earth = visible(terrain.earth, (left + right) / 2)
    const panel = ((current.panel_index ?? 0) + (next.panel_index ?? 0)) / 2
    battery = Math.max(0, Math.min(24, battery + ((sun ? 3 * panel : 0) - 1) * hour))
    survived = survived && battery > 0
    if (earth && survived) contact += hour
    trace.push({ hour: right / 3600, battery, link: earth, sunlight: sun, alive: survived })
  }
  const aliveHours = trace.filter(step => step.alive).at(-1)?.hour ?? 0
  return { survived, contact, trace, score: 80 * aliveHours / 336 + 20 * contact / 336, aliveHours }
}

export function RoverChallenge({ sites, base }: { sites: Site[]; base: Scenario }) {
  const choices = sites.filter(site => site.status === 'candidate')
  const [choice, setChoice] = useState('malapert')
  const [offset, setOffset] = useState(0)
  const [report, setReport] = useState<ReturnType<typeof simulate>>()
  const [alternative, setAlternative] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [share, setShare] = useState('')
  const scenario = (site: Site, days: number) => shift({
    ...base, latitude_deg: site.latitude_deg, longitude_deg: site.longitude_deg, elevation_m: site.elevation_m,
    panel_mode: 'tracking', panel_height_m: 1.5, antenna_height_m: 2, preset: 'rover', duration_hours: 336,
  }, days)
  async function run() {
    const site = choices.find(item => item.id === choice)
    if (!site) return
    setBusy(true); setError(''); setReport(undefined); setAlternative(undefined); setShare('')
    try {
      const original = await evaluate(scenario(site, offset))
      const trial = simulate(original)
      setReport(trial)
      const candidates = choices.filter(item => item.id !== site.id).slice(0, 4)
      const options = await Promise.all(candidates.map(async candidate => ({
        name: candidate.name, output: simulate(await evaluate(scenario(candidate, offset))),
      })))
      const ranked = options.filter(item => item.output !== null).sort((a,b) => (b.output?.score ?? 0) - (a.output?.score ?? 0))
      const better = ranked.find(item => item.output && item.output.score > (trial?.score ?? -1))
      setAlternative(better ? `${better.name} scored ${better.output!.score.toFixed(1)} with the same date and equipment.` : 'No tested candidate scored higher on the same date.')
      if (trial) {
        const url = new URL(location.href)
        url.searchParams.set('mode', 'explorer')
        url.searchParams.set('scenario', JSON.stringify(original.scenario))
        const text = `LunaSite rover challenge · ${site.name} · ${dateLabel(original.scenario.landing_utc)} UTC · score ${trial.score.toFixed(1)} / 100 · powered ${hours(trial.aliveHours)} · contact ${hours(trial.contact)}`
        setShare(text + '\n' + url.href)
      }
    } catch (failure) { setError((failure as Error).message) }
    finally { setBusy(false) }
  }
  return <section id="rover-challenge" className="panel verdict">
    <div className="section-title"><div><h2>Keep the rover alive</h2><p>Complete a 14-day surface mission with a fixed battery, tracking panel, and antenna.</p></div></div>
    <div className="planning-controls"><label>Challenge landing site<select value={choice} onChange={event => setChoice(event.target.value)}>
      {choices.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}</select></label>
      <label>Challenge date shift<select value={offset} onChange={event => setOffset(Number(event.target.value))}>
        {[-5, -2, 0, 2, 5].map(day => <option key={day} value={day}>{day > 0 ? '+' : ''}{day} days</option>)}</select></label>
      <button disabled={busy || !choices.length} onClick={run}>{busy ? 'Simulating…' : 'Start rover challenge'}</button></div>
    <p className="fine">Base landing date {dateLabel(base.landing_utc)} UTC. The game uses a 24 load-hour battery, a 3× solar charge rate scaled by incidence, and continuous unit consumption. A depleted rover stays out of service. Score weights survival time 80% and available contact 20%.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {report === null && <p>Complete terrain visibility is unavailable at this point.</p>}
    {report && <>
      <p><strong>{report.score.toFixed(1)} / 100</strong> · {report.survived ? 'Rover survived' : 'Rover depleted its battery'} · Powered {hours(report.aliveHours)} · Contact {hours(report.contact)}</p>
      <svg className="rover-trace" viewBox="0 0 600 120" role="img" aria-label="Battery, sunlight, Earth visibility, and survival over fourteen days">
        {report.trace.map((row, i) => <g key={row.hour}>
          {row.sunlight && <rect x={i * 600 / report.trace.length} y={85} width={600 / report.trace.length + 0.2} height="8" fill="var(--sun)"/>}
          {row.link && <rect x={i * 600 / report.trace.length} y={94} width={600 / report.trace.length + 0.2} height="8" fill="var(--earth)"/>}
          {row.alive && <rect x={i * 600 / report.trace.length} y={103} width={600 / report.trace.length + 0.2} height="8" fill="var(--golden)"/>}
        </g>)}
        <polyline fill="none" stroke="white" strokeWidth="1.5" points={report.trace.map(row => row.hour / 336 * 600 + ',' + (80 - row.battery * 3)).join(' ')} />
      </svg>
      <p className="fine">White · battery, gold · sunlight, cyan · Earth visibility, violet · rover alive</p>
    </>}
    {alternative && <p><strong>What you could have done</strong> · {alternative}</p>}
    {share && <button onClick={() => download('lunasite-rover-result.txt', share, 'text/plain')}>Save shareable result card</button>}
  </section>
}

export function useAudienceMode() {
  const [mode, setMode] = useState<'planner' | 'explorer'>(() => {
    const saved = new URLSearchParams(location.search).get('mode') ?? localStorage.getItem('lunasite-mode')
    return saved === 'explorer' ? 'explorer' : 'planner'
  })
  useEffect(() => {
    const url = new URL(location.href)
    url.searchParams.set('mode', mode)
    history.replaceState(null, '', url)
    localStorage.setItem('lunasite-mode', mode)
  }, [mode])
  return [mode, setMode] as const
}
