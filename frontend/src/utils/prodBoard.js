/**
 * prodBoard.js (08-12-2026, plant: "production ke tab mein Target vs Actual, Hourly, Shift-wise, Model-wise, Line
 * efficiency, UPH, Schedule adherence proper dikhe") — the figures behind the Production KPI page, broken down by day,
 * line, hour, shift and model, from the same data as the KPI cards (oleRange R, the scans dhm, the Assembly plan).
 *
 * Target = the shift plan of the hours with a target (08–09 has none) · Actual = every piece, 08–09 too (plant 08-12-2026:
 * the 08–09 pieces count in Performance; free = how many of them).
 */
import { shiftTargetOf, inQtyOf } from './ole';
import { shiftOfHour } from './kpiCalc';
import { normModel } from './modelAlias';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pct = (a, b) => (b > 0 ? (a / b) * 100 : null);
const inRange = (d, s, e) => d >= s && d <= e;

export function prodBoard({ R = null, lines = [], plans = {}, ids = [], start, end, shifts = [] }) {
  const want = new Set(ids.map(String));
  const days = [], byLine = new Map(), byHour = new Map();
  for (const day of R?.days || []) {
    const d = { date: day.date, aplan: 0, free: 0, target: 0, qty: 0, inQty: 0, std: 0, plannedMin: 0, actualMin: 0, plan: 0 };
    let any = false;
    for (const [l, L] of Object.entries(day.byLine || {})) {
      if (!want.has(String(l)) || !L?.total) continue;
      const t = L.total;
      const tg = num(shiftTargetOf(t)), q = num(t.qty), iq = inQtyOf(t);
      if (!(q > 0) && !(tg > 0)) continue;
      any = true;
      d.target += tg; d.qty += q; d.inQty += iq; d.free += num(t.freeQty); d.std += num(t.stdSec); d.plannedMin += num(t.plannedMin); d.actualMin += num(t.actualMin);
      const o = byLine.get(String(l)) || { line: String(l), aplan: 0, free: 0, target: 0, qty: 0, inQty: 0, std: 0, plannedMin: 0, actualMin: 0, days: 0, hoursHit: 0, hoursN: 0 };
      o.target += tg; o.qty += q; o.inQty += iq; o.free += num(t.freeQty); o.std += num(t.stdSec); o.plannedMin += num(t.plannedMin); o.actualMin += num(t.actualMin); o.days += 1;
      byLine.set(String(l), o);
      for (const r of L.rows || []) {
        if (r.future || r.closed) continue;
        const h = Number(r.hour);
        const hp = r.extra ? 0 : num(r.shiftPlanQty) || num(r.planQty);
        const x = byHour.get(h) || { hour: h, target: 0, qty: 0, hit: 0, n: 0, actualMin: 0 };
        x.qty += num(r.qty); x.actualMin += num(r.actualMin);
        if (hp > 0 && !(num(r.freeQty) > 0)) {
          x.target += hp; x.n += 1; const ok = num(r.qty) >= hp; if (ok) x.hit += 1;
          o.hoursN += 1; if (ok) o.hoursHit += 1;
        }
        byHour.set(h, x);
      }
    }
    if (any) days.push(d);
  }
  // the Assembly plan model-wise · the scans model-wise
  const made = new Map(), madeDLM = new Map(), byShift = new Map(), shiftHours = new Map();
  for (const l of lines || []) {
    if (!want.has(String(l.line))) continue;
    const names = Object.fromEntries((l.models || []).map((m) => [m.mmId, m.model]));
    for (const [d, h, m, q] of l.dhm || []) {
      if (!inRange(d, start, end) || !(q > 0)) continue;
      const name = names[m] || String(m), k = normModel(name);
      const o = made.get(k) || { model: name, qty: 0, lines: new Set() }; o.qty += q; o.lines.add(String(l.line)); made.set(k, o);
      madeDLM.set(`${d}|${l.line}|${k}`, (madeDLM.get(`${d}|${l.line}|${k}`) || 0) + q);
      const sh = shifts.length ? shiftOfHour(h, shifts) || (h < 12 ? 'Before shift' : 'After shift') : 'Day';
      const s = byShift.get(sh) || { name: sh, qty: 0, byLine: {} }; s.qty += q; s.byLine[l.line] = (s.byLine[l.line] || 0) + q; byShift.set(sh, s);
      if (!shiftHours.has(sh)) shiftHours.set(sh, new Set()); shiftHours.get(sh).add(`${d}|${h}`);
    }
  }
  const planBy = new Map(), sched = [], schedLine = new Map();
  for (const [d, p] of Object.entries(plans || {})) {
    if (!inRange(d, start, end) || !p) continue;
    let pl = 0, met = 0; const short = [];
    const day = days.find((x) => x.date === d);
    for (const r of p.rows || []) {
      if (!want.has(String(r.line))) continue;
      const q = num(r.plan); if (!(q > 0)) continue;
      const k = normModel(r.model);
      const got = madeDLM.get(`${d}|${r.line}|${k}`) || 0;
      pl += q; met += Math.min(q, got);
      const sl = schedLine.get(String(r.line)) || { line: String(r.line), plan: 0, met: 0 }; sl.plan += q; sl.met += Math.min(q, got); schedLine.set(String(r.line), sl);
      byLine.get(String(r.line)) && (byLine.get(String(r.line)).aplan += q);
      if (got < q) short.push({ model: r.model, line: String(r.line), plan: q, made: got });
      const o = planBy.get(k) || { model: r.model, plan: 0 }; o.plan += q; planBy.set(k, o);
    }
    if (pl > 0) { sched.push({ date: d, plan: pl, met, pct: pct(met, pl), short: short.sort((a, b) => (b.plan - b.made) - (a.plan - a.made)) }); if (day) { day.plan = pl; day.aplan = pl; } }
  }
  sched.sort((a, b) => a.date.localeCompare(b.date));
  const keys = new Set([...made.keys(), ...planBy.keys()]);
  const totalMade = [...made.values()].reduce((a, m) => a + m.qty, 0);
  const models = [...keys].map((k) => {
    const m = made.get(k), p = planBy.get(k);
    const qty = m?.qty || 0, plan = p?.plan || 0;
    return { model: m?.model || p?.model || k, qty, plan, gap: plan > 0 ? qty - plan : null, pct: pct(qty, plan), share: totalMade > 0 ? qty / totalMade : 0, lines: m ? [...m.lines].sort() : [] };
  }).sort((a, b) => b.qty - a.qty || b.plan - a.plan);
  // 09-12-2026 (plant: the card said 70 % of the Assembly plan, the chart 102 % of the hour target): Target vs Actual is
  // worked out against the Assembly plan when there is one (as the KPI card), else the hour target; both are shown
  const fin = (o) => ({ ...o, basis: o.aplan > 0 ? o.aplan : o.target, pctPlan: pct(o.inQty, o.aplan), pct: pct(o.inQty, o.target), gap: o.target > 0 ? o.inQty - o.target : null, eff: pct(o.std / 60, o.plannedMin), uph: o.actualMin > 0 ? o.qty / (o.actualMin / 60) : null });
  const totShift = [...byShift.values()].reduce((a, s) => a + s.qty, 0);
  return {
    days: days.map(fin),
    lines: [...byLine.values()].sort((a, b) => Number(a.line) - Number(b.line)).map((o) => ({ ...fin(o), hourHit: pct(o.hoursHit, o.hoursN), hoursHit: o.hoursHit, hoursN: o.hoursN })),
    hours: [...byHour.values()].filter((h) => h.qty > 0 || h.target > 0).sort((a, b) => a.hour - b.hour).map((h) => ({ ...h, pct: pct(h.qty, h.target), hitRate: pct(h.hit, h.n), uph: h.actualMin > 0 ? h.qty / (h.actualMin / 60) : null })),
    shifts: [...byShift.values()].sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ ...s, share: totShift > 0 ? s.qty / totShift : 0, hours: shiftHours.get(s.name)?.size || 0, perHour: shiftHours.get(s.name)?.size ? s.qty / shiftHours.get(s.name).size : null })),
    models, schedule: sched,
    // 09-12-2026: adherence line by line over the period (one day: the chart shows the lines)
    scheduleLines: [...schedLine.values()].sort((a, b) => Number(a.line) - Number(b.line)).map((x) => ({ ...x, pct: pct(x.met, x.plan) })),
    total: fin(days.reduce((a, d) => ({ aplan: a.aplan + (d.aplan || 0), free: a.free + d.free, target: a.target + d.target, qty: a.qty + d.qty, inQty: a.inQty + d.inQty, std: a.std + d.std, plannedMin: a.plannedMin + d.plannedMin, actualMin: a.actualMin + d.actualMin }), { aplan: 0, free: 0, target: 0, qty: 0, inQty: 0, std: 0, plannedMin: 0, actualMin: 0 })),
  };
}

/**
 * 09-12-2026 (plant: "schedule adherence do tarah se"): the Assembly plan against the scans, line by line and day by day.
 *   Quantity adherence = pieces made ÷ pieces planned (every model together; can go above 100 %)
 *   Model-mix adherence = Σ min(made, plan) of each planned model ÷ pieces planned (a model made more does not cover
 *                         a model made less; never above 100 %)
 * → { lines: [{ line, plan, made, met, qtyPct, mixPct, days }], days: [{ date, line, plan, made, met, qtyPct, mixPct, short }],
 *     total: { plan, made, met, qtyPct, mixPct }, noPlanDays: [{ date, line, made }] }
 */
export function scheduleTwoWays({ plans = {}, lines = [], ids = [], start, end }) {
  const want = new Set(ids.map(String));
  const madeDLM = new Map(), madeDL = new Map(), namesDL = new Map();
  for (const l of lines || []) {
    if (!want.has(String(l.line))) continue;
    const names = Object.fromEntries((l.models || []).map((m) => [m.mmId, m.model]));
    for (const [d, , m, q] of l.dhm || []) {
      if (!inRange(d, start, end) || !(q > 0)) continue;
      const raw = names[m] || String(m), k = normModel(raw);
      madeDLM.set(`${d}|${l.line}|${k}`, (madeDLM.get(`${d}|${l.line}|${k}`) || 0) + q);
      madeDL.set(`${d}|${l.line}`, (madeDL.get(`${d}|${l.line}`) || 0) + q);
      const dl = `${d}|${l.line}`; if (!namesDL.has(dl)) namesDL.set(dl, new Map()); namesDL.get(dl).set(k, raw);
    }
  }
  // 09-12-2026 (plant: line 2 showed 0 of 400 for WTT90UDX/BKGR4KGTD while the line made WTT90UDXG/BKGR4KGTD): a plan
  // model written a little differently from the line's own name still finds its pieces — same part before "/" (with or
  // without one extra letter), or one name starting with the other; each line model counts for one plan row only
  const baseOf = (x) => normModel(String(x || '').split(/[/\\(]/)[0]);
  const used = new Set();
  const gotOf = (d, l, model, fuzzy) => {
    const dl = `${d}|${l}`, k = normModel(model);
    if (!fuzzy) { if (madeDLM.has(`${dl}|${k}`) && !used.has(`${dl}|${k}`)) { used.add(`${dl}|${k}`); return { qty: madeDLM.get(`${dl}|${k}`), as: null }; } return null; }
    const b = baseOf(model);
    for (const [mk, raw] of namesDL.get(dl) || []) {
      if (used.has(`${dl}|${mk}`)) continue;
      const mb = baseOf(raw);
      const near = (b.length >= 5 && mb.length >= 5 && (mb === b || (mb.startsWith(b) && mb.length - b.length <= 2) || (b.startsWith(mb) && b.length - mb.length <= 2))) || (k.length >= 6 && mk.length >= 6 && (mk.startsWith(k) || k.startsWith(mk)));
      if (near) { used.add(`${dl}|${mk}`); return { qty: madeDLM.get(`${dl}|${mk}`), as: raw }; }
    }
    return { qty: 0, as: null };
  };
  const days = [], byLine = new Map(), planned = new Set();
  for (const [d, p] of Object.entries(plans || {})) {
    if (!inRange(d, start, end) || !p) continue;
    const per = new Map();
    const rowsP = (p.rows || []).filter((r) => want.has(String(r.line)) && num(r.plan) > 0);
    const exact = rowsP.map((r) => gotOf(d, String(r.line), r.model, false));   // same names first, then the near ones
    rowsP.forEach((r, i) => { if (!exact[i]) exact[i] = gotOf(d, String(r.line), r.model, true); });
    for (const [i, r] of rowsP.entries()) {
      const l = String(r.line), q = num(r.plan);
      const g = exact[i], got = g.qty || 0;
      const o = per.get(l) || { date: d, line: l, plan: 0, met: 0, short: [], alias: [] };
      o.plan += q; o.met += Math.min(q, got);
      if (g.as) o.alias.push({ plan: r.model, line: g.as });
      if (got < q) o.short.push({ model: r.model, plan: q, made: got });
      per.set(l, o);
    }
    for (const o of per.values()) {
      planned.add(`${d}|${o.line}`);
      o.made = madeDL.get(`${d}|${o.line}`) || 0;
      o.qtyPct = pct(o.made, o.plan); o.mixPct = pct(o.met, o.plan);
      o.short.sort((a, b) => (b.plan - b.made) - (a.plan - a.made));
      days.push(o);
      const x = byLine.get(o.line) || { line: o.line, plan: 0, made: 0, met: 0, days: 0 };
      x.plan += o.plan; x.made += o.made; x.met += o.met; x.days += 1; byLine.set(o.line, x);
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date) || Number(a.line) - Number(b.line));
  const ln = [...byLine.values()].sort((a, b) => Number(a.line) - Number(b.line)).map((x) => ({ ...x, qtyPct: pct(x.made, x.plan), mixPct: pct(x.met, x.plan) }));
  const t = ln.reduce((a, x) => ({ plan: a.plan + x.plan, made: a.made + x.made, met: a.met + x.met }), { plan: 0, made: 0, met: 0 });
  const noPlanDays = [...madeDL.entries()].filter(([k]) => !planned.has(k)).map(([k, made]) => { const [date, line] = k.split('|'); return { date, line, made }; })
    .sort((a, b) => a.date.localeCompare(b.date) || Number(a.line) - Number(b.line));
  return { lines: ln, days, total: { ...t, qtyPct: pct(t.made, t.plan), mixPct: pct(t.met, t.plan) }, noPlanDays };
}
