import { useEffect, useState } from 'react'
import { request } from './api'
import { dateLabel, hours } from './planner'
import type { Scenario, Status } from './types'

interface Trial {
  utc: string
  offset_hours: number
  status: Status
  reason: string | null
  sun_h: number | null
  earth_h: number | null
}
export interface ResilienceResult {
  score: number | null
  passes: number
  marginal: number
  unknown: number
  total: number
  consecutive_pass_hours: number | null
  first_failure: Trial | null
  worst_sun_h: number | null
  worst_earth_h: number | null
  days: number
  step_hours: number
  rows: Trial[]
  survival_curve: { offset_hours: number; percent: number | null }[]
}
const palette: Record<Status, string> = {
  PASS: '#46d7ba', MARGINAL: '#f1c45b', FAIL: '#9874bc', 'INSUFFICIENT DATA': '#566374',
}

export function getResilience(scenario: Scenario, days = 30, step_hours = 24, marginal_credit = 0.5, signal?: AbortSignal) {
  return request<ResilienceResult>('/slip-resilience', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ scenario, days, step_hours, marginal_credit }),
  })
}

export function scoreLabel(value: number | null | undefined) {
  return value == null ? '—' : value.toFixed(1) + '%'
}

export function Resilience({ scenario, onReport }: { scenario: Scenario; onReport: (report: ResilienceResult) => void }) {
  const [days, setDays] = useState(30)
  const [step, setStep] = useState(24)
  const [credit, setCredit] = useState(0.5)
  const [report, setReport] = useState<ResilienceResult>()
  const [failure, setFailure] = useState('')
  const [cursor, setCursor] = useState<number>()
  useEffect(() => {
    const controller = new AbortController()
    setReport(undefined)
    setFailure('')
    setCursor(undefined)
    const timer = window.setTimeout(() => {
      getResilience(scenario, days, step, credit, controller.signal)
        .then(data => { if (!controller.signal.aborted) { setReport(data); onReport(data) } })
        .catch(error => { if (!controller.signal.aborted) setFailure(error.message) })
    }, 220)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [scenario, days, step, credit, onReport])

  const radius = days * 24
  const x = (offset: number) => 36 + 620 * (offset + radius) / (2 * radius)
  const y = (value: number, scale: number) => 154 - 115 * value / scale
  const active = report?.rows[cursor ?? Math.floor(report.rows.length / 2)]
  const first = report?.first_failure

  return <section className="panel verdict resilience-panel">
    <div className="section-title"><div><h2 id="resilience-title">Slip Resilience</h2><p>How often the same site satisfies these mission rules after a schedule change.</p></div>
      <span className="tag">Slip-proof: {scoreLabel(report?.score)}</span></div>
    <div className="planning-controls">
      <label>Window either side<select value={days} onChange={event => setDays(Number(event.target.value))}>{[7, 14, 21, 30].map(value => <option key={value} value={value}>{value} days</option>)}</select></label>
      <label>Sample step<select value={step} onChange={event => setStep(Number(event.target.value))}><option value={24}>1 day</option><option value={6}>6 hours</option></select></label>
      <label>Marginal credit<select value={credit} onChange={event => setCredit(Number(event.target.value))}><option value={0}>0%</option><option value={0.5}>50%</option><option value={1}>100%</option></select></label>
    </div>
    {!report && (failure ? <p className="error" role="alert">{failure}</p> : <p role="status">Evaluating landing times…</p>)}
    {report && <>
      <svg viewBox="0 0 690 206" role="img" aria-label="Slip chart showing verdict band, first-day sunlight and Earth visibility, and cumulative weighted pass rate">
        {[0, 6, 12, 18, 24].map(value => <g key={value}>
          <line x1="36" x2="656" y1={y(value, 24)} y2={y(value, 24)} stroke="#46546a" />
          <text x="31" y={y(value, 24) + 3} textAnchor="end">{value}h</text>
        </g>)}
        {report.rows.map(row => <rect key={row.utc} x={x(row.offset_hours) - 620 / (report.total - 1) / 2}
          y={162} height={13} width={620 / (report.total - 1)} fill={palette[row.status]} />)}
        {(['sun_h', 'earth_h'] as const).map((key, i) => <polyline key={key} fill="none" stroke={i === 0 ? 'var(--sun)' : 'var(--earth)'}
          strokeWidth="2" points={report.rows.flatMap(row => row[key] == null ? [] : [x(row.offset_hours) + ',' + y(row[key], 24)]).join(' ')} />)}
        <polyline fill="none" stroke="var(--golden)" strokeDasharray="5 3" strokeWidth="2" points={report.survival_curve.flatMap(row =>
          row.percent == null ? [] : [x(row.offset_hours) + ',' + y(row.percent, 100)]).join(' ')} />
        {active && <line x1={x(active.offset_hours)} x2={x(active.offset_hours)} y1="30" y2="177" stroke="#e8f0f4" />}
        {[-days, 0, days].map(day => <text key={day} x={x(day * 24)} y="194" textAnchor="middle">{day > 0 ? '+' : ''}{day}d</text>)}
        <text x="657" y="27" textAnchor="end">100%</text>
      </svg>
      <div className="map-legend"><span className="sun">Sunlight (h)</span><span className="earth">Earth visibility (h)</span><span className="golden">Cumulative weighted pass rate (%)</span>
        {Object.entries(palette).map(([label, color]) => <span key={label}><i style={{ background: color }} />{label}</span>)}</div>
      <label>Inspect landing time<input type="range" min={0} max={report.total - 1} value={cursor ?? Math.floor(report.total / 2)} onChange={event => setCursor(Number(event.target.value))} /></label>
      {active && <p>{dateLabel(active.utc)} UTC · {active.status} · Sun {hours(active.sun_h)} · Earth {hours(active.earth_h)}{active.reason && ' · ' + active.reason}</p>}
      <p>{report.score == null ? `${report.unknown} of ${report.total} dates lack complete terrain data.` :
        `${report.passes} of ${report.total} landing times pass outright and ${report.marginal} are marginal. The worst first day has ${hours(report.worst_sun_h)} of sunlight and ${hours(report.worst_earth_h)} of Earth visibility across the window.`}</p>
      <p>{report.consecutive_pass_hours === null ? 'There is no consecutive strict-pass interval starting on the nominal date.' :
        `Landing times pass continuously in the samples from nominal through +${report.consecutive_pass_hours / 24} days.`}
        {first && ` The first sampled failure on or after nominal is at +${first.offset_hours / 24} days (${first.reason ?? 'mission rules'}).`}</p>
    </>}
  </section>
}
