/**
 * Takt vs Cycle time, model-wise (14-12-2026, plant: "ek tab banao jisme saare model line wise, company, model wise cycle
 * time ka proper ho, aur master se cycle time jo jo change hui uske according proper bana do").
 *
 * For every line × model that ran in the period:
 *   actual cycle  = 26-12-2026 (plant: "cycle time sab jagah same ho — Plant Efficiency wala"): the cycle Plant Efficiency
 *                   shows for that line × model (utils/peCycle: Std CT × Target Qty ÷ Actual Qty — the run time its
 *                   target was made from ÷ its pieces; a model with too few pieces has none). pe = peCycles(R, ids).
 *                   Before: Σ gaps between the line's scans of that model (1 … 180 s) ÷ their number (all_lines.php dhm:
 *                   [date, hour, mmId, qty, gapSum, gapCount, …]) — another number than Plant Efficiency for the same
 *                   model and day (18.5 s against 17.39 s); it is still what is worked out when no pe is given.
 *   master cycle  = the Model master cycle IN FORCE ON EACH DAY (a revision counts from its date — the days before keep the
 *                   old cycle), weighted by the pieces of each day; split into segments, one per master cycle / revision
 *   takt          = available time of the day ÷ the day's planned qty of the line (Assembly plan), weighted by the pieces
 * Pure functions (tests/taktcycle.calc.test.js).
 */

import { peAct } from './peCycle';

const up = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);

/** the revision a master row's cycle on a day comes from (its hist entry), or null */
export function revOn(row, day) {
  let h = null;
  for (const x of row?.hist || []) if (!x.from || x.from <= day) h = x;
  return h ? { rev: h.rev ?? null, from: h.from || '' } : null;
}

/** planned qty of a line on a day (Assembly plan rows {line, model, code, plan}) */
export function linePlan(planRows, line) {
  let s = 0;
  for (const r of planRows || []) if (String(r.line) === String(line)) s += Number(r.plan) || 0;
  return s;
}

/** planned qty of one model on a line-day (by model code, else by the name) */
export function modelPlan(planRows, line, m) {
  const code = up(m.modelCode); const name = up(m.model);
  let s = 0;
  for (const r of planRows || []) {
    if (String(r.line) !== String(line)) continue;
    if ((code && up(r.code) === code) || (name && (up(r.model) === name || up(r.model).startsWith(name) || name.startsWith(up(r.model))))) s += Number(r.plan) || 0;
  }
  return s;
}

/**
 * status of a row: master 30 s, actual 33 s → +10 % "Slow"
 *   ok ≤ +5 % · slow ≤ +15 % · veryslow > +15 % · fast < −15 % (faster than the master: check the master) · nomaster · nodata
 */
export function ctStatus(actual, master) {
  if (!(master > 0)) return { key: 'nomaster', label: 'No master CT' };
  if (!(actual > 0)) return { key: 'nodata', label: 'No cycle data' };
  const g = (actual - master) / master;
  if (g < -0.15) return { key: 'fast', label: 'Faster than master', gap: g };
  if (g <= 0.05) return { key: 'ok', label: 'On master CT', gap: g };
  if (g <= 0.15) return { key: 'slow', label: 'Slow', gap: g };
  return { key: 'veryslow', label: 'Very slow', gap: g };
}

/**
 * lines: all_lines.php rows ({line, ok, dhm, models, mmCo}) · plans: {date: planRows} · availSec: seconds of a working day
 * masterOn(m, day) → the master row as on that day (with cycle, hist) or null · today
 * pe = peCycles(R, ids) (utils/peCycle): the Plant Efficiency rows — the actual cycle comes from them
 * → rows [{key, line, mmId, model, modelCode, company, qty, days, actual, gn, masterNow, masterUsed, noStdQty, takt, plan,
 *          segments: [{cycle, rev, from, to, days, qty, actual}], revChanged, status, few, peTarget, peStd}]
 */
export function buildCtRows({ lines, plans = {}, availSec = 0, masterOn = () => null, today = '', pe = null }) {
  const out = [];
  for (const L of lines || []) {
    if (!L || !L.ok) continue;
    const line = String(L.line);
    const names = new Map();
    for (const m of L.models || []) names.set(String(m.mmId), { model: m.model, modelCode: m.modelCode || '', company: m.company || '' });
    const acc = new Map();
    for (const r of L.dhm || []) {
      const [d, , mm, q, gs, gn] = r;
      const k = String(mm);
      if (!acc.has(k)) acc.set(k, { qty: 0, gs: 0, gn: 0, days: new Map() });
      const a = acc.get(k);
      a.qty += Number(q) || 0; a.gs += Number(gs) || 0; a.gn += Number(gn) || 0;
      if (!a.days.has(d)) a.days.set(d, { q: 0, gs: 0, gn: 0 });
      const x = a.days.get(d); x.q += Number(q) || 0; x.gs += Number(gs) || 0; x.gn += Number(gn) || 0;
    }
    for (const [mm, a] of acc) {
      const nm = names.get(mm) || { model: `Model ${mm}`, modelCode: '', company: (L.mmCo && L.mmCo[mm]) || '' };
      if (!nm.company && L.mmCo?.[mm]) nm.company = L.mmCo[mm];
      const m = { model: nm.model, company: nm.company, modelCode: nm.modelCode };
      const days = [...a.days.keys()].sort();
      const segs = [];
      let stdQ = 0, stdSum = 0, noStd = 0, tQ = 0, tSum = 0, pl = 0;
      for (const d of days) {
        const x = a.days.get(d);
        const row = masterOn(m, d);
        const cyc = Number(row?.cycle) > 0 ? Number(row.cycle) : null;
        const rv = row ? revOn(row, d) : null;
        if (cyc) { stdQ += x.q; stdSum += x.q * cyc; } else noStd += x.q;
        const last = segs[segs.length - 1];
        if (last && last.cycle === cyc && (last.rev ?? null) === (rv?.rev ?? null)) { last.to = d; last.days += 1; last.qty += x.q; last.gs += x.gs; last.gn += x.gn; }
        else segs.push({ cycle: cyc, rev: rv?.rev ?? null, revFrom: rv?.from || '', from: d, to: d, days: 1, qty: x.q, gs: x.gs, gn: x.gn });
        const lp = linePlan(plans[d], line);
        if (lp > 0 && availSec > 0) { tQ += x.q; tSum += x.q * (availSec / lp); }
        pl += modelPlan(plans[d], line, m);
      }
      // 26-12-2026: with the Plant Efficiency rows (pe) the actual cycle is theirs — for the whole period and for each
      // master-CT part of it; without them the scans' own mean (gap sum ÷ gaps)
      const X = pe ? pe(line, m.model, mm) : null;
      const actual = pe ? r2(peAct(X)) : a.gn > 0 ? r1(a.gs / a.gn) : null;
      for (const s of segs) {
        s.actual = pe ? (segs.length === 1 ? actual : r2(peAct(pe(line, m.model, mm, s.from, s.to)))) : s.gn > 0 ? r1(s.gs / s.gn) : null;
        delete s.gs; delete s.gn;
      }
      const masterUsed = stdQ > 0 ? r1(stdSum / stdQ) : null;
      const nowRow = masterOn(m, today);
      const cycles = new Set(segs.map((s) => s.cycle));
      const few = !!(pe && X?.few);   // too few pieces for a cycle of its own (not judged, as on Plant Efficiency)
      out.push({
        key: `${line}|${mm}`, line, mmId: mm, model: m.model, modelCode: m.modelCode, company: m.company || '(no company)',
        qty: a.qty, days: days.length, actual, gn: a.gn, masterNow: Number(nowRow?.cycle) > 0 ? Number(nowRow.cycle) : null,
        masterUsed, noStdQty: noStd, takt: tQ > 0 ? r1(tSum / tQ) : null, plan: pl, segments: segs, revChanged: cycles.size > 1,
        first: days[0] || '', last: days[days.length - 1] || '',
        status: few && masterUsed > 0 ? { key: 'nodata', label: 'Too few qty' } : ctStatus(actual, masterUsed),
        few, peTarget: X?.target ?? null, peStd: X?.std ?? null, peQty: X?.qty ?? null,
      });
    }
  }
  return out.sort((x, y) => Number(x.line) - Number(y.line) || x.company.localeCompare(y.company) || y.qty - x.qty);
}

/** totals of a list of rows: pieces, models, how many on / off master, above takt */
export function ctTotals(rows) {
  const t = { models: rows.length, qty: 0, ok: 0, slow: 0, veryslow: 0, fast: 0, nomaster: 0, nodata: 0, aboveTakt: 0, revised: 0, stdQ: 0, stdSum: 0, actQ: 0, actSum: 0 };
  for (const r of rows) {
    t.qty += r.qty; t[r.status.key] += 1;
    if (r.takt && r.actual && r.actual > r.takt) t.aboveTakt += 1;
    if (r.revChanged) t.revised += 1;
    if (r.masterUsed && r.actual) { t.stdQ += r.qty; t.stdSum += r.qty * r.masterUsed; t.actSum += r.qty * r.actual; }
  }
  // qty-weighted gap of the whole list: Σ qty × actual ÷ Σ qty × master − 1
  t.gap = t.stdSum > 0 ? t.actSum / t.stdSum - 1 : null;
  return t;
}

/** the master's changes (revisions) whose day is in the period: [{rev, from, company, model, code, old, new}] */
export function masterChangesIn(rows, start, end) {
  const out = [];
  for (const r of rows || []) {
    const H = r.hist || [];
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      if (!h.from || h.from < start || h.from > end) continue;
      const old = i > 0 ? H[i - 1].cycle : null;
      if (Number(old) === Number(h.cycle)) continue;
      out.push({ rev: h.rev ?? null, from: h.from, company: r.company || '', model: r.model || '', code: r.code || '', old: old == null ? null : Number(old), new: h.cycle == null ? null : Number(h.cycle) });
    }
    if (r.active === false && r.inactiveFrom && r.inactiveFrom >= start && r.inactiveFrom <= end) out.push({ rev: r.rev ?? null, from: r.inactiveFrom, company: r.company || '', model: r.model || '', code: r.code || '', old: Number(r.cycle) || null, new: null, inactive: true });
  }
  return out.sort((a, b) => b.from.localeCompare(a.from) || a.company.localeCompare(b.company) || a.model.localeCompare(b.model));
}
