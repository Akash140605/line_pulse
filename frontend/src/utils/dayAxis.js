/**
 * 31-12-2026: the days under a chart — one way for every chart. The dates are DD-MM-YYYY on every page since 31-12; under a month's chart
 * 28 full dates stood on top of each other and nobody could read one.
 *   up to 8 days          the full date
 *   more, of one month    the day alone: 1 2 3 … 31 (the page's period says the month; the tooltip keeps the full date)
 *   more months           DD-MM
 * Labels that do not fit are left out, never drawn over each other. Anything that is not a list of dates stays as it is.
 *   <XAxis dataKey="k" {...dayAxis(rows.map((r) => r.k))} />
 */
const FULL = /^(\d\d)-(\d\d)-(\d{4})$/, ISO = /^(\d{4})-(\d\d)-(\d\d)$/;
export function dayAxis(values, { full = 8 } = {}) {
  const v = (values || []).map((x) => String(x ?? ''));
  if (!v.length || !v.every((x) => FULL.test(x) || ISO.test(x))) return {};
  const part = (x) => { const s = String(x ?? ''); const a = FULL.exec(s); if (a) return [a[1], a[2], a[3]]; const b = ISO.exec(s); return b ? [b[3], b[2], b[1]] : null; };
  const fmt = (f) => (x) => { const p = part(x); return p ? f(p) : x; };
  if (v.length <= full) return { interval: 'preserveStartEnd', minTickGap: 4, tickFormatter: fmt((p) => p.join('-')) };
  const months = new Set(v.map((x) => part(x).slice(1).join('-')));
  return { interval: 'preserveStartEnd', minTickGap: months.size === 1 ? 3 : 10, tickFormatter: fmt(months.size === 1 ? (p) => String(Number(p[0])) : (p) => `${p[0]}-${p[1]}`) };
}
