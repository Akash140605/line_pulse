/**
 * prodBoard.js (08-12-2026, plant: "production ke tab mein Target vs Actual, Hourly, Shift-wise, Model-wise, Line
 * efficiency, UPH, Schedule adherence proper dikhe") — the figures behind the Production KPI page, broken down by day,
 * line, hour, shift and model, from the same data as the KPI cards (oleRange R, the scans dhm, the Assembly plan).
 *
 * Target = the shift plan of the hours with a target (08–09 has none) · Actual = every piece, 08–09 too (plant 08-12-2026:
 * the 08–09 pieces count in Performance; free = how many of them).
 */
import { shiftTargetOf, inQtyOf, modelPerf } from './ole';
import { shiftOfHour } from './kpiCalc';
import { uphDay } from './lossCost';   // 26-12-2026: UPH as the UPH page (one rule)
import { normModel } from './modelAlias';
import { masterAnyFor } from './targetMethods';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pct = (a, b) => (b > 0 ? (a / b) * 100 : null);
const inRange = (d, s, e) => d >= s && d <= e;

export function prodBoard({ R = null, lines = [], plans = {}, ids = [], start, end, shifts = [] }) {
  const want = new Set(ids.map(String));
  const days = [], byLine = new Map(), byHour = new Map();
  // 31-12-2026: the plan of a line-day = its Assembly plan, else the hour target (as KPI 1, utils/kpiCalc) — a day without an uploaded plan had
  // its pieces against no plan at all
  const asm = new Map(), ran = new Set(), noPlan = new Set();
  for (const [d, p] of Object.entries(plans || {})) if (inRange(d, start, end)) for (const r of p?.rows || []) if (want.has(String(r.line)) && num(r.plan) > 0) { const k = `${d}|${r.line}`; asm.set(k, (asm.get(k) || 0) + num(r.plan)); }
  for (const day of R?.days || []) {
    const d = { date: day.date, aplan: 0, basis: 0, free: 0, target: 0, qty: 0, inQty: 0, std: 0, plannedMin: 0, actualMin: 0, plan: 0, uphH: 0, uphT: 0, uphQ: 0 };
    let any = false;
    for (const [l, L] of Object.entries(day.byLine || {})) {
      if (!want.has(String(l)) || !L?.total) continue;
      const t = L.total;
      const tg = num(shiftTargetOf(t)), q = num(t.qty), iq = inQtyOf(t);
      if (!(q > 0) && !(tg > 0)) continue;
      any = true;
      d.target += tg; d.qty += q; d.inQty += iq; d.free += num(t.freeQty); d.std += num(t.stdSec); d.plannedMin += num(t.plannedMin); d.actualMin += num(t.actualMin);
      const o = byLine.get(String(l)) || { line: String(l), aplan: 0, basis: 0, free: 0, target: 0, qty: 0, inQty: 0, std: 0, plannedMin: 0, actualMin: 0, days: 0, hoursHit: 0, hoursN: 0, uphH: 0, uphT: 0, uphQ: 0 };
      const ap = asm.get(`${day.date}|${l}`) || 0; ran.add(`${day.date}|${l}`); d.basis += ap || tg; o.basis += ap || tg; if (!ap && asm.size) noPlan.add(day.date);
      // 26-12-2026 (plant, 15-12: "UPH me jo UPH wala page hai woh dikha do"): the line-day's UPH figures as the UPH page —
      // planned hours, the day's target over them, every piece; a line-day without hours or a target is not counted
      const U = uphDay(L);
      if (U.ok) { d.uphH += U.hours; d.uphT += U.target; d.uphQ += U.qty; o.uphH += U.hours; o.uphT += U.target; o.uphQ += U.qty; }
      o.target += tg; o.qty += q; o.inQty += iq; o.free += num(t.freeQty); o.std += num(t.stdSec); o.plannedMin += num(t.plannedMin); o.actualMin += num(t.actualMin); o.days += 1;
      byLine.set(String(l), o);
      for (const r of L.rows || []) {
        if (r.future || r.closed) continue;
        const h = Number(r.hour);
        const hp = r.extra ? 0 : num(r.planQty);   // 16-12-2026: run-time target
        const x = byHour.get(h) || { hour: h, target: 0, qty: 0, hit: 0, n: 0, actualMin: 0, plannedMin: 0 };
        x.qty += num(r.qty); x.actualMin += num(r.actualMin); x.plannedMin += num(r.plannedMin);
        if (hp > 0 && !(num(r.freeQty) > 0)) {
          x.target += hp; x.n += 1; const ok = num(r.qty) >= hp; if (ok) x.hit += 1;
          o.hoursN += 1; if (ok) o.hoursHit += 1;
        }
        byHour.set(h, x);
      }
    }
    if (any) days.push(d);
  }
  for (const [k, q] of asm) {   // planned, and the line did not run: the plan counts, nothing was made
    if (ran.has(k)) continue;
    const [d0, l0] = k.split('|'), o = byLine.get(l0), dd = days.find((x) => x.date === d0);
    if (o) o.basis += q; if (dd) dd.basis += q;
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
  // 26-12-2026: a plan row finds the line's model as on the Schedule adherence page (SAP code, similar name), not by the equal name only
  const two = scheduleTwoWays({ plans, lines, ids, start, end, masterOf: masterAnyFor });
  const twoOf = new Map(two.models.map((m) => [`${m.date}|${m.line}|${normModel(m.code) || normModel(m.model)}`, m]));
  for (const [d, p] of Object.entries(plans || {})) {
    if (!inRange(d, start, end) || !p) continue;
    let pl = 0, met = 0; const short = []; const seen = new Set();
    const day = days.find((x) => x.date === d);
    for (const r of p.rows || []) {
      if (!want.has(String(r.line))) continue;
      const q0 = num(r.plan); if (!(q0 > 0)) continue;
      byLine.get(String(r.line)) && (byLine.get(String(r.line)).aplan += q0);
      const key = `${d}|${r.line}|${normModel(r.code) || normModel(r.model)}`; if (seen.has(key)) continue; seen.add(key);   // the same model on two rows: once, with both quantities
      const t = twoOf.get(key); const q = t?.plan ?? q0, got = t?.actual || 0;
      pl += q; met += Math.min(q, got);
      const sl = schedLine.get(String(r.line)) || { line: String(r.line), plan: 0, met: 0 }; sl.plan += q; sl.met += Math.min(q, got); schedLine.set(String(r.line), sl);
      if (got < q) short.push({ model: r.model, line: String(r.line), plan: q, made: got });
      const k = normModel(t?.lineModel || r.model); const o = planBy.get(k) || { model: r.model, plan: 0 }; o.plan += q; planBy.set(k, o);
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
  const fin = (o) => ({ ...o, basis: o.basis > 0 ? o.basis : o.aplan > 0 ? o.aplan : o.target, pctPlan: o.aplan > 0 || asm.size ? pct(o.inQty, o.basis > 0 ? o.basis : o.aplan) : null, pct: pct(o.inQty, o.target), gap: o.target > 0 ? o.inQty - o.target : null, eff: pct(o.std / 60, o.plannedMin),
    uph: o.uphH > 0 ? o.uphQ / o.uphH : null, uphTgt: o.uphH > 0 && o.uphT > 0 ? o.uphT / o.uphH : null });   // 26-12-2026: qty ÷ planned hours (was ÷ running hours — another number than the UPH page)
  const totShift = [...byShift.values()].reduce((a, s) => a + s.qty, 0);
  return {
    days: days.map(fin),
    lines: [...byLine.values()].sort((a, b) => Number(a.line) - Number(b.line)).map((o) => ({ ...fin(o), hourHit: pct(o.hoursHit, o.hoursN), hoursHit: o.hoursHit, hoursN: o.hoursN })),
    hours: [...byHour.values()].filter((h) => h.qty > 0 || h.target > 0).sort((a, b) => a.hour - b.hour).map((h) => ({ ...h, pct: pct(h.qty, h.target), hitRate: pct(h.hit, h.n), uph: h.plannedMin > 0 ? h.qty / (h.plannedMin / 60) : null })),
    shifts: [...byShift.values()].sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ ...s, share: totShift > 0 ? s.qty / totShift : 0, hours: shiftHours.get(s.name)?.size || 0, perHour: shiftHours.get(s.name)?.size ? s.qty / shiftHours.get(s.name).size : null })),
    models, schedule: sched,
    // 09-12-2026: adherence line by line over the period (one day: the chart shows the lines)
    scheduleLines: [...schedLine.values()].sort((a, b) => Number(a.line) - Number(b.line)).map((x) => ({ ...x, pct: pct(x.met, x.plan) })),
    noPlanDays: [...noPlan].sort(),
    total: fin(days.reduce((a, d) => ({ aplan: a.aplan + (d.aplan || 0), basis: a.basis + (d.basis || 0), free: a.free + d.free, target: a.target + d.target, qty: a.qty + d.qty, inQty: a.inQty + d.inQty, std: a.std + d.std, plannedMin: a.plannedMin + d.plannedMin, actualMin: a.actualMin + d.actualMin, uphH: a.uphH + d.uphH, uphT: a.uphT + d.uphT, uphQ: a.uphQ + d.uphQ }), { aplan: 0, basis: 0, free: 0, target: 0, qty: 0, inQty: 0, std: 0, plannedMin: 0, actualMin: 0, uphH: 0, uphT: 0, uphQ: 0 })),
  };
}

/**
 * 09-12-2026 (plant: "schedule adherence do tarah se"): the Assembly plan against the scans, line by line and day by day.
 *   Quantity adherence = actual ÷ plan (every model together; can go above 100 %)
 *   Model-mix adherence = Σ min(actual, plan) of each planned model ÷ plan (a model made more does not cover a model made
 *                         less; never above 100 %)
 * A plan row finds the line's model (09-12-2026, plant: "SAP code / model code se verify karo"):
 *   1 the same name · 2 the same Model master row — the plan's SAP code (material code) and the line's model name both lead
 *   to it (masterOf) · 3 a name written a little differently (same part before "/", one or two letters more, or one name
 *   starting with the other). Each line model counts for one plan row only.
 * → { lines, days, total, noPlanDays, models: [{ date, line, code, model, lineModel, how, plan, actual, met, gap, status }],
 *     extra: [{ date, line, model, actual }] (actual of models not in the plan) }
 */
// CRLW012SMF = CRLW12SMF: a 0 in front of a number is not part of the model
const noZero = (k) => String(k || '').replace(/(^|[A-Z])0+(?=\d)/g, '$1');
// the letters a name starts with (its brand); a name that starts with a number has none
const brandOf = (k) => (String(k || '').match(/^[A-Z]+/) || [''])[0];
const sameBrand = (a, b) => { const x = brandOf(a), y = brandOf(b); return !x || !y || x.startsWith(y) || y.startsWith(x); };
// the colour/trim part after the base name: after "/" or "(", or what a long name has after the other's base
const partsOf = (raw) => { const t = String(raw || '').split(/[/\\(]/); return { base: normModel(t[0]), tail: normModel(t.slice(1).join('')) }; };
function clash(a, b) {
  const A = partsOf(a), B = partsOf(b);
  const tailOf = (X, Y) => X.tail || (Y.base && X.base.endsWith(Y.base) ? '' : (X.base.startsWith(Y.base) && Y.base.length >= 5 && X.base.length - Y.base.length >= 4 ? X.base.slice(Y.base.length) : ''));
  const ta = tailOf(A, B), tb = tailOf(B, A);
  return !!(ta && tb && ta !== tb);
}
function lcs(a, b) {
  if (!a || !b) return 0;
  let prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = [0];
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return prev[b.length];
}
/**
 * 10-12-2026 (plant: "cycle time ke respect wala target bhi show kra do"): each model's cycle-time target of a day —
 * its run time ÷ its cycle time, as the Performance card's Plan Target Qty (modelPerf, one day at a time).
 * → { of(date, line, model) → target | null, line(date, line) → Σ of the line's model targets }
 */
export function ctTargetIndex(R, ids = []) {
  const m = new Map(), t = new Map();
  for (const day of R?.days || []) {
    let rows = [];
    try { rows = modelPerf({ ...R, days: [day] }, ids.map(String)); } catch { rows = []; }
    for (const x of rows) {
      if (!(x.target > 0)) continue;
      const k = `${day.date}|${x.line}|${normModel(x.model)}`;
      m.set(k, (m.get(k) || 0) + x.target);
      t.set(`${day.date}|${x.line}`, (t.get(`${day.date}|${x.line}`) || 0) + x.target);
    }
  }
  return { of: (d, l, model) => m.get(`${d}|${l}|${normModel(model)}`) ?? null, line: (d, l) => t.get(`${d}|${l}`) ?? null };
}

export function scheduleTwoWays({ plans = {}, lines = [], ids = [], start, end, masterOf = null, ct = null }) {
  const ctOf = (d, l, model) => { try { return ct ? ct.of(d, l, model) : null; } catch { return null; } };
  const want = new Set(ids.map(String));
  const madeDLM = new Map(), madeDL = new Map(), namesDL = new Map();
  for (const l of lines || []) {
    if (!want.has(String(l.line))) continue;
    const byId = Object.fromEntries((l.models || []).map((m) => [m.mmId, m]));
    for (const [d, , m, q] of l.dhm || []) {
      if (!inRange(d, start, end) || !(q > 0)) continue;
      const mm = byId[m] || {}, raw = mm.model || String(m), k = normModel(raw), dl = `${d}|${l.line}`;
      madeDLM.set(`${dl}|${k}`, (madeDLM.get(`${dl}|${k}`) || 0) + q);
      madeDL.set(dl, (madeDL.get(dl) || 0) + q);
      if (!namesDL.has(dl)) namesDL.set(dl, new Map());
      namesDL.get(dl).set(k, { raw, company: mm.companyTitle || mm.company || '', modelCode: mm.modelCode || '' });
    }
  }
  const baseOf = (x) => normModel(String(x || '').split(/[/\\(]/)[0]);
  const idOf = (x) => { try { return masterOf ? masterOf(x)?.id ?? null : null; } catch { return null; } };
  const used = new Set();
  const take = (dl, mk) => { used.add(`${dl}|${mk}`); return madeDLM.get(`${dl}|${mk}`) || 0; };
  const findIn = (dl, r, tier) => {
    const k = normModel(r.model);
    if (tier === 1) return madeDLM.has(`${dl}|${k}`) && !used.has(`${dl}|${k}`) ? { qty: take(dl, k), as: null, how: 'same name' } : null;
    if (tier === 2) {
      const want2 = idOf({ model: r.model, company: r.customer, modelCode: r.code });
      if (want2 == null) return null;
      for (const [mk, x] of namesDL.get(dl) || []) if (!used.has(`${dl}|${mk}`) && idOf({ model: x.raw, company: x.company, modelCode: x.modelCode }) === want2) return { qty: take(dl, mk), as: x.raw, how: r.code ? 'SAP code → Model master' : 'Model master' };
      return null;
    }
    // similar name: the closest line model wins (longest run of the same letters in order), not the first one seen
    const b = baseOf(r.model), kz = noZero(k);
    let best = null;
    for (const [mk, x] of namesDL.get(dl) || []) {
      if (used.has(`${dl}|${mk}`)) continue;
      const mb = baseOf(x.raw), mz = noZero(mk);
      const near = (b.length >= 5 && mb.length >= 5 && (mb === b || (mb.startsWith(b) && mb.length - b.length <= 2) || (b.startsWith(mb) && b.length - mb.length <= 2))) || (kz.length >= 6 && mz.length >= 6 && (mz.startsWith(kz) || kz.startsWith(mz)))
        || (b.length >= 6 && mb.length >= 6 && (b.endsWith(mb) || mb.endsWith(b)));   // WTT80DBLG/… = 80DBLG/… (the brand letters left out on the line)
      if (clash(r.model, x.raw)) continue;   // WTT12UEA/…5GTDA and WTT12UEA/…4PTDA are two colours of one machine, not the same model
      const l = lcs(kz, mz), score = l / Math.max(kz.length, mz.length);
      const ok = near || (l >= 8 && score >= 0.6 && sameBrand(kz, mz));
      if (!ok) continue;
      const q = madeDLM.get(`${dl}|${mk}`) || 0, plan = num(r.plan);
      if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) < 1e-9 && Math.abs(q - plan) < Math.abs(best.q - plan))) best = { mk, x, score, q };
    }
    if (best) return { qty: take(dl, best.mk), as: best.x.raw, how: 'similar name' };
    return null;
  };
  const days = [], byLine = new Map(), planned = new Set(), models = [];
  for (const [d, p] of Object.entries(plans || {})) {
    if (!inRange(d, start, end) || !p) continue;
    // the same model twice in one line's plan (backlog and fresh on two rows) is one plan row with both quantities
    const merged = new Map();
    for (const r of p.rows || []) {
      if (!want.has(String(r.line)) || !(num(r.plan) > 0)) continue;
      const key = `${r.line}|${normModel(r.code) || normModel(r.model)}`;
      // 11-12-2026 (plant: "back log or fresh ke according do"): backlog / fresh of the row (a row without them: all fresh)
      const bl = Math.min(num(r.backlog), num(r.plan)), fr = num(r.backlog) || num(r.fresh) ? Math.max(0, num(r.plan) - bl) : num(r.plan);
      const o = merged.get(key); if (o) { o.plan = num(o.plan) + num(r.plan); o.bl += bl; o.fr += fr; o.rows += 1; } else merged.set(key, { ...r, plan: num(r.plan), bl, fr, rows: 1 });
    }
    const rowsP = [...merged.values()];
    const got = rowsP.map(() => null);
    for (const tier of [1, 2, 3]) rowsP.forEach((r, i) => { if (!got[i]) got[i] = findIn(`${d}|${r.line}`, r, tier); });
    const per = new Map();
    rowsP.forEach((r, i) => {
      const l = String(r.line), q = num(r.plan), g = got[i] || { qty: 0, as: null, how: '' }, a = g.qty || 0;
      const o = per.get(l) || { date: d, line: l, plan: 0, met: 0, short: [], alias: [], bl: 0, blMet: 0, fr: 0, frMet: 0 };
      o.plan += q; o.met += Math.min(q, a);
      // what is made goes to the backlog first, then to the fresh plan
      const blMet = Math.min(a, r.bl), frMet = Math.min(Math.max(0, a - r.bl), r.fr);
      o.bl += r.bl; o.blMet += blMet; o.fr += r.fr; o.frMet += frMet;
      if (g.as && normModel(g.as) !== normModel(r.model)) o.alias.push({ plan: r.model, line: g.as });
      if (a < q) o.short.push({ model: r.model, plan: q, made: a });
      per.set(l, o);
      models.push({ date: d, line: l, code: r.code || '', customer: r.customer || '', model: r.model, lineModel: g.as || (a ? r.model : ''), how: g.how, plan: q, actual: a, met: Math.min(q, a), gap: a - q,
        backlog: r.bl, fresh: r.fr, blMet, frMet,
        ctTarget: a > 0 ? ctOf(d, l, g.as || r.model) : null,
        status: !a ? 'Not made' : a < q ? 'Short' : a > q ? 'Over' : 'Met' });
    });
    for (const o of per.values()) {
      planned.add(`${d}|${o.line}`);
      o.made = madeDL.get(`${d}|${o.line}`) || 0;
      o.qtyPct = pct(o.made, o.plan); o.mixPct = pct(o.met, o.plan);
      o.ct = ct ? ct.line(d, o.line) : null; o.ctPct = pct(o.made, o.ct);   // 10-12-2026: actual ÷ the cycle-time target of the run time
      o.blPct = pct(o.blMet, o.bl); o.frPct = pct(o.frMet, o.fr);
      o.short.sort((a, b) => (b.plan - b.made) - (a.plan - a.made));
      days.push(o);
      const x = byLine.get(o.line) || { line: o.line, plan: 0, made: 0, met: 0, days: 0, ct: 0, ctMade: 0, bl: 0, blMet: 0, fr: 0, frMet: 0 };
      x.plan += o.plan; x.made += o.made; x.met += o.met; x.days += 1;
      x.bl += o.bl; x.blMet += o.blMet; x.fr += o.fr; x.frMet += o.frMet;
      if (o.ct > 0) { x.ct += o.ct; x.ctMade += o.made; }
      byLine.set(o.line, x);
    }
  }
  // actual of the line's models that no plan row took, on the days with a plan
  const extra = [];
  for (const dl of planned) for (const [mk, x] of namesDL.get(dl) || []) if (!used.has(`${dl}|${mk}`)) { const [date, line] = dl.split('|'); extra.push({ date, line, model: x.raw, actual: madeDLM.get(`${dl}|${mk}`) || 0, ...(ct ? { ctTarget: ctOf(date, line, x.raw) } : {}) }); }
  extra.sort((a, b) => a.date.localeCompare(b.date) || Number(a.line) - Number(b.line) || b.actual - a.actual);
  days.sort((a, b) => a.date.localeCompare(b.date) || Number(a.line) - Number(b.line));
  models.sort((a, b) => a.date.localeCompare(b.date) || Number(a.line) - Number(b.line) || (a.actual / a.plan) - (b.actual / b.plan));
  const ln = [...byLine.values()].sort((a, b) => Number(a.line) - Number(b.line)).map((x) => ({ ...x, qtyPct: pct(x.made, x.plan), mixPct: pct(x.met, x.plan), ctPct: pct(x.ctMade, x.ct), blPct: pct(x.blMet, x.bl), frPct: pct(x.frMet, x.fr) }));
  const t = ln.reduce((a, x) => ({ plan: a.plan + x.plan, made: a.made + x.made, met: a.met + x.met, ct: a.ct + x.ct, ctMade: a.ctMade + x.ctMade, bl: a.bl + x.bl, blMet: a.blMet + x.blMet, fr: a.fr + x.fr, frMet: a.frMet + x.frMet }), { plan: 0, made: 0, met: 0, ct: 0, ctMade: 0, bl: 0, blMet: 0, fr: 0, frMet: 0 });
  const noPlanDays = [...madeDL.entries()].filter(([k]) => !planned.has(k)).map(([k, made]) => { const [date, line] = k.split('|'); return { date, line, made }; })
    .sort((a, b) => a.date.localeCompare(b.date) || Number(a.line) - Number(b.line));
  return { lines: ln, days, total: { ...t, qtyPct: pct(t.made, t.plan), mixPct: pct(t.met, t.plan), ctPct: pct(t.ctMade, t.ct), blPct: pct(t.blMet, t.bl), frPct: pct(t.frMet, t.fr) }, noPlanDays, models, extra, hasCt: !!ct };
}
