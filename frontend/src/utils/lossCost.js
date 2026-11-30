import { availDash, perfDash } from './factorDash';

/**
 * 30-11-2026: every loss of the lines in rupees, on one page ("Loss in ₹").
 *
 * Rates of a line (admin): men = people on the line, manHour = ₹ per man-hour, piece = ₹ a good piece earns,
 * rework / dismantle / reject = ₹ per reworked / dismantled / rejected piece.
 *
 *   Availability ₹ = idle hours × men × ₹ per man-hour            (the people were paid, the line stood)
 *   Performance ₹  = speed-loss hours × men × ₹ per man-hour      (run time beyond the standard cycle)
 *   Quality ₹      = reworked (passed) × ₹ rework + dismantled × ₹ dismantle + rejected × ₹ reject
 *   Loss ₹         = the three added (money really spent)
 *   Lost pieces    = (idle + speed-loss seconds) ÷ standard cycle;  Not earned ₹ = lost pieces × ₹ a piece — shown beside,
 *                    never added to Loss ₹ (it is the sale that did not happen, not money spent)
 */
export const COST_FIELDS = [
  ['men', 'People on line', 'people working on the line'],
  ['manHour', '₹ / man-hour', 'cost of one person for one hour'],
  ['piece', '₹ / piece', 'what one good piece earns (for the pieces not made)'],
  ['rework', '₹ / rework', 'cost of reworking one piece that then passed'],
  ['dismantle', '₹ / dismantle', 'cost of one piece opened up'],
  ['reject', '₹ / reject', 'cost of one rejected piece'],
];
const ZERO = { men: 0, manHour: 0, piece: 0, rework: 0, dismantle: 0, reject: 0 };
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
export const costOf = (rates, line) => { const r = rates?.lines?.[String(line)] || {}; return Object.fromEntries(Object.keys(ZERO).map((k) => [k, num(r[k])])); };

/** one line's figures from its hours and its rates */
export function lineCost({ line, idleMin = 0, speedMin = 0, stdSec = null, rework = 0, dismantle = 0, rejects = 0, rates }) {
  const c = costOf(rates, line);
  const hourRate = c.men * c.manHour;   // ₹ the line costs an hour in people
  const availRs = (num(idleMin) / 60) * hourRate, perfRs = (num(speedMin) / 60) * hourRate;
  const passed = Math.max(0, num(rework) - num(dismantle));
  const reworkRs = passed * c.rework, dismantleRs = num(dismantle) * c.dismantle, rejectRs = num(rejects) * c.reject;
  const qualRs = reworkRs + dismantleRs + rejectRs;
  const lostPcs = stdSec > 0 ? Math.round(((num(idleMin) + num(speedMin)) * 60) / stdSec) : null;
  return { line: String(line), c, hourRate, idleMin: num(idleMin), speedMin: num(speedMin), stdSec: stdSec > 0 ? stdSec : null,
    passed, dismantle: num(dismantle), rejects: num(rejects), availRs, perfRs, reworkRs, dismantleRs, rejectRs, qualRs,
    lossRs: availRs + perfRs + qualRs, lostPcs, notEarnedRs: lostPcs == null ? null : lostPcs * c.piece,
    noTimeRate: !(hourRate > 0), noQualRate: !(c.rework > 0 || c.dismantle > 0 || c.reject > 0), noPieceRate: !(c.piece > 0) };
}

/** the whole page: lines, total, idle ₹ by department and by reason */
export function lossCost(R, ids0, rates) {
  const ids = (ids0 || []).map(String);
  const depts = new Map(), reasons = new Map();
  const lines = ids.map((l) => {
    const A = availDash(R, [l]), P = perfDash(R, [l]);
    const x = lineCost({ line: l, idleMin: A.total.idle, speedMin: P.total.speed, stdSec: P.total.std, rework: P.total.rework, dismantle: P.total.dismantle, rejects: P.total.rejects, rates });
    x.qty = P.total.qty || 0;
    // idle time written with a reason: its ₹ by department and by reason (the idle time nobody wrote stays "Not written")
    for (const d of A.depts) { const o = depts.get(d.name) || { name: d.name, min: 0, rs: 0 }; o.min += d.min; o.rs += (d.min / 60) * x.hourRate; depts.set(d.name, o); }
    for (const r of A.reasons) { const o = reasons.get(r.name) || { name: r.name, dept: r.dept, min: 0, rs: 0 }; o.min += r.min; o.rs += (r.min / 60) * x.hourRate; reasons.set(r.name, o); }
    const nw = Math.max(0, (A.total.idle || 0) - (A.total.written || 0));
    if (nw > 0) { const o = depts.get('Not written') || { name: 'Not written', min: 0, rs: 0 }; o.min += nw; o.rs += (nw / 60) * x.hourRate; depts.set('Not written', o); }
    return x;
  });
  const sum = (k) => lines.reduce((a, x) => a + (x[k] || 0), 0);
  const anyPcs = lines.some((x) => x.lostPcs != null);
  const total = { availRs: sum('availRs'), perfRs: sum('perfRs'), qualRs: sum('qualRs'), reworkRs: sum('reworkRs'), dismantleRs: sum('dismantleRs'), rejectRs: sum('rejectRs'),
    lossRs: sum('lossRs'), idleMin: sum('idleMin'), speedMin: sum('speedMin'), passed: sum('passed'), dismantle: sum('dismantle'), rejects: sum('rejects'),
    lostPcs: anyPcs ? sum('lostPcs') : null, notEarnedRs: anyPcs ? sum('notEarnedRs') : null, qty: sum('qty') };
  return { lines, total, depts: [...depts.values()].sort((a, b) => b.rs - a.rs || b.min - a.min), reasons: [...reasons.values()].sort((a, b) => b.rs - a.rs || b.min - a.min),
    noRates: lines.filter((x) => x.noTimeRate && x.noQualRate).map((x) => x.line) };
}

/** ₹ in the Indian way: ₹ 1,23,456 — lakhs / crores short for a KPI card */
export const rs = (v) => (v == null || !Number.isFinite(v) ? '—' : `₹ ${Math.round(v).toLocaleString('en-IN')}`);
export const rsShort = (v) => { if (v == null || !Number.isFinite(v)) return '—'; const a = Math.abs(v); return a >= 1e7 ? `₹ ${(v / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `₹ ${(v / 1e5).toFixed(2)} L` : rs(v); };
