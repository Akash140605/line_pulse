import React from 'react';

/**
 * 31-12-2026: the figures over the bars of a chart — one that would run into the figure before it is left out (hover shows every one).
 *   <LabelList dataKey="n" content={thinLabel({ size: fs(11), fmt: nf })} />     fill may be a function of the value (red below the benchmark)
 */
export function thinLabel({ fmt = (v) => v, size = 11, fill = '#334155', weight = 700, gap = 3, zero = false, dy = 5 } = {}) {
  let right = -Infinity;
  return function ThinLabel(p) {
    if (!p.index) right = -Infinity;
    if (p.value == null || (!zero && !Number(p.value))) return null;
    const t = String(fmt(p.value)), w = t.length * size * 0.68, x = Number(p.x) + Number(p.width || 0) / 2;
    if (!Number.isFinite(x) || x - w / 2 < right + gap) return null;
    right = x + w / 2;
    return <text x={x} y={Number(p.y) - dy} textAnchor="middle" fontSize={size} fontWeight={weight} fill={typeof fill === 'function' ? fill(p.value) : fill} stroke="#fff" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">{t}</text>;
  };
}
