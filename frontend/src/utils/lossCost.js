import { availDash, perfDash } from './factorDash';
import { lossRs } from './lossan';
import { oleSum, normEntry } from './ole';

/**
 * 30-11-2026: every loss of the lines in rupees, on one page ("Loss in ₹") — by the plant's HPR formula.
 *
 *   ₹ of lost time = minutes ÷ 60 × manpower of that line and day (Morning entry) × ₹ per man-hour (Setup → HPR, 65)
 *                    × the overtime factor of the HPR for hours from the overtime time on (idle time; lossan.lossRs)
 *   Availability ₹ = the idle time of every hour, costed so
 *   Performance ₹  = the speed loss of every day (run time beyond the standard cycle), costed so (no overtime factor:
 *                    the speed loss is a figure of the day, not of an hour)
 *   Quality ₹      = reworked pieces × ₹ per rework (55 unless the admin sets another)
 *   Loss ₹         = the three added
 *   Pieces not made = (idle + speed-loss seconds) ÷ standard cycle — a count, shown beside
 *
 * A day without a Morning entry is costed with the line's average manpower of the period (estimated, estMin); a line
 * with no Morning entry at all in the period has no ₹ (noMpMin).
 */
export const DEFAULT_REWORK_RS = 55;
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
export const reworkRate = (cost) => (cost && Number.isFinite(Number(cost.rework)) && Number(cost.rework) >= 0 && cost.rework !== '' && cost.rework != null ? Number(cost.rework) : DEFAULT_REWORK_RS);
const mpOf = (setups, date, line) => { const v = setups?.[`${date}|${line}`]?.mp; return v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); };

/**
 * idle and speed loss of one line in ₹, day by day and hour by hour.
 * A day without a Morning entry is costed with the line's average manpower of the period's entries (estMin says how many
 * minutes were costed so); a line with no Morning entry at all in the period has no ₹ (noMpMin).
 * → { availRs, perfRs, idleMin, speedMin, noMpMin, estMin, idleCosted, avgMp, days: [{ date, mp, est, idleMin, availRs, speedMin, perfRs, rework, qty }] }
 */
export function lineTimeRs(R, line, setups, hpr) {
  const l = String(line);
  const known = (R?.days || []).map((d) => mpOf(setups, d.date, l)).filter((v) => v != null && v > 0);
  const avgMp = known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
  let availRs = 0, perfRs = 0, idleMin = 0, speedMin = 0, noMpMin = 0, estMin = 0, idleCosted = 0;
  const days = [];
  for (const d of R?.days || []) {
    const B = d.byLine?.[l]; if (!B) continue;
    const own = mpOf(setups, d.date, l);
    const mp = own != null && own > 0 ? own : avgMp, est = !(own != null && own > 0) && avgMp != null;
    let dIdle = 0, dAvail = 0;
    for (const r of B.rows || []) {
      if (r.future || r.closed) continue;
      const m = num(r.lossMin); if (!m) continue;
      dIdle += m;
      const v = lossRs(m, mp, r.hour, hpr);
      if (v == null) noMpMin += m; else { dAvail += v; idleCosted += m; if (est) estMin += m; }
    }
    const sp = num(B.total?.speedMin);
    let dPerf = 0;
    if (sp) { const v = lossRs(sp, mp, 0, { ...hpr, otFrom: '' }); if (v == null) noMpMin += sp; else { dPerf = v; if (est) estMin += sp; } }
    availRs += dAvail; perfRs += dPerf; idleMin += dIdle; speedMin += sp;
    const rework = num(B.total?.rework), qty = num(B.total?.qty);
    if (dIdle || sp || rework || qty) days.push({ date: d.date, mp: mp == null ? null : mp, est, idleMin: dIdle, availRs: dAvail, speedMin: sp, perfRs: dPerf, rework, qty });
  }
  return { availRs, perfRs, idleMin, speedMin, noMpMin, estMin, idleCosted, avgMp, days };
}

/** the whole page: lines, total, idle ₹ by department and by reason */
export function lossCost(R, ids0, { setups = {}, hpr = {}, cost = null } = {}) {
  const ids = (ids0 || []).map(String);
  const rw = reworkRate(cost), rate = Number(hpr.rate ?? 65);
  const depts = new Map(), reasons = new Map();
  const slow = new Map(), defects = new Map(), stages = new Map();   // 30-11-2026: who and why of the performance and the quality loss too
  const lines = ids.map((l) => {
    const A = availDash(R, [l]), P = perfDash(R, [l]);
    const T = lineTimeRs(R, l, setups, hpr);
    const rework = num(P.total.rework), stdSec = P.total.std > 0 ? P.total.std : null;
    const qualRs = rework * rw;
    const lostPcs = stdSec ? Math.round(((T.idleMin + T.speedMin) * 60) / stdSec) : null;
    // the ₹ of an idle minute of this line on average (the written reasons: their minutes × this)
    const perMin = T.idleCosted > 0 ? T.availRs / T.idleCosted : 0;
    for (const d of A.depts) { const o = depts.get(d.name) || { name: d.name, min: 0, rs: 0 }; o.min += d.min; o.rs += d.min * perMin; depts.set(d.name, o); }
    for (const r of A.reasons) { const o = reasons.get(r.name) || { name: r.name, dept: r.dept, min: 0, rs: 0 }; o.min += r.min; o.rs += r.min * perMin; reasons.set(r.name, o); }
    const nw = Math.max(0, (A.total.idle || 0) - (A.total.written || 0));
    if (nw > 0) { const o = depts.get('Not written') || { name: 'Not written', min: 0, rs: 0 }; o.min += nw; o.rs += nw * perMin; depts.set('Not written', o); }
    // performance: the models that ran slower than their standard cycle — their lost minutes at the line's ₹ per speed-loss minute
    const perMinP = T.speedMin > 0 ? T.perfRs / T.speedMin : 0;
    for (const m of P.slow || []) { const k = `${m.model}|${l}`; const x = slow.get(k) || { name: m.model, line: l, company: m.company || '', min: 0, rs: 0 }; x.min += m.lostMin || 0; x.rs += (m.lostMin || 0) * perMinP; slow.set(k, x); }
    // quality: the reworked pieces by defect and by stage (as entered on the Quality entry)
    for (const d of R?.days || []) for (const r of d.byLine?.[l]?.rows || []) {
      if (r.future || r.closed) continue;
      const e = r.e || normEntry(r.entry);
      for (const x of e.rework || []) {
        const q = Number(x.qty) || 0; if (!q) continue;
        const dn = x.reason || 'Not given', sn = x.station || 'Not given';
        const a = defects.get(dn) || { name: dn, qty: 0, rs: 0 }; a.qty += q; a.rs += q * rw; defects.set(dn, a);
        const b = stages.get(sn) || { name: sn, qty: 0, rs: 0 }; b.qty += q; b.rs += q * rw; stages.set(sn, b);
      }
    }
    const o = oleSum((R?.days || []).map((d) => d.byLine?.[l]?.total));   // 30-11-2026: the line's OLE and its three factors of the period
    const days = T.days.map((d) => ({ ...d, qualRs: d.rework * rw, lossRs: d.availRs + d.perfRs + d.rework * rw }));
    return { line: l, ...T, days, rework, stdSec, qualRs, lossRs: T.availRs + T.perfRs + qualRs, lostPcs, qty: P.total.qty || 0, A: o.A ?? null, P: o.P ?? null, Q: o.Q ?? null, ole: o.ole ?? null };
  });
  const O = oleSum((R?.days || []).flatMap((d) => ids.map((l) => d.byLine?.[l]?.total)));
  const sum = (k) => lines.reduce((a, x) => a + (x[k] || 0), 0);
  const anyPcs = lines.some((x) => x.lostPcs != null);
  const total = { availRs: sum('availRs'), perfRs: sum('perfRs'), qualRs: sum('qualRs'), lossRs: sum('lossRs'), idleMin: sum('idleMin'), speedMin: sum('speedMin'),
    rework: sum('rework'), noMpMin: sum('noMpMin'), estMin: sum('estMin'), lostPcs: anyPcs ? sum('lostPcs') : null, qty: sum('qty'), A: O.A ?? null, P: O.P ?? null, Q: O.Q ?? null, ole: O.ole ?? null };
  return { lines, total, rate, reworkRs: rw, otFrom: hpr.otFrom ?? '18:00', otX: Number(hpr.otX ?? 2),
    slow: [...slow.values()].sort((a, b) => b.rs - a.rs || b.min - a.min), defects: [...defects.values()].sort((a, b) => b.qty - a.qty), stages: [...stages.values()].sort((a, b) => b.qty - a.qty),
    depts: [...depts.values()].sort((a, b) => b.rs - a.rs || b.min - a.min), reasons: [...reasons.values()].sort((a, b) => b.rs - a.rs || b.min - a.min) };
}

/** ₹ in the Indian way: ₹ 1,23,456 — lakhs / crores short for a KPI card */
export const rs = (v) => (v == null || !Number.isFinite(v) ? '—' : `₹ ${Math.round(v).toLocaleString('en-IN')}`);
export const rsShort = (v) => { if (v == null || !Number.isFinite(v)) return '—'; const a = Math.abs(v); return a >= 1e7 ? `₹ ${(v / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `₹ ${(v / 1e5).toFixed(2)} L` : rs(v); };
