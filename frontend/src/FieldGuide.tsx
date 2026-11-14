export function FieldGuide() {
  return <details className="panel guide">
    <summary>How LunaSite models visibility</summary>
    <div className="guide-grid">
      <section><h3>Look above the horizon</h3><p>The Sun can appear low over the lunar south pole. Ridges may block it even when it is above the reference horizon. The terrain silhouette shows the highest obstruction in each direction.</p></section>
      <section><h3>Watch Earth move</h3><p>From a fixed lunar site, Earth shifts position as the Moon's orbit and orientation change. This apparent motion is called libration. Near the poles, it can carry Earth above or below a ridge.</p></section>
      <section><h3>Read Golden Hours</h3><p>Golden Hours count time when part of the solar disk clears the horizon and Earth's center has a clear line of sight. A link budget and an energy budget are separate mission inputs.</p></section>
      <section><h3>Try a date slip</h3><p>Start at Malapert Massif. Duplicate the scenario by 14 days and compare the first 24 hours. Select a heatmap cell to see its computed visibility and limiting mission rule.</p></section>
    </div>
    <details><summary>Technical notes</summary><p>LunaSite computes apparent topocentric vectors from DE440 with lunar orientation, converged reception light time and stellar aberration. LOLA elevations are sampled at 1° azimuth intervals over 100 km. Interpolated event times depend on the selected time cadence.</p></details>
  </details>
}
