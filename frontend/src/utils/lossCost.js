import { availDash, perfDash } from './factorDash';
import { lossRs } from './lossan';
import { oleSum, normEntry } from './ole';
import { addDept } from './deptRules';

/**
 * 30-11-2026: every loss of the lines in rupees, on one page ("Loss in ₹") — by the plant's HPR formula.
 *
 * 01-12-2026 (plant): the time loss by the UPPH gap of every line and day —
 *   man-hours      = manpower of that line and day (Morning entry) × the hours the line was planned to work
 *   Target UPPH    = target pieces ÷ man-hours · Actual UPPH = pieces made ÷ man-hours
 *   ₹ of lost time = (Target UPPH − Actual UPPH) × man-hours ÷ Target UPPH × ₹ per man-hour (Setup → HPR, 65)
 *                  = (target − made) ÷ Target UPPH × ₹ = man-hours × (1 − made ÷ target) × ₹
 *                    minus on a day that made more than its target (a gain), so the days add up to the period's UPPH
 *   01-12-2026 (plant, "calculations proper") — the split no longer follows the speed-loss minutes (another yardstick):
 *   Availability ₹ = idle minutes ÷ 60 × manpower × ₹   (the man-hours the line stood — the same idle time costs the same)
 *   Performance ₹  = ₹ of lost time − Availability ₹    (lost while running; minus = ran faster than the target and made
 *                    up idle time) — so A ₹ and P ₹ follow A % and P % of the OLE
 *   Quality ₹      = reworked pieces × ₹ per piece (02-12-2026: rejected left out) (55 unless the admin sets another) — the pieces the Quality % loses
 *   Loss ₹         = the three added = ₹ of lost time + Quality ₹
 *   Pieces not made = (idle + speed-loss seconds) ÷ standard cycle — a count, shown beside
 *
 * A day without a Morning entry is costed with the line's average manpower of the period (estimated, estMin); a line
 * with no Morning entry at all in the period has no ₹ (noMpMin).
 */
export const DEFAULT_REWORK_RS = 55;
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
export const reworkRate = (cost) => (cost && Number.isFinite(Number(cost.rework)) && Number(cost.rework) >= 0 && cost.rework !== '' && cost.rework != null ? Number(cost.rework) : DEFAULT_REWORK_RS);
/** 01-12-2026 (plant): frozen manpower — one fixed head count per line for the loss / UPPH figures (instead of the Morning
 *  entry) while the admin has "Standard manpower" switched on in Rates (26-12-2026: off unless switched on). */
export const FREEZE_MP = { 1: 102, 2: 104, 3: 98, 4: 96 };   // 09-12-2026: the plant's standard manpower
// 01-12-2026 (later): the calculation follows what was entered — the Morning entry's manpower; the freeze is used only when
// the admin switches it on in Rates
// 09-12-2026 (plant: "calculation standard se kar do"): the standard manpower is used unless the admin switches it off in Rates
// 26-12-2026 (plant: "actual manpower sab jagah"): the ACTUAL manpower — the Morning entry of each line and day — is used for
// every loss / UPPH figure (as the Live lines, the KPI dashboard and the HPR); the standard head count only for a day
// without a Morning entry, or for everything when the admin switches "Standard manpower" on in Rates
export const frozenMp = (cost) => (cost && cost.freeze === true ? { ...FREEZE_MP, ...(cost.mp || {}) } : null);
/** the standard manpower of a line (L1 102 · L2 104 · L3 98 · L4 96 unless the admin changed it in Rates) — used for a day
 *  whose Morning entry was not filled, for the KPIs (man / station, absent) and shown on the Morning entry; a day's
 *  entered manpower is never changed by it */
export const stdMpOf = (cost, line) => { const v = Number({ ...FREEZE_MP, ...(cost?.mp || {}) }[String(line)]); return Number.isFinite(v) && v > 0 ? v : null; };
export const frozenOf = (cost, line) => { const m = frozenMp(cost); const v = m ? Number(m[String(line)] ?? m[Number(line)]) : NaN; return Number.isFinite(v) && v > 0 ? v : null; };
const mpOf = (setups, date, line) => { const v = setups?.[`${date}|${line}`]?.mp; return v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); };

/**
 * 26-12-2026: UPH of one line-day — ONE rule for the UPH page, Plant Efficiency, the KPI pages and the KPI dashboard:
 *   hours  = the planned hours of the day (shift open → last scan, lunch and tea out)
 *   target = the hour plans of the day over those hours (an hour that made nothing is covered at the pace of the others)
 *   actual = every piece ÷ the same hours
 * → { hours, target, qty, idleMin, tgt (target UPH), ach (actual UPH), ok (hours and target both there) }
 */
export function uphDay(B) {
  let idleMin = 0, planned = 0, plannedRun = 0, plan = 0;
  for (const r of B?.rows || []) {
    if (r.future || r.closed) continue;
    idleMin += num(r.lossMin);
    const pm = num(r.plannedMin); planned += pm;
    const hp = num(r.shiftPlanQty) || num(r.planQty);   // the hour's plan (an extra hour: its own pieces)
    if (hp > 0) { plan += hp; plannedRun += num(r.planMin ?? r.plannedMin); }   // planMin (31-12-2026): the minutes the hour plan is for, without a stop written after the last scan
  }
  const target = plan > 0 && plannedRun > 0 ? plan * (planned / plannedRun) : 0;
  const hours = planned / 60, qty = num(B?.total?.qty);
  return { hours, target, qty, idleMin, plannedMin: planned, tgt: hours > 0 && target > 0 ? target / hours : null, ach: hours > 0 ? qty / hours : null, ok: hours > 0 && target > 0 };
}

/**
 * idle and speed loss of one line in ₹, day by day and hour by hour.
 * A day without a Morning entry is costed with the line's average manpower of the period's entries (estMin says how many
 * minutes were costed so); a line with no Morning entry at all in the period has no ₹ (noMpMin).
 * → { availRs, perfRs, idleMin, speedMin, perfMin, noMpMin, estMin, idleCosted, avgMp, mpEff, days: [{ date, mp, est, idleMin, availRs, speedMin, perfRs, perfMin, rework, qty }] }
 *   perfMin: the Performance ₹ as line minutes (₹ ÷ rate ÷ manpower) — minus when the line made up time
 */
export function lineTimeRs(R, line, setups, hpr, fixed = null, std = null) {
  const l = String(line);
  const known = fixed > 0 ? [fixed] : (R?.days || []).map((d) => mpOf(setups, d.date, l)).filter((v) => v != null && v > 0);
  const avgMp = known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
  let availRs = 0, perfRs = 0, idleMin = 0, speedMin = 0, perfMin = 0, noMpMin = 0, estMin = 0, idleCosted = 0;
  const days = [];
  const rate = Number(hpr?.rate ?? 65);
  let mh = 0, target = 0, made = 0, runT = 0, hrsT = 0;
  for (const d of R?.days || []) {
    const B = d.byLine?.[l]; if (!B) continue;
    const own = fixed > 0 ? fixed : mpOf(setups, d.date, l);
    // 01-12-2026: a day whose Morning entry was not filled takes the standard manpower of the line (else the line's average)
    const fall = std > 0 ? std : avgMp;
    const mp = own != null && own > 0 ? own : fall, est = !(own != null && own > 0) && fall != null;
    // 01-12-2026 (plant): the loss by the UPPH gap. An hour that made nothing has no plan of its own — the day's target
    // covers it at the pace of the hours that ran, so a stopped hour is a loss too (uphDay, one rule for every page).
    const U = uphDay(B);
    const dIdle = U.idleMin, dTarget = U.target, hours = U.hours;
    const sp = num(B.total?.speedMin);
    const rework = num(B.total?.rework), qty = num(B.total?.qty);   // 02-12-2026 (plant): rework only — rejected pieces are not costed at ₹ per reworked piece
    const dMh = mp != null && mp > 0 ? mp * hours : null;
    const tgtUpph = dMh > 0 && dTarget > 0 ? dTarget / dMh : null, achUpph = dMh > 0 ? qty / dMh : null;
    const gap = dTarget > 0 ? 1 - qty / dTarget : 0;   // minus: more made than the target
    let timeRs = dMh != null ? dMh * gap * rate : null;
    let dAvail = 0, dPerf = 0, dPerfMin = 0;
    if (timeRs == null) noMpMin += dIdle + sp;
    else {
      // 01-12-2026: Availability = the man-hours the line stood; Performance = the rest of the gap (lost — or, minus, made up — while running)
      dAvail = (dIdle / 60) * mp * rate;
      // 09-12-2026 (plant: "performance phir se check karo" — P 100.7 % showed a loss): Performance ₹ follows the OLE P of
      // the day — the run time × (1 − P): P below 100 % = the run time lost to slow running (loss), above 100 % = time
      // made up by running faster (profit). Time loss ₹ = Availability ₹ + Performance ₹.
      const Pd = Number.isFinite(B.total?.Praw) ? B.total.Praw : Number.isFinite(B.total?.P) ? B.total.P : null;
      const runMin = num(B.total?.actualMin);
      dPerfMin = Pd != null && runMin > 0 ? runMin * (1 - Pd) : 0;
      dPerf = (dPerfMin / 60) * mp * rate;
      timeRs = dAvail + dPerf;
      runT += runMin;
      idleCosted += dIdle; if (est) estMin += dIdle + sp;
      // the period's UPPH only from days with both man-hours and a target (pieces of a day without them inflated Ach UPPH)
      if (dMh > 0 && dTarget > 0) { mh += dMh; target += dTarget; made += qty; hrsT += hours; }
    }
    availRs += dAvail; perfRs += dPerf; idleMin += dIdle; speedMin += sp; perfMin += dPerfMin;
    if (dIdle || sp || rework || qty) days.push({ date: d.date, mp: mp == null ? null : mp, est, std: est && std > 0, hours, mh: dMh, target: dTarget ? Math.round(dTarget) : null, tgtUpph, achUpph, timeRs,
      idleMin: dIdle, availRs: dAvail, speedMin: sp, perfRs: dPerf, perfMin: dPerfMin, rework, qty });
  }
  const tgtUpph = mh > 0 && target > 0 ? target / mh : null, achUpph = mh > 0 ? made / mh : null;
  // 26-12-2026: mpEff = the manpower the UPPH of the period stands on (man-hours ÷ hours of the same days) — with the Morning
  // entry it is the days' head counts weighted by their hours; with the standard switched on it is the standard itself
  return { availRs, perfRs, idleMin, speedMin, perfMin, noMpMin, estMin, idleCosted, avgMp, days, mh, target: Math.round(target), made, tgtUpph, achUpph, runMin: runT,
    mpEff: hrsT > 0 && mh > 0 ? mh / hrsT : (avgMp ?? null) };
}

/** the whole page: lines, total, idle ₹ by department and by reason */
export function lossCost(R, ids0, { setups = {}, hpr = {}, cost = null } = {}) {
  const ids = (ids0 || []).map(String);
  const rw = reworkRate(cost), rate = Number(hpr.rate ?? 65);
  const depts = new Map(), reasons = new Map();
  const slow = new Map(), defects = new Map(), stages = new Map();
  const stageDef = new Map();   // 01-12-2026: stage → defect → pieces (the bifurcation tree)   // 30-11-2026: who and why of the performance and the quality loss too
  const lines = ids.map((l) => {
    const A = availDash(R, [l]), P = perfDash(R, [l]);
    const T = lineTimeRs(R, l, setups, hpr, frozenOf(cost, l), stdMpOf(cost, l));
    const rework = num(P.total.rework), stdSec = P.total.std > 0 ? P.total.std : null;
    const qualRs = rework * rw;
    const lostPcs = stdSec ? Math.round(((T.idleMin + T.speedMin) * 60) / stdSec) : null;
    // the ₹ of an idle minute of this line on average (the written reasons: their minutes × this)
    const perMin = T.idleCosted > 0 ? T.availRs / T.idleCosted : 0;
    for (const d of A.depts) { const o = depts.get(d.name) || { name: d.name, min: 0, rs: 0 }; o.min += d.min; o.rs += d.min * perMin; depts.set(d.name, o); }
    for (const r of A.reasons) { const o = reasons.get(r.name) || { name: r.name, dept: r.dept, min: 0, rs: 0 }; o.min += r.min; o.rs += r.min * perMin; for (const [d, v] of r.deptBy || [[r.dept, r.min]]) addDept(o, d, v); reasons.set(r.name, o); }
    const nw = Math.max(0, (A.total.idle || 0) - (A.total.written || 0));
    if (nw > 0) { const o = depts.get('Not written') || { name: 'Not written', min: 0, rs: 0 }; o.min += nw; o.rs += nw * perMin; depts.set('Not written', o); }
    // performance: the models that ran slower than their standard cycle — their lost minutes at the line's ₹ per speed-loss minute
    const perMinP = T.speedMin > 0 && T.perfRs > 0 ? T.perfRs / T.speedMin : 0;   // a line that made up time has no performance ₹ to share
    for (const m of P.slow || []) { const k = `${m.model}|${l}`; const x = slow.get(k) || { name: m.model, line: l, company: m.company || '', min: 0, rs: 0 }; x.min += m.lostMin || 0; x.rs += (m.lostMin || 0) * perMinP; slow.set(k, x); }
    // quality: the reworked pieces by defect and by stage (as entered on the Quality entry)
    for (const d of R?.days || []) for (const r of d.byLine?.[l]?.rows || []) {
      if (r.future || r.closed) continue;
      const e = r.e || normEntry(r.entry);
      for (const x of e.rework || []) {   // 02-12-2026: rework only (rejected left out, as asked)
        const q = Number(x.qty) || 0; if (!q) continue;
        const dn = x.reason || 'Not given', sn = x.station || 'Not given';
        const a = defects.get(dn) || { name: dn, qty: 0, rs: 0 }; a.qty += q; a.rs += q * rw; defects.set(dn, a);
        const b = stages.get(sn) || { name: sn, qty: 0, rs: 0 }; b.qty += q; b.rs += q * rw; stages.set(sn, b);
        const sd = stageDef.get(sn) || new Map(); sd.set(dn, (sd.get(dn) || 0) + q); stageDef.set(sn, sd);
      }
    }
    const o = oleSum((R?.days || []).map((d) => d.byLine?.[l]?.total));   // 30-11-2026: the line's OLE and its three factors of the period
    const days = T.days.map((d) => ({ ...d, qualRs: d.rework * rw, lossRs: d.availRs + d.perfRs + d.rework * rw }));
    return { line: l, ...T, days, rework, stdSec, qualRs, lossRs: T.availRs + T.perfRs + qualRs, lostPcs, qty: P.total.qty || 0, A: o.A ?? null, P: o.P ?? null, Q: o.Q ?? null, ole: o.ole ?? null };
  });
  const O = oleSum((R?.days || []).flatMap((d) => ids.map((l) => d.byLine?.[l]?.total)));
  const sum = (k) => lines.reduce((a, x) => a + (x[k] || 0), 0);
  const anyPcs = lines.some((x) => x.lostPcs != null);
  const tMh = sum('mh'), tTarget = sum('target'), tMade = sum('made');   // the same days as each line's UPPH
  const total = { mh: tMh, target: tTarget, tgtUpph: tMh > 0 && tTarget > 0 ? tTarget / tMh : null, achUpph: tMh > 0 ? tMade / tMh : null, availRs: sum('availRs'), perfRs: sum('perfRs'), qualRs: sum('qualRs'), lossRs: sum('lossRs'), idleMin: sum('idleMin'), speedMin: sum('speedMin'),
    rework: sum('rework'), perfMin: sum('perfMin'), noMpMin: sum('noMpMin'), estMin: sum('estMin'), lostPcs: anyPcs ? sum('lostPcs') : null, qty: sum('qty'), A: O.A ?? null, P: O.P ?? null, Q: O.Q ?? null, ole: O.ole ?? null };
  const tree = lossTree({ total, depts: [...depts.values()], reasons: [...reasons.values()], slow: [...slow.values()], stageDef, rw });
  return { lines, total, rate, reworkRs: rw, frozen: frozenMp(cost), stdMp: Object.fromEntries(ids.map((l) => [l, stdMpOf(cost, l)])), tree, otFrom: hpr.otFrom ?? '18:00', otX: Number(hpr.otX ?? 2),
    slow: [...slow.values()].sort((a, b) => b.rs - a.rs || b.min - a.min), defects: [...defects.values()].sort((a, b) => b.qty - a.qty), stages: [...stages.values()].sort((a, b) => b.qty - a.qty),
    depts: [...depts.values()].sort((a, b) => b.rs - a.rs || b.min - a.min), reasons: [...reasons.values()].sort((a, b) => b.rs - a.rs || b.min - a.min) };
}

/** ₹ in the Indian way: ₹ 1,23,456 — lakhs / crores short for a KPI card */
export const rs = (v) => { if (v == null || !Number.isFinite(v)) return '—'; const r = Math.round(v); return `${r < 0 ? '−' : ''}₹ ${Math.abs(r).toLocaleString('en-IN')}`; };   // 01-12-2026: a gain as "−₹ 1,234"
export const rsShort = (v) => { if (v == null || !Number.isFinite(v)) return '—'; const a = Math.abs(v), m = v < 0 ? '−' : ''; return a >= 1e7 ? `${m}₹ ${(a / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `${m}₹ ${(a / 1e5).toFixed(2)} L` : rs(v); };

/**
 * 01-12-2026: UPPH and the UPPH-gap loss of a line so far today (Live lines) — the same formula as the Loss in ₹ page.
 *   made / target: pieces and target pieces of the shift hours so far · hours: the hours worked so far (lunch / breaks out)
 * → { mh, tgtUpph, achUpph, tgtUph, achUph, lossRs } | null
 */
export function upphNow({ made, target, hours, mp, rate = 65 }) {
  if (!(mp > 0) || !(hours > 0)) return null;
  const mh = mp * hours;
  const gap = target > 0 ? Math.max(0, 1 - made / target) : 0;
  return { mh, tgtUpph: target > 0 ? target / mh : null, achUpph: made / mh, tgtUph: target > 0 ? target / hours : null, achUph: made / hours, lossRs: target > 0 ? mh * gap * rate : null };
}

/**
 * 01-12-2026: the loss bifurcated — every level adds up to the one above it:
 *   Total → Availability / Performance / Quality → department / model / stage → reason / defect.
 * The ₹ of a level is shared among its rows by their minutes (pieces for quality); what the entries do not explain is its
 * own row ("Not written", "Other slow running", "Not entered"), so nothing is lost and nothing is counted twice.
 * → [{ key, name, rs, qty, unit, rows: [{ name, qty, rs, rows: [{ name, qty, rs }] }] }]
 */
export function lossTree({ total, depts = [], reasons = [], slow = [], stageDef = new Map(), rw = DEFAULT_REWORK_RS }) {
  const share = (rows, parentRs) => { const sum = rows.reduce((a, r) => a + r.qty, 0); return rows.map((r) => ({ ...r, rs: sum > 0 ? (parentRs * r.qty) / sum : 0 })).sort((a, b) => b.rs - a.rs || b.qty - a.qty); };
  // Availability: department → its reasons
  const dRows = depts.filter((d) => d.min > 0).map((d) => {
    const own = reasons.filter((r) => r.min > 0 && (r.dept || '') === d.name).map((r) => ({ name: r.name, qty: r.min }));
    const rest = d.min - own.reduce((a, r) => a + r.qty, 0);
    if (rest > 0.5 && own.length) own.push({ name: 'Other / not written', qty: rest });
    return { name: d.name, qty: d.min, kids: own };
  });
  const idleSum = dRows.reduce((a, r) => a + r.qty, 0);
  if ((total.idleMin || 0) - idleSum > 0.5) dRows.push({ name: 'Not written', qty: total.idleMin - idleSum, kids: [] });
  const A = share(dRows, total.availRs || 0).map((d) => ({ name: d.name, qty: d.qty, rs: d.rs, rows: share(d.kids, d.rs) }));
  // Performance (01-12-2026): the ₹ lost while running, as line minutes — shared among the slow models by their minutes
  // below their standard cycle (the rest: "Other slow running"); a period that made up time (minus) has no rows
  const pRs = total.perfRs || 0, pMin = total.perfMin ?? 0;
  const mRows = slow.filter((m) => m.min > 0).map((m) => ({ name: m.line ? `${m.name} · L${m.line}` : m.name, qty: m.min }));
  const mSum = mRows.reduce((a, r) => a + r.qty, 0);
  if ((total.speedMin || 0) - mSum > 0.5) mRows.push({ name: 'Other slow running', qty: total.speedMin - mSum });
  if (!mRows.length) mRows.push({ name: 'Short of the target while running (no slow model found)', qty: 1 });
  const qSum = mRows.reduce((a, r) => a + r.qty, 0);
  const P = pRs > 0 ? mRows.map((r) => ({ name: r.name, qty: (pMin * r.qty) / qSum, rs: (pRs * r.qty) / qSum, rows: [] })).sort((a, b) => b.rs - a.rs) : [];
  // Quality: stage → defect
  const sRows = [...stageDef.entries()].map(([name, defs]) => ({ name, qty: [...defs.values()].reduce((a, b) => a + b, 0), kids: [...defs.entries()].map(([dn, q]) => ({ name: dn, qty: q })) }));
  const sSum = sRows.reduce((a, r) => a + r.qty, 0);
  if ((total.rework || 0) - sSum > 0) sRows.push({ name: 'Not entered with a stage', qty: total.rework - sSum, kids: [] });
  const Q = share(sRows, total.qualRs || 0).map((d) => ({ name: d.name, qty: d.qty, rs: d.rs, rows: share(d.kids, d.rs) }));
  return [
    { key: 'A', name: 'Availability · idle time', rs: total.availRs || 0, qty: total.idleMin || 0, unit: 'min', rows: A },
    { key: 'P', name: pRs >= 0 ? 'Performance · lost while running' : 'Performance · ran faster than the target (gain)', rs: pRs, qty: pMin, unit: 'min', rows: P },
    { key: 'Q', name: 'Quality · rework', rs: total.qualRs || 0, qty: total.rework || 0, unit: 'qty', rows: Q },
  ];
}
