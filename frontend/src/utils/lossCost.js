import { availDash, perfDash } from './factorDash';
import { lossRs } from './lossan';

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
 * A line-day without a Morning entry has no manpower: its hours count, its ₹ is not known (noMpMin).
 */
export const DEFAULT_REWORK_RS = 55;
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
export const reworkRate = (cost) => (cost && Number.isFinite(Number(cost.rework)) && Number(cost.rework) >= 0 && cost.rework !== '' && cost.rework != null ? Number(cost.rework) : DEFAULT_REWORK_RS);
const mpOf = (setups, date, line) => { const v = setups?.[`${date}|${line}`]?.mp; return v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); };

/** idle and speed loss of one line in ₹: day by day, hour by hour → { availRs, perfRs, idleMin, speedMin, noMpMin, manHours, days } */
export function lineTimeRs(R, line, setups, hpr) {
  const l = String(line);
  let availRs = 0, perfRs = 0, idleMin = 0, speedMin = 0, noMpMin = 0, idleCosted = 0, mpDays = 0, mpSum = 0;
  for (const d of R?.days || []) {
    const B = d.byLine?.[l]; if (!B) continue;
    const mp = mpOf(setups, d.date, l);
    let dayIdle = 0;
    for (const r of B.rows || []) {
      if (r.future || r.closed) continue;
      const m = num(r.lossMin); if (!m) continue;
      dayIdle += m;
      const v = lossRs(m, mp, r.hour, hpr);
      if (v == null) noMpMin += m; else { availRs += v; idleCosted += m; }
    }
    const sp = num(B.total?.speedMin);
    if (sp) { const v = lossRs(sp, mp, 0, { ...hpr, otFrom: '' }); if (v == null) noMpMin += sp; else perfRs += v; }
    idleMin += dayIdle; speedMin += sp;
    if (mp != null && (dayIdle || sp || num(B.total?.qty))) { mpDays += 1; mpSum += mp; }
  }
  return { availRs, perfRs, idleMin, speedMin, noMpMin, idleCosted, avgMp: mpDays ? mpSum / mpDays : null };
}

/** the whole page: lines, total, idle ₹ by department and by reason */
export function lossCost(R, ids0, { setups = {}, hpr = {}, cost = null } = {}) {
  const ids = (ids0 || []).map(String);
  const rw = reworkRate(cost), rate = Number(hpr.rate ?? 65);
  const depts = new Map(), reasons = new Map();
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
    return { line: l, ...T, rework, stdSec, qualRs, lossRs: T.availRs + T.perfRs + qualRs, lostPcs, qty: P.total.qty || 0 };
  });
  const sum = (k) => lines.reduce((a, x) => a + (x[k] || 0), 0);
  const anyPcs = lines.some((x) => x.lostPcs != null);
  const total = { availRs: sum('availRs'), perfRs: sum('perfRs'), qualRs: sum('qualRs'), lossRs: sum('lossRs'), idleMin: sum('idleMin'), speedMin: sum('speedMin'),
    rework: sum('rework'), noMpMin: sum('noMpMin'), lostPcs: anyPcs ? sum('lostPcs') : null, qty: sum('qty') };
  return { lines, total, rate, reworkRs: rw, otFrom: hpr.otFrom ?? '18:00', otX: Number(hpr.otX ?? 2),
    depts: [...depts.values()].sort((a, b) => b.rs - a.rs || b.min - a.min), reasons: [...reasons.values()].sort((a, b) => b.rs - a.rs || b.min - a.min) };
}

/** ₹ in the Indian way: ₹ 1,23,456 — lakhs / crores short for a KPI card */
export const rs = (v) => (v == null || !Number.isFinite(v) ? '—' : `₹ ${Math.round(v).toLocaleString('en-IN')}`);
export const rsShort = (v) => { if (v == null || !Number.isFinite(v)) return '—'; const a = Math.abs(v); return a >= 1e7 ? `₹ ${(v / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `₹ ${(v / 1e5).toFixed(2)} L` : rs(v); };
