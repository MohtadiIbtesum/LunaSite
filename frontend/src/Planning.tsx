import { useEffect, useState } from 'react'
import { evaluate, request } from './api'
import { download, downloadSky, scenarioCsv, shareUrl } from './exports'
import { getResilience, scoreLabel } from './Resilience'
import { dateLabel, hours, shift } from './planner'
import type { Result, Scenario, Status, WindowKind } from './types'

interface Saved {
  name: string
  result: Result
}
interface Row {
  name: string
  offset_days: number
  landing_utc: string
  distance_km: number
  status: Status
  limiting_factor: string | null
  hours: Record<WindowKind, number | null>
  score: number | null
  slip_proof_percent?: number | null
}
interface Slip {
  rows: Row[]
  date_options: Row[]
  site_options: Row[]
}
const statusClass = (status: string) => status.toLowerCase().replaceAll(' ', '-')
const statusText: Record<Status, string> = { PASS: 'P', MARGINAL: 'M', FAIL: 'F', 'INSUFFICIENT DATA': '?' }

export function Planning({ scenario, name, result, pinned, demoRecommendation }: {
  scenario: Scenario; name: string; result?: Result; pinned?: { scenario: Scenario; name: string }; demoRecommendation?: boolean
}) {
  const [robustness, setRobustness] = useState<Record<string, number | null>>({})
  const [saved, setSaved] = useState<Saved[]>([])
  const [days, setDays] = useState(14)
  const [distance, setDistance] = useState(150)
  const [range, setRange] = useState(14)
  const [slip, setSlip] = useState<Slip>()
  const [cell, setCell] = useState<Row>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [link, setLink] = useState('')
  const groups = [...new Set(slip?.rows.map(row => row.name))]
  const robustnessKey = (entry: Saved) => JSON.stringify(entry.result.scenario)
  const entries = saved.length > 0 ? saved : result ? [{ name, result }] : []
  const active = [...entries].sort((a, b) => (robustness[robustnessKey(b)] ?? -1) - (robustness[robustnessKey(a)] ?? -1))

  useEffect(() => {
    const controller = new AbortController()
    const requests = saved.flatMap(entry => {
      const key = JSON.stringify(entry.result.scenario)
      if (key in robustness) return []
      return [getResilience(entry.result.scenario, 30, 24, 0.5, controller.signal)
        .then(report => [key, report.score] as const)]
    })
    if (requests.length) void Promise.all(requests)
      .then(scores => {
        if (!controller.signal.aborted) setRobustness(values => ({ ...values, ...Object.fromEntries(scores) }))
      })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [saved, robustness])

  useEffect(() => {
    if (!pinned) return
    const controller = new AbortController()
    setError('')
    evaluate(pinned.scenario, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return
        setSaved(current => {
          const exists = current.some(item => item.name === pinned.name &&
            JSON.stringify(item.result.scenario) === JSON.stringify(data.scenario))
          return exists || current.length >= 4 ? current : [...current, { name: pinned.name, result: data }]
        })
      })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [pinned])

  async function duplicate() {
    if (!result || saved.length >= 4) return
    setBusy(true); setError('')
    try {
      const data = await evaluate(shift(scenario, days))
      setSaved(current => [...(current.length ? current : [{ name, result }]), { name, result: data }].slice(0, 4))
    } catch (failure) { setError((failure as Error).message) }
    finally { setBusy(false) }
  }

  async function calculate() {
    setBusy(true); setError(''); setSlip(undefined); setCell(undefined)
    try {
      setSlip(await request<Slip>('/launch-slip', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario, days: range, distance_km: distance }),
      }))
    } catch (failure) { setError((failure as Error).message) }
    finally { setBusy(false) }
  }

  useEffect(() => {
    if (!demoRecommendation) return
    const controller = new AbortController()
    const demoScenario = { ...scenario, latitude_deg: -85.9948, longitude_deg: -0.23578,
      landing_utc: '2028-08-05T00:00:00Z', elevation_m: null, duration_hours: 24,
      preset: 'lander', panel_height_m: 1.5, antenna_height_m: 2, step_minutes: 20 }
    setBusy(true); setError(''); setCell(undefined); setSlip(undefined)
    request<Slip>('/launch-slip', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
      body: JSON.stringify({ scenario: demoScenario, days: 3, distance_km: 150 }),
    }).then(report => { if (!controller.signal.aborted) setSlip(report) })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => { controller.abort(); setBusy(false) }
  }, [demoRecommendation, scenario])

  function metric(item: Saved, kind: WindowKind) {
    return item.result.terrain_coverage === 'complete' ? item.result.metrics.terrain[kind].first_24h?.total_hours : null
  }

  return <div className="planning">
    <section className="panel verdict">
      <div className="section-title"><div><h2>Scenario comparison</h2><p>Save up to four site and date combinations.</p></div>
        <div className="export-controls">
          <button disabled={!result} onClick={() => result && download('lunasite-scenario.json', JSON.stringify(result, null, 2), 'application/json')}>Export JSON</button>
          <button disabled={!result} onClick={() => result && download('lunasite-scenario.csv', scenarioCsv(result), 'text/csv')}>Export CSV</button>
          <button disabled={!result} onClick={() => result && downloadSky(result)}>Export sky PNG</button>
          <button disabled={!result} onClick={() => window.print()}>Print / Save PDF</button>
          <button disabled={!result} onClick={() => setLink(result ? shareUrl(result) : '')}>Share scenario</button>
        </div></div>
      {link && <label>Shareable URL<input readOnly value={link} onFocus={event => event.target.select()} /></label>}
      <div className="planning-controls">
        <button disabled={!result || saved.length >= 4 || busy} onClick={() => { if (result) setSaved([...saved, { name, result }]) }}>Add current scenario</button>
        <label>Offset days<input aria-label="Duplicate offset days" type="number" min="-365" max="365" value={days} onChange={event => setDays(Number(event.target.value))} /></label>
        <button disabled={!result || saved.length >= 4 || busy || !Number.isInteger(days) || Math.abs(days) > 365} onClick={duplicate}>Duplicate and shift</button>
      </div>
      {active.length > 0 && <div className="table-scroll"><table>
        <thead><tr><th>Site · UTC landing</th><th>Sunlight</th><th>Direct to Earth</th><th>Golden Hours</th><th>Verdict</th><th>Visibility score / 100</th><th>Slip-proof</th></tr></thead>
        <tbody>{active.map((item, index) => {
          const values = (['sun', 'earth', 'golden'] as const).map(kind => metric(item, kind))
          const [sun, earth, golden] = values
          const score = sun != null && earth != null && golden != null ? (0.4 * sun + 0.4 * earth + 0.2 * golden) / 24 * 100 : null
          return <tr key={index}><th>{item.name}<small>{dateLabel(item.result.scenario.landing_utc)}</small></th>
            {(['sun', 'earth', 'golden'] as const).map((kind, column) => {
              const value = values[column]
              const best = active.length > 1 && value != null && value === Math.max(...active.flatMap(entry => metric(entry, kind) ?? []))
              return <td key={kind} className={best ? 'best' : ''}>{hours(value)}</td>
            })}
            <td className={statusClass(item.result.verdict.status)}>{item.result.verdict.status}</td><td>{score?.toFixed(1) ?? '—'}</td><td>{scoreLabel(robustness[robustnessKey(item)])}
              {saved.length > 0 && <button aria-label={'Remove scenario ' + (index + 1)} onClick={() => setSaved(saved.filter(entry => entry !== item))}>×</button>}</td></tr>
        })}</tbody>
      </table></div>}
      <p className="fine">First 24 h, complete terrain coverage required. Score weights sunlight 40%, direct to Earth 40%, Golden Hours 20%. Each duration is normalized by 24 h. Saved scenarios rank by the default ±30-day Slip-Proof Score.</p>
    </section>
    <section className="panel verdict">
      <div className="section-title"><div><h2>Launch-slip analysis</h2><p>Compare nearby sites and shifted landing dates using the current mission rules.</p></div></div>
      <div className="planning-controls">
        <label>Days either side<input type="number" min="1" max="21" value={range} onChange={event => setRange(Number(event.target.value))} /></label>
        <label>Nearby radius (km)<input type="number" min="1" max="500" value={distance} onChange={event => setDistance(Number(event.target.value))} /></label>
        <button disabled={busy || !Number.isInteger(range) || range < 1 || range > 21 || distance < 1 || distance > 500} onClick={calculate}>Calculate launch slip</button>
      </div>
      {busy && <p role="status">Calculating scenarios…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {slip && <>
        {demoRecommendation && <p className="fine">Demo search · Malapert Massif · 2028-08-05 UTC · ±3 days</p>}
        <p className="fine">P Pass · M Marginal · F Fail · ? Insufficient data. Select a cell for metrics.</p>
        <div className="table-scroll"><table className="heatmap">
          <thead><tr><th>Site / day shift</th>{slip.rows.filter(row => row.name === groups[0]).map(row => <th key={row.offset_days}>{row.offset_days > 0 ? '+' : ''}{row.offset_days}</th>)}</tr></thead>
          <tbody>{groups.map(group => <tr key={group}><th>{group}</th>{slip.rows.filter(row => row.name === group).map(row =>
            <td key={row.offset_days}><button className={statusClass(row.status)} onClick={() => setCell(row)}
              title={dateLabel(row.landing_utc) + ' UTC · ' + row.status}
              aria-label={`${row.name}, shift ${row.offset_days} days, ${row.status}`}>{statusText[row.status]}</button></td>)}</tr>)}</tbody>
        </table></div>
        {cell && <p className="detail">{cell.name} · {dateLabel(cell.landing_utc)} UTC · {cell.status} · Sun {hours(cell.hours.sun)} · Earth {hours(cell.hours.earth)} · Golden {hours(cell.hours.golden)}{cell.limiting_factor && ' · ' + cell.limiting_factor}</p>}
        {[['Alternative dates', slip.date_options], ['Nearby alternatives on the same landing date', slip.site_options]].map(([title, options]) =>
          <div className="alternatives" key={title as string}><h3>{title as string}</h3>{(options as Row[]).length ? <ul>{(options as Row[]).map(row =>
            <li key={row.name + row.landing_utc}><span>{row.name} · {dateLabel(row.landing_utc)} UTC · {row.distance_km.toFixed(1)} km</span><b>{row.status} · {row.slip_proof_percent == null ? row.score?.toFixed(1) : 'Slip-proof ' + scoreLabel(row.slip_proof_percent)}</b></li>)}</ul> : <p className="fine">No passing or marginal options with complete terrain coverage.</p>}</div>)}
      </>}
    </section>
  </div>
}
