/**
 * The 38 KPIs worked out (05-12-2026) — pure functions, no screen (tests: tests/kpicalc.test.mjs).
 *   buildKpiContext()  gathers the numbers of a period and its lines: the OLE result of the period (utils/ole.js oleRange),
 *                      the scans per model / hour, the entries of the lines (losses, quality, RCA, Morning entry, KPI entry),
 *                      the Assembly Plan, the KPI entries and masters (KPI setup)
 *   computeKpis()      every KPI's value (null = no data yet) with a short detail line and, for a Pareto, its top rows
 */
import { pmRow } from './mnt';
import { KPIS } from './kpiCatalog';
import { labourCost } from './labourCost';
import { companyName } from './company';
import { lineDayMh } from './otScan';
import { normModel } from './modelAlias';
import { taktRows, taktTotal } from './taktBoard';
import { peCycles } from './peCycle';
import { masterFor, masterAnyFor } from './targetMethods';
import { scheduleTwoWays } from './prodBoard';   // 26-12-2026: one matching of plan names and line names
import { deptOfRow } from './deptRules';
import { isPerfLoss, issuesOf, needsRca } from './ole';
import { rcaRows, rcaTotals } from './rcaDash';
import { uphDay } from './lossCost';   // 26-12-2026: UPH as the UPH page (one rule)

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pct = (a, b) => (b > 0 ? (a / b) * 100 : null);
const hm = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const inRange = (d, start, end) => d >= start && d <= end;
const top = (map, n = 5) => [...map.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.qty - a.qty).slice(0, n);

/** minutes from a to b on one day (b before a = past midnight) */
export function spanMin(a, b) {
  const x = hm(a), y = hm(b);
  if (x == null || y == null) return null;
  return y >= x ? y - x : y + 1440 - x;
}

/** the shift of a clock hour (its middle minute) from the shift list; '' = no shift covers it */
export function shiftOfHour(hour, shifts) {
  const t = hour * 60 + 30;
  for (const s of shifts || []) {
    const a = hm(s.start), b = hm(s.end);
    if (a == null || b == null) continue;
    if (a < b ? t >= a && t < b : t >= a || t < b) return s.code;
  }
  return '';
}

/** how many times a PM task falls due from `from` every `freq` days within [start, end] */
export function pmDue(from, freq, start, end) {
  const f = Number(freq);
  if (!(f > 0)) return 0;
  const day = (s) => Math.floor(Date.parse(`${s}T00:00:00Z`) / 86400000);
  const s0 = day(start), e0 = day(end), f0 = from ? day(from) : s0;
  if (![s0, e0, f0].every(Number.isFinite) || e0 < s0) return 0;
  const first = f0 >= s0 ? f0 : f0 + Math.ceil((s0 - f0) / f) * f;
  return first > e0 ? 0 : Math.floor((e0 - first) / f) + 1;
}

/**
 * The numbers of one period and its lines.
 * R: oleRange of the lines shown · lines: all_lines rows (dhm, models) · ent: ole.php GET (entries, rca, setup, kpi) ·
 * recs: {collection: rows} · setup: KPI setup · plans: {date: Assembly Plan} · cost: ole cost (rework ₹, mp) · rate: ₹ per man-hour
 */
export function buildKpiContext({ R = null, lines = [], ent = {}, ids = [], start, end, recs = {}, setup = {}, plans = {}, cost = null, rate = 65, reworkRs = 55, stdMp = {}, scan = null, trace = null, hvir = null, skillMx = null, otFrom = '18:00' } = {}) {
  const T = R?.total || {};
  const want = new Set(ids.map(String));
  const masters = setup?.masters || {};
  const rows = (c) => (recs[c] || []).filter((r) => want.has(String(r.line)) && inRange(String(r.date || ''), start, end));
  // scans: pieces per model, per day · line · model, per shift
  const byModel = new Map(), byDLM = new Map(), byShift = new Map();
  const shifts = masters.shifts || [];
  for (const l of lines || []) {
    if (!want.has(String(l.line))) continue;
    const names = Object.fromEntries((l.models || []).map((m) => [m.mmId, m.model]));
    const cos = Object.fromEntries((l.models || []).map((m) => [m.mmId, companyName(m.company || l.mmCo?.[m.mmId])]));
    for (const r of l.dhm || []) {
      const [d, h, m, q] = r;
      if (!inRange(d, start, end) || !(q > 0)) continue;
      const name = names[m] || String(m), k = normModel(name);
      const o = byModel.get(k) || { model: name, qty: 0, company: cos[m] || '' }; o.qty += q; if (!o.company && cos[m]) o.company = cos[m]; byModel.set(k, o);
      const dk = `${d}|${l.line}|${k}`; byDLM.set(dk, (byDLM.get(dk) || 0) + q);
      const sh = shifts.length ? shiftOfHour(h, shifts) || (h < 12 ? 'Before shift' : 'After shift') : 'Day';
      byShift.set(sh, (byShift.get(sh) || 0) + q);
    }
  }
  // hours with a target
  const hours = [];
  for (const day of R?.days || []) for (const l of Object.keys(day.byLine || {})) {
    if (!want.has(String(l))) continue;
    for (const r of day.byLine[l]?.rows || []) { const hp = num(r.planQty);   /* 16-12-2026: run-time target */ if (!r.extra && !r.future && !r.closed && !(num(r.freeQty) > 0) && hp > 0) hours.push({ qty: num(r.qty), plan: hp, line: String(l), date: day.date }); }   // 08-12-2026: the hour's shift plan (as the HPR)
  }
  // 09-12-2026: available minutes, qty and target per line
  const perLine = {};
  let uphH = 0, uphT = 0, uphQ = 0;   // 26-12-2026: KPI 6 UPH as the UPH page (planned hours, the day's target over them)
  for (const day of R?.days || []) for (const [l, L] of Object.entries(day.byLine || {})) {
    if (!want.has(String(l)) || !L?.total) continue;
    const t = L.total, o = perLine[l] || (perLine[l] = { plannedMin: 0, qty: 0, plan: 0 });
    o.plannedMin += num(t.plannedMin); o.qty += num(t.qty); o.plan += num(t.planQty);   // 16-12-2026: run-time target
    const U = uphDay(L);
    if (U.ok) { uphH += U.hours; uphT += U.target; uphQ += U.qty; }
  }
  // Assembly Plan model-wise against the scans
  let planSum = 0, planMet = 0, planDays = 0;
  const asm = new Map();   // 'date|line' → qty of its Assembly Plan
  for (const [d, p] of Object.entries(plans || {})) {
    if (!inRange(d, start, end) || !p) continue;
    let any = false;
    for (const r of p.rows || []) {
      if (!want.has(String(r.line))) continue;
      const pl = num(r.plan); if (!(pl > 0)) continue;
      any = true; planSum += pl; const k = `${d}|${r.line}`; asm.set(k, (asm.get(k) || 0) + pl);
    }
    if (any) planDays += 1;
  }
  // 31-12-2026: KPI 1's plan line-day by line-day — the Assembly Plan of that line and day, else its hour plan (as the KPI's own text says).
  // The pieces of a day without an uploaded plan stood against no plan: December showed 93.7 %, with 05-12 and 16-12 counted it is 88 %
  let tvaPlan = 0; const noPlan = new Set(), ran = new Set();
  for (const day of R?.days || []) for (const [l, L] of Object.entries(day.byLine || {})) {
    if (!want.has(String(l)) || !L?.total) continue;
    const k = `${day.date}|${l}`, a = asm.get(k) || 0; ran.add(k);
    if (a > 0) tvaPlan += a;
    else if (num(L.total.qty) > 0 || num(L.total.planQty) > 0) { tvaPlan += num(L.total.planQty); noPlan.add(day.date); }
  }
  for (const [k, a] of asm) if (!ran.has(k)) tvaPlan += a;   // planned, and the line did not run
  // 26-12-2026: the plan's names are the SAP ones ("WT70C3000RR/TL"), the line scans its own ("WT70C3000RR") — only equal names counted
  // here, so the card said 21.8 % while the Schedule adherence page (SAP code → Model master → similar name) said another number.
  // Now the card takes that page's matching.
  try { planMet = scheduleTwoWays({ plans, lines, ids: [...want], start, end, masterOf: masterAnyFor }).total.met; } catch { planMet = 0; }
  // the entries of the lines: losses, defects, RCA, morning manpower, KPI entry OT
  const lossBy = new Map(), defBy = new Map(), stBy = new Map(), mdBy = new Map(), rejBy = new Map();
  const mntLoss = [];
  let disRw = 0;   // 15-12-2026: pieces of the rework rows dismantled (the rest passed after rework)
  for (const [k, e] of Object.entries(ent?.entries || {})) {
    const [d, ln] = k.split('|');
    if (!inRange(d, start, end) || !want.has(ln)) continue;
    for (const r of e.losses || []) { if (r?.type === 'perf' || isPerfLoss(r)) continue;   /* 30-12-2026: the reasons add up to Loss Minutes — a model change is a performance loss, not idle time */ const o = lossBy.get(r.reason || 'Not written') || { qty: 0, dept: r.dept || '' }; o.qty += num(r.min); lossBy.set(r.reason || 'Not written', o); }
    // 15-12-2026 (plant: "breakdown jo maintenance ke department me line 1, 2 ke log ja rahe hain woh show hon"): every idle
    // loss written against the Maintenance department is a breakdown of that line and hour
    const hr = k.split('|')[2];
    for (const r of [...(e.losses || []), ...(e.stops || [])]) if (num(r.min) > 0 && /^maint/i.test(deptOfRow(r, 'loss'))) mntLoss.push({ date: d, line: ln, hour: Number(hr), reason: r.reason || 'Not written', model: r.model || '', min: num(r.min), dept: deptOfRow(r, 'loss') });
    for (const kind of ['rejects', 'rework']) for (const r of e[kind] || []) {
      const q = num(r.qty); if (!(q > 0)) continue;
      const add = (m, key) => { const o = m.get(key) || { qty: 0 }; o.qty += q; m.set(key, o); };
      add(defBy, r.reason || 'Not written'); add(stBy, r.station || 'No station'); add(mdBy, r.model || 'No model');
      if (kind === 'rejects') add(rejBy, normModel(r.model || ''));
      if (kind === 'rework') disRw += Math.min(q, num(r.dismantle));
    }
  }
  // 15-12-2026 (plant: "RCA to hum fill kara rahe, daily CAPA bhi hai"): the RCA register and the Daily CAPA sheet write
  // the same records, keyed date|line|kind|reason — the date and line come from the key when the record has none
  // 31-12-2026: closed ÷ NEEDED (every idle reason and defect of a line and day that needs an RCA), as the RCA dashboard — it was closed ÷
  // the records that exist: 1 of 1 = 100 % on a day whose dashboard says 1 of 55
  let rcaN = 0, rcaClosed = 0;
  if (R?.days?.length) {
    const RT = rcaTotals(rcaRows(issuesOf(R.days).filter((i) => want.has(String(i.line)) && inRange(i.date, start, end) && needsRca(i)), ent?.rca || {}, end));
    rcaN = RT.n; rcaClosed = RT.closed;
  } else for (const [key, r] of Object.entries(ent?.rca || {})) {
    if (!r) continue;
    const [kd, kl] = String(key).split('|');
    const d = String(r.date || kd || ''), l = String(r.line ?? kl ?? '');
    if (!inRange(d, start, end) || !want.has(l)) continue;
    rcaN += 1; if (r.status === 'closed' || /close/i.test(String(r.status || ''))) rcaClosed += 1;
  }
  // manpower of the Morning entry (fallback for the man-hours): manpower × planned hours of that line-day
  // man-hours line-day by line-day: the manpower entry of that line-day, else the Morning entry manpower × planned hours
  const mhEntry = new Map();
  for (const r of rows('manpower')) { const k = `${r.date}|${r.line}`; mhEntry.set(k, (mhEntry.get(k) || 0) + num(r.normalHrs) + num(r.otHrs)); }
  let mhMorning = 0, mhMixed = 0, lossRs = 0;
  for (const day of R?.days || []) for (const l of Object.keys(day.byLine || {})) {
    if (!want.has(String(l))) continue;
    const t = day.byLine[l]?.total || {};
    const mp = num(ent?.setup?.[`${day.date}|${l}`]?.mp) || num(stdMp[l]);
    const m0 = (mp * num(t.plannedMin)) / 60;
    mhMorning += m0;
    mhMixed += mhEntry.get(`${day.date}|${l}`) > 0 ? mhEntry.get(`${day.date}|${l}`) : m0;
    lossRs += (num(t.lossMin) / 60) * mp * rate;
  }
  // 09-12-2026 (plant: "KPI ke liye Morning entry se bhi data mil jayega"): the Morning entry of every line-day that ran —
  // manpower at open against the line's std manpower, and the shift it entered: man-hours before / after the OT time
  // (HPR setting, 18:00), lunch and breaks out
  let mPresent = 0, mStd = 0, mDays = 0, mNormal = 0, mOt = 0, mStdDays = 0, mShort = 0;
  for (const day of R?.days || []) for (const l of Object.keys(day.byLine || {})) {
    if (!want.has(String(l)) || !(num(day.byLine[l]?.total?.qty) > 0)) continue;
    const su = ent?.setup?.[`${day.date}|${l}`];
    if (num(su?.mp) > 0) { mDays += 1; mPresent += num(su.mp); mStd += num(stdMp[l]); mShort += Math.max(0, num(stdMp[l]) - num(su.mp)); }   // mShort (31-12-2026): the shortage of each line-day, as the Absenteeism page
    // 15-12-2026 (plant: "actual scan se data lena hai"): the day ends at the line's last scan (OT = OT time → last scan)
    // 31-12-2026: the OT hours the shift rules pay, as the OT page and the labour cost; a line without a Morning entry: std manpower
    const er = num(su?.mp) > 0 ? [] : rows('manpower').filter((r) => String(r.date) === day.date && String(r.line) === String(l) && num(r.normalHrs) + num(r.otHrs) > 0);
    if (er.length) { for (const r of er) { mNormal += num(r.normalHrs); mOt += num(r.otHrs); } continue; }   // its manpower entry has the hours
    const m = lineDayMh(su, day.byLine[l], stdMp[l], otFrom);
    if (m) { mNormal += m.normalMh; mOt += m.otMh; if (m.src !== 'Morning entry') mStdDays += 1; }
  }
  const morning = { days: mDays, present: mPresent, std: mStd, normalMh: mNormal, otMh: mOt, otFrom, stdDays: mStdDays, short: mShort };
  let otEntry = 0;
  for (const r of Object.values(ent?.kpi || {})) if (inRange(String(r.date || ''), start, end) && want.has(String(r.line))) otEntry += num(r.otPlan) + num(r.otUnplan);
  // 14-12-2026: labour cost / unit as the Labour cost tab works it out (entry wages, else man-hours × wage rates; Morning entry, else std manpower)
  let lab = null;
  try { lab = labourCost({ days: R?.days || [], ids, setup: ent?.setup || {}, manpower: rows('manpower'), wages: masters.wages || [], stdMp, otFrom }); } catch { lab = null; }
  return {
    lab,
    skillMx: skillMx && skillMx.pct != null ? skillMx : null,   // 14-12-2026: KPI Skill compliance from the skill matrix when there is no deployment entry
    hv: hvir && hvir.n > 0 ? hvir : null,   // 14-12-2026: KPI 21 from the HVIR tester's tests (api/hvir.php summary)
    sc: mergeScanChecks(scan, want),
    tr: trace && typeof trace === 'object' ? trace : null,   // 08-12-2026: KPI Sr 18–22 from the MES station scans (api/trace.php ?kpi)
    start, end, ids: [...want], masters,
    qty: num(T.qty), freeQty: num(T.freeQty), planQty: num(T.planQty),
    // 08-12-2026: the HPR's target (shift plan; idle minutes not taken out) — Target vs Actual without an Assembly plan
    shiftPlan: num(T.planQty),   // 16-12-2026: run-time target
    plannedMin: num(T.plannedMin), actualMin: num(T.actualMin), lossMin: num(T.lossMin),
    uphH, uphT, uphQ,
    stdSec: num(T.stdSec), rejects: num(T.rejects), rework: num(T.rework), ole: T.ole ?? null, A: T.A ?? null, P: T.P ?? null, Q: T.Q ?? null,
    hours, byModel, byShift, planSum, planMet, planDays, tvaPlan, tvaNoPlan: [...noPlan].sort(), perLine,
    // 12-12-2026: takt = the Model master's standard cycle, line × model
    // 26-12-2026 (plant: "cycle time sab jagah same ho"): the actual cycle of Plant Efficiency (utils/peCycle) when the OLE rows are here
    takt: taktRows({ lines, ids: [...want], start, end, stdOf: (m, d) => { try { return masterFor(m, d)?.cycle ?? null; } catch { return null; } }, pe: R?.days ? peCycles(R, [...want]) : null }),
    scanLines: lines,
    lossBy, defBy, stBy, mdBy, rejBy, rcaN, rcaClosed, lossRs, disRw,
    reworkRs, mhMorning, mhMixed, mhEntryDays: mhEntry.size, otEntry, morning, mntLoss,
    rec: Object.fromEntries(['manpower', 'deploy', 'stationct', 'trace', 'childpart', 'tests', 'fpa', 'breakdown', 'pm', 'spares', 'sapord', 'scrap', 'fg'].map((c) => [c, rows(c)])),
    allPm: recs.pm || [],
    allSpares: (recs.spares || []).filter((r) => String(r.date || '') <= end),
  };
}

/**
 * 05-12-2026: the scan checks of the lines shown (api/scan_checks.php, one answer per line) put together:
 * good scans, serials, serials linked to their carton, scans refused by kind / message / model, the last refused scans.
 */
export function mergeScanChecks(list, want = null) {
  const ok = (list || []).filter((r) => r && r.ok && (!want || want.has(String(r.line))));
  if (!ok.length) return null;
  const cats = {}, msgs = new Map(), models = new Map();
  let n = 0, serials = 0, linked = 0, refused = 0;
  const recent = [];
  for (const r of ok) {
    n += num(r.scans?.n); serials += num(r.scans?.serials); linked += num(r.scans?.linked); refused += num(r.refused);
    for (const [k, v] of Object.entries(r.cats || {})) cats[k] = (cats[k] || 0) + num(v);
    for (const m of r.messages || []) { const o = msgs.get(m.msg) || { name: m.msg, cat: m.cat, qty: 0 }; o.qty += num(m.n); msgs.set(m.msg, o); }
    for (const m of r.models || []) { const o = models.get(m.model) || { name: m.model, qty: 0 }; o.qty += num(m.n); models.set(m.model, o); }
    for (const x of r.recent || []) recent.push({ ...x, line: String(r.line) });
  }
  recent.sort((a, b) => String(b.t).localeCompare(String(a.t)));
  return { n, serials, linked, refused, cats, catNames: ok[0].catNames || {}, lines: ok.map((r) => String(r.line)),
    messages: [...msgs.values()].sort((a, b) => b.qty - a.qty), models: [...models.values()].sort((a, b) => b.qty - a.qty).slice(0, 8), recent: recent.slice(0, 300) };
}

/** first-time pass % of the tests of some kinds: each serial's first try of each test (by date, then time saved) */
export function firstPass(tests, kinds) {
  const first = new Map();
  for (const t of [...tests].sort((a, b) => `${a.date}${a.at || ''}`.localeCompare(`${b.date}${b.at || ''}`))) {
    if (!kinds.includes(t.test) || t.attempt === 'Retest') continue;
    const k = `${t.serial}|${t.test}`;
    if (!first.has(k)) first.set(k, t.result === 'Pass');
  }
  const n = first.size, ok = [...first.values()].filter(Boolean).length;
  return { n, ok, value: pct(ok, n) };
}

const fmtN = (v) => Math.round(v).toLocaleString('en-IN');

/**
 * 01-01-2027 (plant: "takt bhi master wala hi CT hai"): the takt of a line = the Model master's cycle time of the models it
 * made, qty-weighted (line null: of all the lines). Not the available time ÷ the plan, and no takt typed by hand.
 */
export function taktOfMaster(X, line = null) {
  let q = 0, s = 0;
  for (const r of X?.takt || []) {
    if (!(num(r.std) > 0) || !(num(r.qty) > 0) || (line != null && String(r.line) !== String(line))) continue;
    q += num(r.qty); s += num(r.qty) * num(r.std);
  }
  return q > 0 ? s / q : null;
}

/**
 * 09-12-2026 (plant: "Line 2 ka station master, MP mapping"): Takt vs cycle from the station master when there is no time
 * study — a station's cycle = its std time ÷ its MPs (two MPs doing the same work halve it); the bottleneck = the slowest
 * station of the line; takt = the Model master's cycle time (taktOfMaster). The worst line is shown.
 */
export function taktFromStations(X) {
  const ms = (X?.masters?.stations || []).filter((s) => num(s.stdSec) > 0);
  if (!ms.length) return null;
  const eff = (s) => num(s.stdSec) / Math.max(1, num(s.stdMan) || 1);
  let best = null;
  for (const l of Object.keys(X.perLine || {})) {
    const mine = ms.filter((s) => String(s.line || '') === String(l) || !s.line);
    if (!mine.length) continue;
    const slow = mine.reduce((a, s) => (eff(s) > eff(a) ? s : a), mine[0]);
    const tk = taktOfMaster(X, l);
    if (!(tk > 0)) continue;
    const v = pct(eff(slow), tk);
    if (!best || v > best.value) {
      best = { value: v, detail: `Line ${l}: bottleneck ${slow.code} ${slow.name} ${eff(slow).toFixed(1)} s${num(slow.stdMan) > 1 ? ` (${num(slow.stdSec)} s ÷ ${num(slow.stdMan)} MPs)` : ''} vs takt ${tk.toFixed(2)} s (Model master) · station master`,
        top: mine.map((s) => ({ name: `${s.code} ${s.name}`, qty: Math.round(eff(s) * 10) / 10 })).sort((a, b) => b.qty - a.qty).slice(0, 8) };
    }
  }
  return best;
}

/** every KPI: { value, detail, top? } (value null = no data for it yet) */
export function computeKpis(X) {
  const o = {};
  const R = X.rec;
  const sum = (a, k) => a.reduce((s, r) => s + num(r[k]), 0);
  // Production
  const plan = X.planSum > 0 ? (X.tvaPlan > 0 ? X.tvaPlan : X.planSum) : (X.shiftPlan ?? X.planQty), noP = X.planSum > 0 ? (X.tvaNoPlan || []).length : 0;
  // 08-12-2026: against the hour plan, the pieces made before 09:00 (no target) are left out
  const tq = X.qty;   // 08-12-2026: the 08–09 pieces count too
  o.tva = { value: pct(tq, plan), detail: plan > 0 ? `${fmtN(tq)} made of ${fmtN(plan)} (${X.planSum > 0 ? `Assembly Plan${noP ? `; hour plan on ${noP} day${noP === 1 ? '' : 's'} without one` : ''}` : 'hour plan'})` : 'No plan for this period' };
  const hit = X.hours.filter((h) => h.qty >= h.plan).length;
  // 15-12-2026 (plant: "hourly production me 64% kyun aa raha hai"): line by line, so the line that pulls it down shows
  const byLn = new Map(); for (const h of X.hours) { const o = byLn.get(h.line) || { n: 0, hit: 0 }; o.n += 1; if (h.qty >= h.plan) o.hit += 1; byLn.set(h.line, o); }
  const lnTxt = [...byLn.entries()].sort((a, b) => Number(a[0]) - Number(b[0])).map(([l, o]) => `L${l} ${Math.round((o.hit / o.n) * 100)}%`).join(' · ');
  o.hourly = { value: pct(hit, X.hours.length), detail: X.hours.length ? `${hit} of ${X.hours.length} hours made their target (100 % of the hour plan)${byLn.size > 1 ? ` · ${lnTxt}` : ''}` : 'No hour with a target', byLine: Object.fromEntries(byLn) };
  const sh = [...X.byShift.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  o.shift = { value: X.qty || (sh.length ? sh.reduce((s, [, q]) => s + q, 0) : null), detail: sh.length ? sh.map(([k, q]) => `${k} ${fmtN(q)}`).join(' · ') : 'No qty', top: sh.map(([name, qty]) => ({ name, qty })) };
  const md = [...X.byModel.values()].sort((a, b) => b.qty - a.qty);
  // 15-12-2026 (plant: "model wise me yeh dikha do kis company ke kitne model ban gaye"): company → models made · pieces
  const byCo = new Map(); for (const m of md) { const c = m.company || 'Other'; const x = byCo.get(c) || { name: c, models: 0, qty: 0 }; x.models += 1; x.qty += m.qty; byCo.set(c, x); }
  const cos = [...byCo.values()].sort((a, b) => b.qty - a.qty);
  o.modelwise = { value: md.length ? md.reduce((s, m) => s + m.qty, 0) : null, detail: md.length ? `${md.length} models · ${cos.map((c) => `${c.name} ${c.models} model${c.models > 1 ? 's' : ''} ${fmtN(c.qty)}`).join(' · ')}` : 'No qty', top: md.slice(0, 8).map((m) => ({ name: m.model, qty: m.qty })), companies: cos, models: md.length };
  o.lineeff = { value: pct(X.stdSec / 60, X.plannedMin), detail: X.plannedMin > 0 ? `std time ${fmtN(X.stdSec / 60)} min of ${fmtN(X.plannedMin)} min available` : 'No available time' };
  // 26-12-2026 (plant, 15-12: "UPH me jo UPH wala page hai woh dikha do"): the UPH of the UPH page — qty ÷ planned hours
  // (was qty ÷ running hours: 194 on the KPI page against 183 on the UPH page for the same line and day)
  const uH = X.uphH ?? 0;
  o.uph = { value: uH > 0 ? X.uphQ / uH : null, target: uH > 0 && X.uphT > 0 ? X.uphT / uH : null, detail: uH > 0 ? `${fmtN(X.uphQ)} qty in ${uH.toFixed(1)} planned h${X.uphT > 0 ? ` · target UPH ${(X.uphT / uH).toFixed(1)}` : ''}` : 'No planned hours with a target' };
  o.schedule = { value: pct(X.planMet, X.planSum), detail: X.planSum > 0 ? `${fmtN(X.planMet)} of ${fmtN(X.planSum)} planned qty made model-wise · ${X.planDays} plan day${X.planDays === 1 ? '' : 's'}` : 'No Assembly Plan for this period' };
  // Line performance
  const st = R.stationct.filter((r) => num(r.cycleSec) > 0);
  const TK = X.takt?.length ? taktTotal(X.takt) : null;
  const fs = X.takt?.length ? taktFromStations(X) : null;
  if (TK && TK.pct != null) {
    // 12-12-2026 (plant: "takt time hamara standard cycle time hai"): actual cycle vs the Model master's standard, qty-weighted
    o.takt = { value: TK.pct, detail: `actual ${TK.act.toFixed(2)} s vs takt ${TK.std.toFixed(2)} s (Std CT of the Model master, qty-weighted) · ${fmtN(TK.qty)} pcs${TK.noStdQty ? ` · ${fmtN(TK.noStdQty)} pcs of models without a master cycle not counted` : ''}`, rows: X.takt };
  } else if (st.length) {
    // 01-01-2027 (plant: "takt bhi master wala hi CT hai"): the takt = the Model master's cycle time of what the study's line
    // made; a takt typed in the time study no longer counts. The worst station (cycle ÷ takt of its line) is shown.
    const of = (r) => { const tk = taktOfMaster(X, r.line || null); return { r, tk, v: tk > 0 ? pct(num(r.cycleSec), tk) : null }; };
    const all = st.map(of), slow = all.reduce((a, x) => ((x.v ?? -1) > (a.v ?? -1) || (x.v == null && a.v == null && num(x.r.cycleSec) > num(a.r.cycleSec)) ? x : a), all[0]);
    o.takt = { value: slow.v, detail: `slowest station ${slow.r.station} ${num(slow.r.cycleSec)} s vs takt ${slow.tk ? `${slow.tk.toFixed(2)} s (Model master)` : '— (no master cycle time)'} · ${st.length} time studies`, top: st.slice(0, 8).map((r) => ({ name: r.station, qty: num(r.cycleSec) })) };
  } else if (fs) {
    o.takt = fs;
  } else {
    const cyc = X.qty > 0 ? (X.actualMin * 60) / X.qty : null, std = X.qty > 0 ? X.stdSec / X.qty : null;
    o.takt = { value: cyc && std ? pct(cyc, std) : null, detail: cyc && std ? `line cycle ${cyc.toFixed(2)} s vs takt ${std.toFixed(2)} s (Std CT of the Model master)` : 'No qty' };
  }
  if (X.takt?.length && !o.takt.rows) o.takt = { ...o.takt, rows: X.takt };   // the board shows the models even when none has a standard cycle yet
  o.lossmin = { value: X.qty || X.plannedMin ? X.lossMin : null, detail: X.lossBy.size ? `top: ${top(X.lossBy, 1)[0].name}` : 'No loss written', top: top(X.lossBy, 8) };
  o.lossrs = { value: X.qty || X.plannedMin ? X.lossRs : null, detail: `${fmtN(X.lossMin)} loss min × manpower × ₹ per man-hour` };
  o.ole = { value: X.ole != null ? X.ole * 100 : null, detail: X.A != null ? `A ${(X.A * 100).toFixed(1)}% · P ${X.P != null ? (X.P * 100).toFixed(1) : '—'}% · Q ${X.Q != null ? (X.Q * 100).toFixed(1) : '—'}%` : 'No data' };
  // Quality
  const fp = firstPass(R.tests, ['Function', 'HVIR', 'Leak', 'Performance']);
  const TR = X.tr;
  const trT = TR?.tests ? Object.values(TR.tests).reduce((a, t) => ({ ok: a.ok + num(t.ok), n: a.n + num(t.n) }), { ok: 0, n: 0 }) : { ok: 0, n: 0 };
  if (trT.n > 0) o.fpy = { value: pct(trT.ok, trT.n), detail: `${fmtN(trT.ok)} of ${fmtN(trT.n)} first tests OK at the MES stations (QC, HVIR, LQC, FT, visual, final inspection)` };
  else o.fpy = fp.n ? { value: fp.value, detail: `${fmtN(fp.ok)} of ${fmtN(fp.n)} first tests passed (test results)` }
    : { value: X.qty > 0 ? pct(Math.max(0, X.qty - X.rejects - X.rework), X.qty) : null, detail: X.qty > 0 ? `${fmtN(X.qty)} qty − ${fmtN(X.rework)} rework − ${fmtN(X.rejects)} rejected (no test results yet)` : 'No qty' };
  // 15-12-2026 (plant: "rejection ki jagah dismantle daal do, rework me pass aur dismantle dono dikhenge"): KPI 13 = pieces
  // dismantled (dismantle of the rework rows + old rejection rows) ÷ qty; Rework shows passed after rework and dismantled
  const dis = (X.disRw || 0) + X.rejects;
  o.rejpct = { value: X.qty > 0 ? pct(dis, X.qty) : null, detail: `${fmtN(dis)} dismantled of ${fmtN(X.qty)}`, dismantled: dis };
  o.rwkpct = { value: X.qty > 0 ? pct(X.rework, X.qty) : null, detail: `${fmtN(X.rework)} reworked of ${fmtN(X.qty)} → ${fmtN(Math.max(0, X.rework - (X.disRw || 0)))} passed · ${fmtN(X.disRw || 0)} dismantled`, passed: Math.max(0, X.rework - (X.disRw || 0)), dismantled: X.disRw || 0 };
  const defs = top(X.defBy, 8);
  o.defects = { value: X.qty || defs.length ? X.rejects + X.rework : null, detail: defs.length ? `${X.defBy.size} defects · top ${defs[0].name} ${fmtN(defs[0].qty)}` : 'No defect written', top: defs, stations: top(X.stBy, 5), models: top(X.mdBy, 5) };
  o.rca = { value: pct(X.rcaClosed, X.rcaN), detail: X.rcaN ? `${X.rcaClosed} of ${X.rcaN} RCAs closed · ${X.rcaN - X.rcaClosed} open (RCA entry + Daily CAPA)` : 'No RCA needed in this period' };
  const scrapV = sum(R.scrap, 'value');
  const cost = Object.fromEntries((X.masters.costs || []).map((c) => [normModel(c.model), num(c.material)]));
  const rejV = [...X.rejBy.entries()].reduce((s, [m, v]) => s + v.qty * (cost[m] || 0), 0);
  const rwV = X.rework * X.reworkRs;
  const scrapUsed = scrapV > 0 ? scrapV : rejV;
  // 15-12-2026 (plant: "COPQ me rework × 55 conversion cost itna hi show karna hai"): COPQ = rework qty × ₹ conversion cost
  void scrapUsed;
  o.copq = { value: X.qty || rwV ? rwV : null, detail: `${fmtN(X.rework)} rework × ₹ ${fmtN(X.reworkRs)} conversion cost` };
  // Testing & traceability
  const traced = new Set([...R.trace, ...R.tests].map((r) => String(r.serial || '')).filter(Boolean));
  const SC = X.sc;
  const opTxt = R.trace.length ? ` · ${fmtN(new Set(R.trace.map((r) => r.serial)).size)} serials with operator / station (entry)` : '';
  if (TR?.trace?.n > 0) {
    o.trace = { value: TR.trace.value, detail: `${fmtN(TR.trace.ok)} of ${fmtN(TR.trace.n)} packed machines carry all four sub-assembly QRs (Tub, Base, CT, CP) and every part scan${SC && SC.n > 0 ? ` · line scans: ${fmtN(SC.linked)} of ${fmtN(SC.n)} serial ↔ carton linked` : ''}` };
  } else if (SC && SC.n > 0) {
    o.trace = { value: pct(SC.linked, SC.n), detail: `${fmtN(SC.linked)} of ${fmtN(SC.n)} scans: serial ↔ carton linked, with model, customer, line, date and time · ${fmtN(SC.cats.dup || 0)} serials scanned twice were blocked${opTxt}` };
  } else {
    o.trace = { value: R.trace.length || R.tests.length ? Math.min(100, pct(traced.size, X.qty) ?? 0) : null, detail: `${fmtN(traced.size)} serials with a record of ${fmtN(X.qty)} qty` };
  }
  const cpOk = R.childpart.filter((r) => r.result === 'OK').length, stops = R.childpart.filter((r) => r.stopped === 'Yes').length;
  const cpTxt = R.childpart.length ? ` · child part entries: ${fmtN(R.childpart.length)} scans, ${R.childpart.length - cpOk} NG, ${stops} line stops` : '';
  // 15-12-2026 (plant: "child part poka-yoke carton wala nahi hai — jaise child part hote hain spin motor, wash motor woh
  // wala"): only the child parts (motor, PCB … QR at the MES stations, or the child part entries) — never the line
  // scanner's refusals (carton / serial / barcode)
  if (TR?.childpart?.n > 0) {
    o.childpart = { value: TR.childpart.value, detail: `${fmtN(TR.childpart.ok)} child part QRs accepted at the MES stations · ${fmtN(TR.childpart.n - TR.childpart.ok)} refused (wrong part / used twice / no rule)` };
  } else {
    o.childpart = { value: pct(cpOk, R.childpart.length), detail: R.childpart.length ? `${fmtN(R.childpart.length)} child part scans · ${R.childpart.length - cpOk} NG caught · ${stops} line stops` : 'Child part scanning (spin motor, wash motor …) — hardware pending; no part scan yet' };
  }
  for (const [id, kinds, label] of [['functest', ['Function'], 'function'], ['hvir', ['HVIR'], 'HVIR / safety'], ['leak', ['Leak', 'Performance'], 'leak / performance']]) {
    const f = firstPass(R.tests, kinds);
    if (id === 'hvir' && X.hv) { o.hvir = { value: pct(X.hv.pass, X.hv.n), detail: `${fmtN(X.hv.pass)} of ${fmtN(X.hv.n)} HVIR tests passed (electrical safety tester)${X.hv.fail ? ` · ${fmtN(X.hv.fail)} failed` : ''}${X.hv.lines ? ` · ${X.hv.lines}` : ''}` }; continue; }
    const t = TR?.[id];
    if (t?.n > 0) { o[id] = { value: t.value, detail: `${fmtN(t.ok)} of ${fmtN(t.n)} ${label} tests OK first time at the MES stations${f.n ? ` · entries: ${fmtN(f.ok)} of ${fmtN(f.n)}` : ''}` }; continue; }
    // 09-12-2026: without test entries — the line's rework / rejection entries written at that test station (every piece
    // made passes the station: first-time pass = qty − pieces with a defect there)
    if (!f.n && X.qty > 0) {
      const rx = { functest: /func|run|perform/i, hvir: /hvir|hi-?pot|safety/i, leak: /leak/i }[id];
      const ng = [...(X.stBy?.entries?.() || [])].filter(([k]) => rx.test(k)).reduce((a, [, v]) => a + num(v.qty), 0);
      const st = [...(X.stBy?.keys?.() || [])].filter((k) => rx.test(k));
      if (st.length || ng > 0) { o[id] = { value: pct(Math.max(0, X.qty - ng), X.qty), detail: `${fmtN(Math.max(0, X.qty - ng))} of ${fmtN(X.qty)} OK first time at ${st.join(' / ') || label} (line rework / rejection entries)` }; continue; }
    }
    o[id] = { value: f.value, detail: (f.n ? `${fmtN(f.ok)} of ${fmtN(f.n)} ${label} tests passed first time` : `No ${label} test result yet`) + (id === 'hvir' && X.sc?.cats?.hvir ? ` · the scanner's HVIR interlock sent back ${fmtN(X.sc.cats.hvir)} qty not tested` : '') };
  }
  const fOk = R.fpa.filter((r) => r.result === 'OK').length;
  o.fpalpa = { value: pct(fOk, R.fpa.length), detail: R.fpa.length ? `${R.fpa.filter((r) => r.type === 'FPA').length} FPA · ${R.fpa.filter((r) => r.type === 'LPA').length} LPA · ${R.fpa.length - fOk} NG` : 'No FPA / LPA yet' };
  // Manpower
  const mp = R.manpower;
  const mhUsed = X.mhMixed > 0 ? X.mhMixed : sum(mp, 'normalHrs') + sum(mp, 'otHrs');
  o.upmh = { value: mhUsed > 0 ? X.qty / mhUsed : null, target: mhUsed > 0 && X.uphT > 0 ? X.uphT / mhUsed : null, detail: mhUsed > 0 ? `${fmtN(X.qty)} qty ÷ ${fmtN(mhUsed)} man-h (${X.mhEntryDays ? `manpower entry for ${X.mhEntryDays} line-day(s), Morning entry for the rest` : 'Morning entry manpower'})` : 'No manpower' };
  const stdOf = Object.fromEntries((X.masters.stations || []).map((s) => [`${s.line || ''}|${s.code}`, num(s.stdMan)]));
  const dStd = R.deploy.reduce((s, r) => s + (num(r.std) || stdOf[`${r.line}|${r.station}`] || stdOf[`|${r.station}`] || 0), 0);
  const MO = X.morning || {};
  o.manstation = R.deploy.length || !(MO.std > 0) ? { value: pct(sum(R.deploy, 'actual'), dStd), detail: R.deploy.length ? `${fmtN(sum(R.deploy, 'actual'))} actual of ${fmtN(dStd)} standard` : 'No station manpower yet' }
    : { value: pct(MO.present, MO.std), detail: `${fmtN(MO.present)} at open of ${fmtN(MO.std)} std manpower · Morning entry, ${MO.days} line-day(s) (station by station: Manpower system)` };
  o.skill = { value: pct(sum(mp, 'skilled'), sum(mp, 'deployed')), detail: sum(mp, 'deployed') ? `${fmtN(sum(mp, 'skilled'))} skilled of ${fmtN(sum(mp, 'deployed'))} deployed` : 'No deployment entry yet' };
  if (!(sum(mp, 'deployed') > 0) && X.skillMx) o.skill = { value: X.skillMx.pct, detail: `Skill matrix: ${fmtN(X.skillMx.pres)} of ${fmtN(X.skillMx.req)} skill points present · ${fmtN(X.skillMx.n)} people${X.skillMx.names ? ` (${X.skillMx.names})` : ''}` };
  const pl = sum(mp, 'planned'), pr = sum(mp, 'present');
  o.absent = pl > 0 || !(MO.std > 0) ? { value: pl > 0 ? pct(Math.max(0, pl - pr), pl) : null, detail: pl > 0 ? `${fmtN(Math.max(0, pl - pr))} absent of ${fmtN(pl)} planned` : 'No attendance entry yet' }
    : { value: pct(MO.short ?? Math.max(0, MO.std - MO.present), MO.std), detail: `${fmtN(MO.short ?? Math.max(0, MO.std - MO.present))} short of ${fmtN(MO.std)} std manpower (${fmtN(MO.present)} at open, Morning entry)` };
  const otH = sum(mp, 'otHrs'), nH = sum(mp, 'normalHrs');
  // 15-12-2026: the OT in rupees too (wage rate of KPI setup, OT = the OT rate, else double)
  const rt0 = (X.masters?.wages || []).find((x) => !x.line) || (X.masters?.wages || [])[0] || null;
  const otRs = (h) => (rt0 && h > 0 ? ` · ₹ ${fmtN(Math.round(h * (num(rt0.otPerHour) || num(rt0.perHour) * 2)))} OT at ₹ ${fmtN(num(rt0.otPerHour) || num(rt0.perHour) * 2)}/h` : '');
  // 15-12-2026 (plant: "OT simple: jitni manpower line par, 5:30 ke baad last scan tak"): from the scans first — people at
  // open × (OT time → the line's last scan, breaks out); the manpower entry / KPI entry only without Morning entry + scans
  o.ot = MO.normalMh > 0 ? { value: pct(MO.otMh, MO.normalMh), detail: `${fmtN(MO.otMh)} OT man-h (${MO.otFrom} → last scan, paid by the shift rules) of ${fmtN(MO.normalMh)} normal man-h${otRs(MO.otMh)}${MO.stdDays ? ` · std manpower on ${MO.stdDays} line-day${MO.stdDays === 1 ? '' : 's'} without a Morning entry` : ''}` }
    : otH > 0 || nH > 0 ? { value: pct(otH, nH), detail: `${fmtN(otH)} OT man-h of ${fmtN(nH)} normal${otRs(otH)}` }
      : { value: X.otEntry > 0 && X.mhMorning > 0 ? pct(X.otEntry, X.mhMorning) : null, detail: X.otEntry > 0 ? `${fmtN(X.otEntry)} OT man-h (KPI entry) of ${fmtN(X.mhMorning)} man-h` : 'No OT entry yet' };
  const wage = sum(mp, 'wage') + sum(mp, 'otCost');
  let lc = wage, how = 'manpower entry';
  if (!(lc > 0)) {
    const w = X.masters.wages || [];
    const rateOf = (l) => w.find((x) => String(x.line || '') === String(l)) || w.find((x) => !x.line) || null;
    lc = 0;
    for (const l of X.ids) { const r = rateOf(l); if (r) lc += (X.mhMorning / Math.max(1, X.ids.length)) * num(r.perHour) + (otH / Math.max(1, X.ids.length)) * (num(r.otPerHour) || num(r.perHour) * 2); }
    how = 'man-hours × wage rates';
  }
  o.labourcost = { value: lc > 0 && X.qty > 0 ? lc / X.qty : null, detail: lc > 0 ? `₹ ${fmtN(lc)} (${how}) ÷ ${fmtN(X.qty)} qty` : 'No wages entered yet' };
  const LT = X.lab?.total;
  if (LT && LT.cost > 0 && LT.perUnit != null) o.labourcost = { value: LT.perUnit, detail: `₹ ${fmtN(Math.round(LT.cost))} ÷ ${fmtN(LT.qty)} qty · ${fmtN(Math.round(LT.mh))} man-h paid${LT.noRate ? ` · ${LT.noRate} line-day(s) without a wage rate left out` : ''}` };
  // Maintenance
  // breakdowns: the tickets of the Maintenance system; a line-day without tickets: its losses written to Maintenance (loss entry)
  const tk = R.breakdown.map((r) => ({ ...r, line: String(r.line ?? ''), src: 'Ticket', down: spanMin(r.start, r.end) || 0, repair: spanMin(r.attend || r.start, r.end) || 0 }));
  const tkDay = new Set(tk.map((r) => `${r.date}|${r.line}`));
  const bd = [...tk, ...(X.mntLoss || []).filter((r) => !tkDay.has(`${r.date}|${r.line}`)).map((r) => ({ ...r, src: 'Loss entry', machine: r.model || '', down: r.min, repair: r.min }))];
  const bdMin = bd.reduce((s, r) => s + r.down, 0);
  o.bdpct = { value: bd.length || X.plannedMin ? pct(bdMin, X.plannedMin) : null, detail: `${fmtN(bdMin)} breakdown min of ${fmtN(X.plannedMin)} available · ${bd.length} breakdown${bd.length === 1 ? '' : 's'}${bd.some((r) => r.src === 'Loss entry') ? ' (Maintenance losses of the loss entry)' : ''}` };
  const bdBy = new Map(); for (const r of bd) { const k = r.reason || 'Not written'; const x = bdBy.get(k) || { qty: 0, min: 0 }; x.qty += 1; x.min += r.down; bdBy.set(k, x); }
  const mcBy = new Map(); for (const r of bd) { const k = r.machine || '—'; const x = mcBy.get(k) || { qty: 0, min: 0 }; x.qty += 1; x.min += r.down; mcBy.set(k, x); }
  o.bdreasons = { value: bd.length || null, detail: bd.length ? `top: ${top(bdBy, 1)[0].name}` : 'No breakdown (ticket or Maintenance loss) in this period', top: top(bdBy, 8), machines: top(mcBy, 5), list: bd };
  o.mtbf = { value: bd.length ? X.actualMin / 60 / bd.length : null, detail: bd.length ? `${(X.actualMin / 60).toFixed(1)} running h ÷ ${bd.length} breakdown${bd.length === 1 ? '' : 's'}` : 'No breakdown (ticket or Maintenance loss) in this period' };
  o.mttr = { value: bd.length ? bd.reduce((s, r) => s + r.repair, 0) / bd.length : null, detail: bd.length ? `${fmtN(bd.reduce((s, r) => s + r.repair, 0))} repair min ÷ ${bd.length}` : 'No breakdown (ticket or Maintenance loss) in this period' };
  const mLine = Object.fromEntries((X.masters.machines || []).map((m) => [m.code, m.line ? String(m.line) : '']));
  const plans = (X.masters.pmplan || []).filter((p) => !mLine[p.machine] || X.ids.includes(mLine[p.machine]));
  // 28-12-2026: the planned days of the period that are done — a PM filled for another month's day does not count here
  const pmDays = plans.flatMap((p) => pmRow(p, X.allPm, X.end, X.start, X.end).slots); const due = pmDays.length, done = pmDays.filter((s) => s.rec).length, pmLate = pmDays.filter((s) => s.st === 'late').length;
  o.pm = { value: due > 0 ? Math.min(100, pct(done, due)) : null, detail: due > 0 ? `${done} done of ${due} due${pmLate ? ` (${pmLate} late)` : ''} · ${Math.max(0, due - done)} open` : plans.length ? `No PM of the plan (${plans.length}) falls due in this period` : 'PM plan is empty — add it on Maintenance → Machines & lists', overdue: Math.max(0, due - done) };
  const last = new Map();
  for (const r of [...X.allSpares].sort((a, b) => `${a.date}${a.at || ''}`.localeCompare(`${b.date}${b.at || ''}`))) last.set(r.part, num(r.stock));
  const low = (X.masters.spareparts || []).filter((s) => last.has(s.code) && last.get(s.code) <= num(s.min));
  o.spares = { value: (X.masters.spareparts || []).length ? low.length : null, detail: (X.masters.spareparts || []).length ? `${low.length} of ${(X.masters.spareparts || []).length} critical spares at or below minimum` : 'Critical spares list is empty — add it on Maintenance → Machines & lists', top: low.map((s) => ({ name: `${s.code} ${s.name}`, qty: last.get(s.code) })) };
  // SAP
  const ord = R.sapord;
  const oq = sum(ord, 'qty');
  const byOrdModel = new Map(); for (const r of ord) byOrdModel.set(normModel(r.model), (byOrdModel.get(normModel(r.model)) || 0) + num(r.qty));
  const linkedSame = [...byOrdModel.entries()].reduce((s, [m, q]) => s + Math.min(q, X.byModel.get(m)?.qty || 0), 0);
  // 26-12-2026: an order carries the plan's model name — matched with the line's scans as the Schedule adherence does (whole period)
  let linked = linkedSame;
  if (oq > 0) try { linked = Math.max(linkedSame, scheduleTwoWays({ plans: { [X.end]: { rows: ord.map((r) => ({ line: r.line, model: r.model, plan: num(r.qty) })) } }, lines: (X.scanLines || []).map((l) => ({ ...l, dhm: (l.dhm || []).filter((r) => inRange(r[0], X.start, X.end)).map((r) => [X.end, ...r.slice(1)]) })), ids: X.ids, start: X.end, end: X.end, masterOf: masterAnyFor }).total.met); } catch { /* the equal names only */ }
  o.sapord = { value: pct(linked, oq), detail: oq > 0 ? `${fmtN(linked)} MES qty linked of ${fmtN(oq)} order qty · ${ord.length} orders` : 'No production order entered' };
  const sq = sum(R.scrap, 'qty'), sp = R.scrap.filter((r) => r.posted === 'Yes').reduce((s, r) => s + num(r.qty), 0);
  o.scrappost = { value: pct(sp, sq), detail: sq > 0 ? `${fmtN(sp)} of ${fmtN(sq)} scrap qty posted` : 'No scrap entered' };
  const fq = R.fg.filter((r) => r.posted === 'Yes').reduce((s, r) => s + num(r.qty), 0);
  o.fgxfer = { value: R.fg.length ? pct(fq, X.qty) : null, detail: R.fg.length ? `${fmtN(fq)} posted of ${fmtN(X.qty)} qty made` : 'No FG transfer entered' };
  for (const k of KPIS) if (!o[k.id]) o[k.id] = { value: null, detail: '' };
  return o;
}

/** 14-12-2026: KPI 21 HVIR from the tester's summary (api/hvir.php): all its tests for all lines, else the assy lines picked */
export function hvirKpiOf(summary, ids = null) {
  if (!summary) return null;
  const by = (summary.byLine || []).map((x) => ({ k: String(x.k ?? '').trim(), n: Number(x.n) || 0, fail: Number(x.fail) || 0 }));
  const rows = ids && ids.length ? by.filter((x) => ids.map(String).includes(x.k)) : by;
  const n = ids && ids.length ? rows.reduce((a, x) => a + x.n, 0) : Number(summary.total) || 0;
  const fail = ids && ids.length ? rows.reduce((a, x) => a + x.fail, 0) : Number(summary.fail) || 0;
  return { n, fail, pass: Math.max(0, n - fail), lines: rows.filter((x) => x.n).map((x) => `Line ${x.k}: ${x.n}`).join(' · ') };
}

/** 14-12-2026: the skill matrices together (store 'skill_matrix') → { pct, req, pres, n, names } for KPI Skill compliance */
export function skillMxOf(doc, summarize) {
  const ms = Object.values(doc?.matrices || {}).filter((m) => m && (m.emps || []).length);
  if (!ms.length) return null;
  let req = 0, pres = 0, n = 0;
  for (const m of ms) { const S = summarize(m); req += S.req; pres += S.pres; n += S.n; }
  return { pct: req ? Math.round((pres / req) * 100) : null, req, pres, n, names: ms.map((m) => m.name).filter(Boolean).join(', ') };
}
