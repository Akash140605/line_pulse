/**
 * 02-12-2026: two digits after the point (24 → "24.00"). 01-12-2026: a cycle time is always shown with digits after the point, wherever it appears
 * (24 → "24.0", 20.63 → "20.6"), so a whole second never reads "24s" beside "24.1s".
 * Rounds the way the pages did before (Math.round to tenths), so no shown value moves; only the ".0" is added.
 * Returns '—' when there is no figure. The caller adds its own unit ("s" or " s").
 */
export const ct1 = (v) => {
  if (v == null || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? (Math.round(n * 100) / 100).toFixed(2) : '—';   // 02-12-2026: two digits after the point (as asked)
};

/** a cycle time difference with its sign: +1.2 / −0.4 / 0.0 */
export const ct1Signed = (v) => {
  if (v == null || v === '') return '—';
  const n = Math.round(Number(v) * 100) / 100;
  if (!Number.isFinite(n)) return '—';
  return n > 0 ? `+${n.toFixed(2)}` : n < 0 ? `−${(-n).toFixed(2)}` : '0.00';
};
