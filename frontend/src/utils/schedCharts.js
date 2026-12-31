/**
 * Schedule adherence — the numbers of its graphs (15-12-2026, plant: "proper analysis ke liye graphs bhi do"), from the
 * result of scheduleTwoWays (utils/prodBoard): day by day (one line or all), line by line, model status per line, and the
 * models furthest short of their plan.
 */
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
export const STATUS_KEYS = ['Met', 'Over', 'Short', 'Not made', 'Not in plan'];

export function schedChartData(S, line = 'all') {
  if (!S) return null;
  const want = (l) => line === 'all' || String(l) === String(line);
  const dm = new Map();
  for (const d of S.days || []) {
    if (!want(d.line)) continue;
    const x = dm.get(d.date) || { date: d.date, plan: 0, made: 0, met: 0, ct: 0, ctMade: 0 };
    x.plan += d.plan; x.made += d.made; x.met += d.met;
    if (d.ct > 0) { x.ct += d.ct; x.ctMade += d.made; }
    dm.set(d.date, x);
  }
  const days = [...dm.values()].sort((a, b) => a.date.localeCompare(b.date))
    .map((x) => ({ ...x, label: `${x.date.slice(8, 10)}-${x.date.slice(5, 7)}-${x.date.slice(0, 4)}`, qtyPct: pct(x.made, x.plan), mixPct: pct(x.met, x.plan), ctPct: pct(x.ctMade, x.ct), short: Math.max(0, x.plan - x.met) }));
  const lines = (S.lines || []).map((x) => ({ line: x.line, label: `Line ${x.line}`, qtyPct: x.qtyPct != null ? Math.round(x.qtyPct * 10) / 10 : null, mixPct: x.mixPct != null ? Math.round(x.mixPct * 10) / 10 : null, ctPct: x.ctPct != null ? Math.round(x.ctPct * 10) / 10 : null, plan: x.plan, made: x.made }));
  const st = new Map();
  const bump = (l, k) => { const x = st.get(l) || { line: l, label: `Line ${l}`, ...Object.fromEntries(STATUS_KEYS.map((s) => [s, 0])) }; x[k] += 1; st.set(l, x); };
  for (const m of S.models || []) bump(m.line, m.status);
  for (const e of S.extra || []) bump(e.line, 'Not in plan');
  const status = [...st.values()].sort((a, b) => Number(a.line) - Number(b.line));
  const sm = new Map();
  for (const m of S.models || []) {
    if (!want(m.line)) continue;
    const k = m.model || m.code; const x = sm.get(k) || { model: k, plan: 0, actual: 0 };
    x.plan += m.plan; x.actual += m.actual; sm.set(k, x);
  }
  const topShort = [...sm.values()].map((x) => ({ ...x, gap: x.plan - x.actual })).filter((x) => x.gap > 0).sort((a, b) => b.gap - a.gap).slice(0, 10);
  return { days, lines, status, topShort, hasCt: !!S.hasCt };
}
