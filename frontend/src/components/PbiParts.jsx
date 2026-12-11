import React from 'react';

/**
 * 30-11-2026: Power BI–style pieces for the dashboards — a sparkline for a KPI card and a data bar behind a table value.
 * Plain SVG / CSS (no chart library), so they cost nothing to draw and print as they look.
 */

/** values: numbers by day (null = no figure that day); target: dashed line; good: 'up' | 'down' (which way is better) */
const SPARK_OFF = true;
export function Sparkline({ values = [], target = null, good = 'up', color = '#2E75B6', label = 'Trend' }) {
  // 11-12-2026 (plant: "yeh graph hta do har page se"): no small trend graph in the KPI cards any more
  if (SPARK_OFF) return null;
  const pts = values.map((v, i) => [i, v]).filter(([, v]) => v != null && Number.isFinite(v));
  if (pts.length < 2) return null;
  const W = 120, H = 28, P = 2;
  const ys = pts.map(([, v]) => v).concat(target != null ? [target] : []);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const n = values.length - 1 || 1;
  const x = (i) => P + (i / n) * (W - 2 * P);
  const y = (v) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P);
  const line = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(pts[pts.length - 1][0]).toFixed(1)},${H} L${x(pts[0][0]).toFixed(1)},${H} Z`;
  const [li, lv] = pts[pts.length - 1];
  const first = pts[0][1];
  const better = good === 'down' ? lv <= first : lv >= first;
  const dot = better ? '#16A34A' : '#DC2626';
  return (
    <svg className="lp-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${label}: ${pts.length} days`}>
      <path d={area} fill={color} opacity="0.12" />
      {target != null && target >= lo && target <= hi && <line x1={P} x2={W - P} y1={y(target)} y2={y(target)} stroke="#64748B" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
      <path d={line} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(li)} cy={y(lv)} r="2.6" fill={dot} stroke="#fff" strokeWidth="1" />
    </svg>
  );
}

/**
 * A table cell value with a bar behind it (Power BI "data bars"). frac 0..1 of the column's largest value;
 * diverging: frac −1..1 drawn from the middle (red left = short, green right = excess).
 */
export function DataBar({ frac = 0, color = '#2E75B6', diverging = false, children }) {
  const f = Math.max(-1, Math.min(1, Number(frac) || 0));
  const style = diverging
    ? (f >= 0 ? { left: '50%', width: `${f * 50}%`, background: '#16A34A' } : { right: '50%', width: `${-f * 50}%`, background: '#DC2626' })
    : { left: 0, width: `${Math.max(0, f) * 100}%`, background: color };
  return (
    <span className={`lp-dbar ${diverging ? 'lp-dbar-div' : ''}`}>
      <span className="lp-dbar-fill" style={style} aria-hidden="true" />
      <span className="lp-dbar-val">{children}</span>
    </span>
  );
}
