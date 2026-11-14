import { useEffect, useState } from 'react'
import { request } from './api'
import { Sky, Timeline } from './Charts'
import { dateLabel, degrees, hours } from './planner'
import type { Result } from './types'

interface Mission {
  id: string
  name: string
  latitude_deg: number
  longitude_deg: number
  landing_utc: string
  sources: [string, string][]
  events: { utc: string; label: string; source: string }[]
  observation: string
  observationSource: string
}
interface Prediction {
  days: number; landing_utc: string; basis: string; sun_deg: number; earth_deg: number
  sunset_utc: string | null; earthset_utc: string | null; sun_h: number; earth_h: number; verdict: string
}
interface Replay { mission: Mission; nominal: Result; predictions: Prediction[] }
interface Validation {
  pass: boolean
  rows: {site: string; utc: string; body: string; az: number; el: number; model_az: number; model_el: number; az_error: number; el_error: number}[]
  max: { az: number; el: number }; mean: { az: number; el: number }; threshold: { az: number; el: number }
}

function useGet<T>(path: string | null) {
  const [entry, setEntry] = useState<{ path: string; data?: T; error?: string }>()
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    request<T>(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setEntry({ path, data })
    }).catch(error => {
      if (!controller.signal.aborted) setEntry({ path, error: error.message })
    })
    return () => controller.abort()
  }, [path])
  return entry?.path === path ? entry : undefined
}

export function ValidationBadge() {
  const report = useGet<Validation>('/validation')
  return <a className="tag" href="/validation">{report?.data ? report.data.pass ? 'Horizons validated' : 'Validation outside threshold' : 'Validation'}</a>
}

export function ValidationPage() {
  const result = useGet<Validation>('/validation')
  const report = result?.data
  const precision = (value: number) => value.toFixed(7) + '°'
  return <main className="workspace mission-page">
    <a href="/">← Landing planner</a><h1>Horizons validation</h1>
    <p>Local SPICE results compared with saved JPL Horizons observer references. No live Horizons request is needed to reproduce the comparison.</p>
    {result?.error && <p className="error" role="alert">{result.error}</p>}
    {!result && <p role="status">Checking local SPICE positions…</p>}
    {report && <section className="panel verdict">
      <div className="section-title"><h2>Topocentric Sun and Earth angles</h2><span className="tag">{report.pass ? 'Within tolerance' : 'Outside tolerance'}</span></div>
      <p>Azimuth max {precision(report.max.az)}, mean {precision(report.mean.az)}. Elevation max {precision(report.max.el)}, mean {precision(report.mean.el)}. Threshold {precision(report.threshold.el)} per angle.</p>
      <div className="table-scroll"><table><thead><tr><th>Site · UTC</th><th>Body</th><th>SPICE az / el</th><th>Horizons az / el</th><th>Absolute errors az / el</th></tr></thead>
        <tbody>{report.rows.map(row => <tr key={row.site + row.utc + row.body}><th>{row.site}<small>{dateLabel(row.utc)} UTC</small></th><td>{row.body}</td>
          <td>{precision(row.model_az)} / {precision(row.model_el)}</td><td>{precision(row.az)} / {precision(row.el)}</td><td>{precision(row.az_error)} / {precision(row.el_error)}</td></tr>)}</tbody></table></div>
      <p className="fine">Airless apparent angles for a lunar coordinate observer. The CI regression recomputes these angles against the frozen references. Terrain is outside this validation.</p>
      <a href="https://ssd-api.jpl.nasa.gov/doc/horizons.html">JPL Horizons API documentation ↗</a>
    </section>}
  </main>
}

export function ReplayPage() {
  const catalog = useGet<Mission[]>('/backtests')
  const [choice, setChoice] = useState(new URLSearchParams(location.search).get('mission') ?? 'apollo-17')
  const [index, setIndex] = useState(0)
  const loaded = useGet<Replay>('/backtests/' + encodeURIComponent(choice))
  const data = loaded?.data
  const nominal = data?.predictions[0]
  return <main className="workspace mission-page">
    <div className="section-title"><a href="/">← Landing planner</a><ValidationBadge /></div>
    <h1>Mission Replay</h1><p>Replay documented landings and see how a different date would have changed their environment.</p>
    <label>Historical landing<select value={choice} onChange={event => { setChoice(event.target.value); setIndex(0) }}>
      {catalog?.data?.map(mission => <option value={mission.id} key={mission.id}>{mission.name}</option>)}
    </select></label>
    {(catalog?.error || loaded?.error) && <p className="error" role="alert">{catalog?.error || loaded?.error}</p>}
    {!loaded && <p role="status">Computing mission replay…</p>}
    {data && nominal && <>
      <section className="panel verdict"><h2>{data.mission.name}</h2>
        <p>{dateLabel(data.mission.landing_utc)} UTC · {degrees(data.mission.latitude_deg)}, {degrees(data.mission.longitude_deg)} E</p>
        <ul>{data.mission.events.map(event => <li key={event.utc}><span>{event.utc.includes('T') ? dateLabel(event.utc) + ' UTC' : event.utc} · {event.label}</span><a href={event.source}>Source ↗</a></li>)}</ul>
        <p>{data.mission.observation} <a href={data.mission.observationSource}>Source ↗</a></p>
        <div className="map-legend">{data.mission.sources.map(([label, url]) => <a key={url} href={url}>{label} ↗</a>)}</div>
      </section>
      <Sky result={data.nominal} index={index} />
      <label>Replay time · {dateLabel(data.nominal.samples[index].utc)} UTC<input type="range" min={0} max={data.nominal.samples.length - 1} value={index} onChange={event => setIndex(Number(event.target.value))} /></label>
      <Timeline result={data.nominal} index={index} onIndex={setIndex} />
      <section className="panel verdict">
        <div className="section-title"><h2>What LunaSite would have told planners</h2></div>
        <p>At landing the computed Sun elevation was {degrees(nominal.sun_deg)} and Earth elevation was {degrees(nominal.earth_deg)}. The first day had {hours(nominal.sun_h)} of sunlight and {hours(nominal.earth_h)} of Earth-center visibility using {nominal.basis === 'terrain' ? 'the terrain horizon' : 'the reference sphere'}.</p>
        <h3>Slip what-if</h3>
        <div className="table-scroll"><table><thead><tr><th>Landing · UTC</th><th>Sun / Earth elevation</th><th>Sun / Earth first day</th><th>Next sunset / Earthset</th><th>Verdict</th></tr></thead>
          <tbody>{data.predictions.map(row => <tr key={row.days}><th>{row.days ? '+' + row.days + ' days' : 'Historical landing'}<small>{dateLabel(row.landing_utc)}</small></th>
            <td>{degrees(row.sun_deg)} / {degrees(row.earth_deg)}</td><td>{hours(row.sun_h)} / {hours(row.earth_h)}</td>
            <td>{row.sunset_utc ? dateLabel(row.sunset_utc) : '—'} / {row.earthset_utc ? dateLabel(row.earthset_utc) : '—'}</td><td>{row.verdict}</td></tr>)}</tbody></table></div>
        <p className="fine">A dash means no set event was found in the model window. Line of sight describes geometry. The mission log describes actual operations.</p>
      </section>
    </>}
  </main>
}
