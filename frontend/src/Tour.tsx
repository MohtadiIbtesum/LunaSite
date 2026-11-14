import { useEffect, useState } from 'react'

export interface TourStop { title: string; caption: string; seconds: number; target: string }
export const demoStops: TourStop[] = [
  { title: 'Where can we land?', caption: 'Start with a date. The regional map screens polar sites with the same Sun, Earth, and terrain calculations as the site planner.', seconds: 20, target: 'feasibility-title' },
  { title: 'Compare the terrain', caption: 'Compare de Gerlache Rim with Connecting Ridge. The pinned rows use the same July 21 landing time, so the local horizon drives the difference.', seconds: 25, target: 'site-detail' },
  { title: 'Stand on the Moon', caption: 'Look toward Earth from Connecting Ridge. The computed first day has sunlight, but local terrain obstructs Earth. Scrub the same clock across the sky and surface views.', seconds: 25, target: 'surface-viewport' },
  { title: 'How much delay can we absorb?', caption: 'Inspect the two pinned Slip-Proof Scores. Launch-slip analysis also checks alternate Malapert Massif dates around August 5 using the lander rules.', seconds: 25, target: 'resilience-title' },
  { title: 'Compare with a real mission', caption: 'Mission Replay overlays documented events and computed geometry. The Horizons badge opens the reproducible ephemeris checks.', seconds: 20, target: 'demo-replay' },
]

export function Tour({ stops, onStop, onClose, timed }: {
  stops: TourStop[]; onStop: (stop: number) => void; onClose: () => void; timed: boolean
}) {
  const [current, setCurrent] = useState(0)
  const [paused, setPaused] = useState(!timed)
  const [loop, setLoop] = useState(false)
  const stop = stops[current]

  useEffect(() => {
    onStop(current)
    const timer = window.setTimeout(() => {
      document.getElementById(stop.target)?.scrollIntoView({
        block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    }, 350)
    return () => window.clearTimeout(timer)
  }, [current, onStop, stop])

  useEffect(() => {
    if (paused || (current === stops.length - 1 && !loop)) return
    const timer = window.setTimeout(() => setCurrent(index => (index + 1) % stops.length), stop.seconds * 1000)
    return () => window.clearTimeout(timer)
  }, [current, loop, paused, stop.seconds, stops.length])

  return <aside className="panel tour-panel" aria-label={timed ? 'Demo walkthrough' : 'Explorer story'}>
    <div className="section-title"><div><span className="fine">{current + 1} / {stops.length}</span><h2>{stop.title}</h2></div><button onClick={onClose}>Close</button></div>
    <p aria-live="polite">{stop.caption}</p>
    <div className="tour-actions">
      <button onClick={() => setCurrent(current - 1)} disabled={current === 0}>Back</button>
      <button onClick={() => current + 1 < stops.length ? setCurrent(current + 1) : loop ? setCurrent(0) : onClose()}>{current + 1 < stops.length ? 'Skip to next' : loop ? 'Restart' : 'Finish'}</button>
      {timed && <><button onClick={() => setPaused(!paused)}>{paused ? 'Resume' : 'Pause'}</button>
        <label><input type="checkbox" checked={loop} onChange={event => setLoop(event.target.checked)} /> Kiosk loop</label></>}
    </div>
  </aside>
}
