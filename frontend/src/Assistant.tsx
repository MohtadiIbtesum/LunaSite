import { useEffect, useState } from 'react'
import { request } from './api'
import { dateLabel, hours } from './planner'
import type { Scenario } from './types'

interface Match {
  site: string; landing_utc: string; distance_km: number; duration_h: number
  sunlight_h: number; earth_h: number; basis: string; verdict: string
  reason: string | null; slip_proof_percent?: number | null
}
interface Answer {
  result: { kind: 'slip' | 'search'; rows: Match[]; match_count?: number }
  explanation: { mode: 'deterministic' | 'anthropic'; text: string; fields: string[] }
}
const examples = [
  'Our launch slipped 10 days. What are our options?',
  'Find a site near Shackleton with at least 100 h of sunlight and 6 h of Earth contact.',
]

export function Assistant({ scenario }: { scenario: Scenario }) {
  const [question, setQuestion] = useState('')
  const [anthropic, setAnthropic] = useState(false)
  const [allowAI, setAllowAI] = useState(false)
  const [working, setWorking] = useState(false)
  const [answer, setAnswer] = useState<Answer>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    request<{ anthropic_available: boolean }>('/planning-assistant', { signal: controller.signal })
      .then(data => setAnthropic(data.anthropic_available)).catch(() => {})
    return () => controller.abort()
  }, [])
  async function ask() {
    setWorking(true); setAnswer(undefined); setError('')
    try {
      setAnswer(await request<Answer>('/planning-assistant', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, scenario, allow_ai: allowAI }),
      }))
    } catch (failure) { setError((failure as Error).message) }
    finally { setWorking(false) }
  }
  return <section className="panel verdict assistant-panel">
    <div className="section-title"><div><h2>Planning assistant</h2><p>Ask about a delay or search nearby sites by sunlight and Earth visibility.</p></div>
      <span className="tag">{answer?.explanation.mode === 'anthropic' ? 'Anthropic explanation' : 'Deterministic calculations'}</span></div>
    <div className="planning-controls">{examples.map((example, index) =>
      <button key={example} disabled={working} onClick={() => setQuestion(example)}>{index === 0 ? 'Try a launch delay' : 'Try a site search'}</button>)}</div>
    <form onSubmit={event => { event.preventDefault(); if (question.trim().length >= 3 && !working) void ask() }}>
      <label>Planning question<textarea maxLength={600} rows={3} value={question} onChange={event => setQuestion(event.target.value)} /></label>
      {anthropic && <label className="ai-opt-in"><input type="checkbox" checked={allowAI} onChange={event => setAllowAI(event.target.checked)} /> Use Anthropic to interpret and explain this query</label>}
      <button disabled={working || question.trim().length < 3}>{working ? 'Calculating options…' : 'Ask planner'}</button>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
    {answer && <div aria-live="polite">
      <p>{answer.explanation.text}</p>
      <p className="fine">Explanation fields · {answer.explanation.fields.join(', ')}</p>
      {answer.result.kind === 'search' && <p>Matching catalog locations: {answer.result.match_count}</p>}
      <div className="assistant-results">{answer.result.rows.map((row, index) =>
        <article key={row.site + row.landing_utc + index}>
          <strong>{answer.result.kind === 'slip' && index < 2 ? (index ? 'Shifted · ' : 'Nominal · ') : ''}{row.site}</strong>
          <p>{dateLabel(row.landing_utc)} UTC · {row.distance_km} km from search center</p>
          <p>Sun {hours(row.sunlight_h)} · Earth {hours(row.earth_h)} · first {row.duration_h} h</p>
          <p>{row.basis} · {row.verdict}{row.reason && ' · ' + row.reason}</p>
          {row.slip_proof_percent != null && <p>Slip-proof: {row.slip_proof_percent}%</p>}
        </article>)}</div>
    </div>}
    <details><summary>About the model and AI use</summary><p>The offline parser handles common delay and site-search requests. The local science engine calculates every numeric result using JPL DE440 SPICE kernels and the 80 m LOLA elevation model. The optional Anthropic mode sends the question for interpretation and computed results for wording. Numbers are rendered directly from the result cards. Visibility uses an airless horizon and a geometric Earth-center link. Panel orientation supplies a relative incidence estimate.</p></details>
  </section>
}
