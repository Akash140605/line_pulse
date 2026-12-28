/**
 * HR's MIS (26-12-2026, plant: "24-Mis Dec-2026.xlsx … yeh mis isi format me hum bhi generate karenge"): the month's wages + OT of every
 * person as the plant's MIS workbook works them out, and the same workbook written again up to any day.
 *   the MIS gives per person: BASIC / DA / HRA / CON (not the rate card: some people have their own), the scheme (contractor or
 *   Team Lease), the department of every day, and HR's own days and OT hours of the days it covers. 26-12-2026 (plant: "jo HR ne manual change kiya hai
 *   woh nahi karna, usko alag se dikhao"): the MIS here is the attendance sheet by the rules only; HR's hand changes are only shown
 *   (misDiff). The rules, found on HR's 24 days (10,000 person-days):
 *     a day = P-P, P-A, A-P or MIS (a half day is a full day) · OFF on a week day = 1 (the Sunday was worked) · a Sunday = 1 only when worked
 *     OT    = the sheet's OT hours
 *   Earn wages = gross ÷ days of the month × days · OT earn = gross ÷ 30 ÷ 8 × OT h × 2
 *   contractor: ESIC 3.25 % of both + EPF 13 % (without HRA) + S. charges 4 % of wages, 2 % of OT · Team Lease: S. charges 3.5 % of both
 */
import { colName } from './xlsxWriter';
import { wageClassOf, WAGE_SEED, SHIFT_SEED, shiftLine, toMin } from './shiftRules';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const up = (v) => String(v ?? '').trim().toUpperCase();
/** a paycode without its leading zeros: the MIS writes 021506, the attendance 21506 */
export const normCode = (c) => String(c ?? '').trim().replace(/^0+(?=.)/, '').toUpperCase();
export const daysIn = (month) => { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const isSun = (month, d) => { const [y, m] = month.split('-').map(Number); return new Date(y, m - 1, d).getDay() === 0; };
const dd = (month, d) => `${month}-${String(d).padStart(2, '0')}`;
export const OT_DAYS = 30, OT_HRS = 8, OT_X = 2;

/** a department as the Summary writes it (HR types 'moulding' and 'MOULDING') */
const canon = (x) => MIS_DEPTS.find((k) => k.toLowerCase() === x.toLowerCase()) || x;

/** the MIS sheet's rows ([[cells]] as text) → { month, to, people: { code: {…} }, total } */
export function parseMis(rows, fileName = '') {
  const hi = (rows || []).findIndex((r) => r && up(r[0]) === 'CONTRACTOR' && r.some((c) => up(c) === 'PAYCODE'));
  if (hi < 0) throw new Error('This is not the MIS workbook: no sheet "MIS" with Contractor / Paycode found');
  const H = rows[hi], K = rows[hi - 1] || [];
  const col = (re, from = 0) => H.findIndex((h, i) => i >= from && re.test(up(h)));
  const C = { co: 0, code: col(/^PAYCODE$/), name: col(/^WORKER/), gen: col(/^GENDER/), basic: col(/^BASIC$/), da: col(/^DA$/), hra: col(/^HRA$/), con: col(/^CON$/), ttl: col(/^TTL DAYS/), ttlOt: col(/^TTL OT/), net: col(/^NET CTC/), tl: col(/^S\.?\s*CHARGES 3\.5/) };
  if ([C.name, C.basic, C.ttl, C.ttlOt, C.net].some((i) => i < 0)) throw new Error('The MIS sheet has no BASIC / TTL Days / TTL OT / Net CTC column');
  // the days: a Sunday stands twice — first "came", then "weekly off" (not in TTL Days)
  const dayCol = {}, otCol = {}, deptCol = {}, plantCol = {};
  H.forEach((h, i) => {
    const d = Number(h); const k = up(K[i]);
    if (Number.isInteger(d) && d >= 1 && d <= 31 && String(h).trim() !== '') { if (k === 'DAYS' && i < C.ttl) { if (!(d in dayCol)) dayCol[d] = i; } else if (k === 'OT' && i > C.ttl && i < C.ttlOt) otCol[d] = i; }
    let m = /^DEPT\s+(\d+)$/.exec(up(h)); if (m) deptCol[Number(m[1])] = i;
    m = /^PLANT\s+(\d+)$/.exec(up(h)); if (m) plantCol[Number(m[1])] = i;
  });
  const body = rows.slice(hi + 1).filter((r) => r && String(r[C.code] ?? '').trim());
  let to = 0; for (let d = 1; d <= 31; d += 1) if (body.some((r) => n(r[dayCol[d]]) > 0 || n(r[otCol[d]]) > 0)) to = d;
  if (!to) throw new Error('The MIS sheet has no days filled');
  // the month: the date in the last closing column, else the file name (24-Mis Dec-2026)
  let month = null;
  const x = H.map((h) => Number(h)).find((v) => v > 40000 && v < 60000); if (x) month = new Date(Date.UTC(1899, 11, 30) + Math.floor(x) * 864e5).toISOString().slice(0, 7);
  if (!month) { const m = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s_-]*(20\d\d)/i.exec(fileName); if (m) month = `${m[2]}-${String('janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[1].toLowerCase()) / 3 + 1).padStart(2, '0')}`; }
  if (!month) throw new Error('The month of the MIS is not known: name the file like "24-Mis Dec-2026.xlsx"');
  const people = {}; let total = 0;
  const txt = (v) => { const s = String(v ?? '').trim(); return /^#/.test(s) ? '' : s; };
  for (const r of body) {
    const code = normCode(r[C.code]); const w = [], o = [], dp = [];
    for (let d = 1; d <= to; d += 1) {
      w.push(n(r[dayCol[d]])); o.push(n(r[otCol[d]]));
      const de = canon(txt(r[deptCol[d]])); if (de && (!dp.length || dp[dp.length - 1][1] !== de)) dp.push([d, de]);
    }
    const net = n(r[C.net]); total += net;
    if (!w.some(Boolean) && !o.some(Boolean) && !dp.length) continue;   // on the list, not in the month
    people[code] = { code: String(r[C.code]).trim(), n: txt(r[C.name]), co: txt(r[C.co]), gen: txt(r[C.gen]), b: n(r[C.basic]), da: n(r[C.da]), hra: n(r[C.hra]), con: n(r[C.con]),
      tl: String(r[C.tl] ?? '').trim() !== '' ? 1 : 0, plant: txt(r[plantCol[to]]) || txt(r[plantCol[1]]) || 'C-8', dp, w, o, net };
  }
  return { month, to, people, total, file: fileName };
}

/** ₹ of days and OT hours of a person, every column of the MIS */
export function misMoney(p, days, ot, dim) {
  const g = n(p.b) + n(p.da) + n(p.hra) + n(p.con), k = (v) => (n(v) / dim) * days;
  const basic = k(p.b), da = k(p.da), hra = k(p.hra), con = k(p.con), earn = basic + da + hra + con;
  const otE = (g / OT_DAYS / OT_HRS) * ot * OT_X;
  const c = p.tl ? { esic: 0, epf: 0, sw: 0, so: 0, tl: (earn + otE) * 0.035, tlW: earn * 0.035, tlO: otE * 0.035 }
    : { esic: (earn + otE) * 0.0325, epf: (basic + da + con) * 0.13, sw: earn * 0.04, so: otE * 0.02, tl: 0, tlW: 0, tlO: 0 };
  // wages and OT with their own share of the charges
  const w = p.tl ? earn + c.tlW : earn * 1.0725 + c.epf, o = p.tl ? otE + c.tlO : otE * 1.0525;
  return { basic, da, hra, con, earn, otE, ...c, w, o, net: w + o };
}

/** a day of the attendance sheet as the MIS counts it: 1 or 0 */
export function misDay(v, sunday) {
  if (!v) return 0;
  const st = up(v[4]), pun = !!(v[1] || v[2]);
  if (st === 'P-P' || st === 'P-A' || st === 'A-P' || st === 'MIS') return 1;
  if (st === 'OFF' || st === 'WO' || st === 'WOFF') return sunday ? (pun ? 1 : 0) : 1;
  return pun && (sunday || st === 'HD') ? 1 : 0;
}

/**
 * the OT hours of a day as the MIS: the sheet's own. A missing punch has none in the sheet, but HR reads one evening punch of a day shift
 * as the OUT and gives its OT (22-24 Dec 2026: 19:31 on G84 → 2 h) — found on the 22-, 23- and 24-Mis against the punches
 */
const SHIFTS = new Map(SHIFT_SEED.map((s) => [s.code, s]));
export function misOt(v) {
  if (!v) return 0;
  const ot = n(v[5]); if (ot || up(v[4]) !== 'MIS') return ot;
  const s = SHIFTS.get(up(v[0])), a = toMin(v[1]), b = toMin(v[2]); if (!s || (a != null) === (b != null)) return 0;
  const L = shiftLine(s), t = a ?? b; if (L.E > 1440 || t <= (L.S + L.E) / 2) return 0;   // a morning punch is the IN; a night shift is not read
  const after = t - L.E; return after >= (s.otAfter ?? 45) ? Math.floor((after + 15) / 30) / 2 : 0;
}

const TL_CO = /TEAM\s*LEASE|PAWAN\s*HANS/i;
const most = (m) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
const onDay = (m, date) => {   // the budget department of a person on a day (a transfer from its date)
  const mv = (Array.isArray(m?.moves) ? m.moves : []).filter((x) => x && x.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!mv.length) return m?.bd || ''; let bd = null; for (const x of mv) if (String(x.date) <= date) bd = x.to; return bd != null ? bd || '' : mv[0].from || '';
};
/** the last day of the sheet that is complete: not the running day, whose punch-outs are still missing */
export function lastFullDay(persons, month) {
  const c = {};
  for (const p of persons || []) for (const [d, v] of Object.entries(p.x || {})) if (d.slice(0, 7) === month) { const o = c[d] || (c[d] = { p: 0, m: 0 }); const st = up(v[4]); if (st === 'MIS') o.m += 1; else if (st === 'P-P') o.p += 1; }
  const ds = Object.keys(c).sort().filter((d) => c[d].p + c[d].m > 0 && c[d].m <= (c[d].p + c[d].m) * 0.3);
  return ds.length ? Number(ds[ds.length - 1].slice(8)) : 0;
}

/**
 * the month's MIS: every person of HR's MIS and of the attendance sheet, day by day
 *   mis = { master: { code: {…} }, month: { to, people: { code: { w, o, dp } }, … } | null } (store budget_mis, budget_mis_YYYYMM)
 *   → { month, dim, hrTo, rows: [{ key, code, …rates, w[], o[] (the sheet by the rules), hw[], ho[] (HR's, null after hrTo), off[], de[], isNew }],
 *       hrOnly: rows with nothing in the sheet }
 */
export function misModel({ month, persons, people, mis }) {
  const dim = daysIn(month), H = mis?.month || null, hrTo = H?.to || 0, master = mis?.master || {};
  const byAtt = new Map((persons || []).map((p) => [normCode(p.c), p])); const byList = new Map(Object.entries(people || {}).map(([c, m]) => [normCode(c), m]));
  // budget department ↔ MIS department, as most of the people stand in both
  const a = {}, b = {};
  for (const [k, m] of Object.entries(master)) { const bd = byList.get(k)?.bd; if (bd && m.dept) { (a[bd] = a[bd] || new Map()).set(m.dept, (a[bd].get(m.dept) || 0) + 1); (b[m.dept] = b[m.dept] || new Map()).set(bd, (b[m.dept].get(bd) || 0) + 1); } }
  const misOf = (bd) => (a[bd] ? most(a[bd]) : ''), bdOf = (de) => (b[de] ? most(b[de]) : '');
  const rows = [], hrOnly = [];
  for (const key of new Set([...Object.keys(H?.people || {}), ...byAtt.keys()])) {
    const h = H?.people?.[key] || null, p = byAtt.get(key) || null, m = master[key] || null, l = byList.get(key) || null;
    const rt = m || { b: (mis?.wages?.length ? mis.wages : WAGE_SEED).find((x) => x.cat === wageClassOf(l?.cat || p?.cat, p?.k || l?.cadre))?.month || WAGE_SEED[0].month, da: 0, hra: 0, con: 0, tl: TL_CO.test(p?.co || l?.company || '') ? 1 : 0 };
    const w = [], o = [], off = [], de = [], hw = [], ho = []; let last = h ? '' : m?.dept || '', lastBd = l ? onDay(l, dd(month, hrTo || 1)) : '';
    for (let d = 1; d <= dim; d += 1) {
      const date = dd(month, d), sun = isSun(month, d), v = p?.x?.[date];
      w.push(misDay(v, sun)); o.push(misOt(v)); hw.push(d <= hrTo ? n(h?.w[d - 1]) : null); ho.push(d <= hrTo ? n(h?.o[d - 1]) : null);
      if (h && d <= hrTo) { const x = (h.dp || []).filter(([f]) => f <= d).pop(); last = x ? x[1] : last || h.dp?.[0]?.[1] || ''; }
      else { const bd = l ? onDay(l, date) : ''; if (!last || (bd && bd !== lastBd)) last = misOf(bd) || last || m?.dept || ''; lastBd = bd || lastBd; }
      off.push(sun && v && ['OFF', 'WO', 'WOFF'].includes(up(v[4])) ? 1 : 0); de.push(last || m?.dept || misOf(l?.bd) || 'Not placed');
    }
    const mine = w.some(Boolean) || o.some(Boolean); if (!mine && !hw.some(Boolean) && !ho.some(Boolean)) continue;
    (mine ? rows : hrOnly).push({ key, code: m?.code || p?.c || key, n: m?.n || p?.n || '', co: m?.co || p?.co || '', gen: m?.gen || '', plant: m?.plant || 'C-8', b: n(rt.b), da: n(rt.da), hra: n(rt.hra), con: n(rt.con), tl: rt.tl ? 1 : 0, isNew: !m, noAtt: !p, bd: l?.bd || bdOf(last), w, o, hw, ho, off, de });
  }
  return { month, dim, hrTo, rows, hrOnly };
}

export const MIS_DEPTS = ['LINE-1', 'LINE-2', 'DEO', 'Rework', 'Sup Store', 'Sup Log', 'Logistics', 'App Store', 'App Maintenance', 'App QA', 'Assembly', 'Mould Changer/Supervisor', 'MOULDING', 'CUTTER', 'Mould QA', 'Mould Store', 'TOOL ROOM', 'Mould Maintenance', 'Hr Admin', 'PANTRY', 'HOUSE KEEPING', 'IQC', 'Painter', 'T& D', 'HRD', 'Driver', 'Safety', 'Moulding deo'];
const OT_DEPTS = ['LINE-1', 'LINE-2', 'App QA', 'IQC', 'Assembly', 'App Store', 'Sup Store', 'Logistics', 'Sup Log', 'DEO', 'HOUSE KEEPING', 'Painter', 'PANTRY', 'Hr Admin', 'T& D', 'HRD', 'Driver', 'Safety', 'MOULDING', 'Mould QA', 'CUTTER', 'Mould Maintenance', 'TOOL ROOM', 'Mould Changer/Supervisor', 'Mould Store', 'Moulding deo'];

/** 26-12-2026: from = the first day of a date range (1 = the month so far). The sums of the days from … to: { total, wages, ot, …charges, manDays, otH, ctc, dept: { name: { net[], ot[], mp[] } }, day: [{ d, net, w, o, mp, otH }] } */
export function misSums(M, to, from = 1) {
  const z = () => Array(M.dim).fill(0); const dept = {}, day = Array.from({ length: M.dim }, (_, i) => ({ d: i + 1, net: 0, w: 0, o: 0, mp: 0, otH: 0 }));
  const t = { net: 0, w: 0, o: 0, earn: 0, otE: 0, esic: 0, epf: 0, sw: 0, so: 0, tl: 0, manDays: 0, otH: 0, people: 0 };
  for (const r of M.rows) {
    let D = 0, O = 0; const w1 = misMoney(r, 1, 0, M.dim).w, o1 = misMoney(r, 0, 1, M.dim).o;
    for (let i = from - 1; i < to; i += 1) {
      const a = r.w[i], b = r.o[i]; if (!a && !b) continue; D += a; O += b;
      const q = dept[r.de[i]] || (dept[r.de[i]] = { net: z(), ot: z(), mp: z(), otE: z() }); const net = a * w1 + b * o1;
      q.net[i] += net; q.ot[i] += b; q.mp[i] += a; q.otE[i] += ((r.b + r.da + r.hra + r.con) / OT_DAYS / OT_HRS) * b * OT_X;
      const y = day[i]; y.net += net; y.w += a * w1; y.o += b * o1; y.mp += a; y.otH += b;
    }
    if (!D && !O) continue; t.people += 1; t.manDays += D; t.otH += O;
    const x = misMoney(r, D, O, M.dim); for (const k of ['net', 'w', 'o', 'earn', 'otE', 'esic', 'epf', 'sw', 'so', 'tl']) t[k] += x[k];
  }
  const names = [...MIS_DEPTS, ...Object.keys(dept).filter((k) => !MIS_DEPTS.includes(k)).sort()];
  return { ...t, ctc: to >= from ? (t.net / (to - from + 1)) * M.dim : 0, dept, day: day.slice(from - 1, to), names };
}

/**
 * HR's hand changes: where HR's MIS has another day or OT than the attendance sheet by the rules, on the days HR's MIS covers —
 * [{ code, n, dept, d, st, in, out, tl, hr: [day, OT], att: [day, OT], rs }]; together they are HR's total − ours of those days
 */
export function misDiff(M, persons) {
  const by = new Map((persons || []).map((p) => [normCode(p.c), p])); const out = [];
  for (const r of [...M.rows, ...(M.hrOnly || [])]) for (let d = 1; d <= M.hrTo; d += 1) {
    const a = r.w[d - 1], o = r.o[d - 1], b = r.hw[d - 1], q = r.ho[d - 1];
    if (a !== b || Math.abs(o - q) > 0.01) { const v = by.get(r.key)?.x?.[dd(M.month, d)]; out.push({ code: r.code, n: r.n, dept: r.de[d - 1], d, tl: r.tl, st: v ? v[4] : '—', in: v?.[1] || '', out: v?.[2] || '', hr: [b, q], att: [a, o], rs: misMoney(r, b - a, q - o, M.dim).net }); }
  }
  return out.sort((x, y) => Math.abs(y.rs) - Math.abs(x.rs) || x.d - y.d);
}
/** a change of HR in words: { from: 'Present, OT 2 h', to: 'Absent', say: 'Present → Absent' } — the day and the OT hours of both */
export function misSay(x) {
  const h = (v) => `${Number(v.toFixed(1))} h`, off = ['OFF', 'WO', 'WOFF'].includes(up(x.st)), pun = !!(x.in || x.out);
  const word = (day) => (off && !pun ? (day ? 'Weekly off, paid' : 'Weekly off, not paid') : day ? 'Present' : 'Absent');
  const one = ([day, ot]) => `${word(day)}${ot ? `, OT ${h(ot)}` : ''}`; const [a, o] = x.att, [b, q] = x.hr;
  const ot = o === q ? '' : !q ? `OT ${h(o)} removed` : !o ? `OT ${h(q)} given` : `OT ${h(o)} → ${h(q)}`;
  return { from: one(x.att), to: one(x.hr), say: a !== b ? `${word(a)} → ${word(b)}` : ot };
}
/**
 * 28-12-2026 (plant: "MIS me Sunday ka weekly off, uska paisa kaise jaata hai — ache se dekho"): every Sunday of the days from … to.
 * HR's MIS has a Sunday twice: "came" (1 = worked) and "weekly off" (1 = has the off). Its formula TTL Days = SUM(all) − the weekly-off
 * columns: the off is written down but NOT paid in the Net CTC. Who comes on a Sunday gets the day AND every hour of it as OT × 2.
 * → [{ d, came, day ₹, otH, ot ₹, off people, offRs (a day's cost of them, in no total) }]
 */
export function misSundays(M, to, from = 1) {
  const out = [];
  for (let d = from; d <= to; d += 1) {
    if (!isSun(M.month, d)) continue; const o = { d, came: 0, day: 0, otP: 0, otH: 0, ot: 0, off: 0, offRs: 0 };
    for (const r of M.rows) { const a = r.w[d - 1], h = r.o[d - 1], w1 = misMoney(r, 1, 0, M.dim).w; if (a) { o.came += 1; o.day += a * w1; } if (h) { o.otP += 1; o.otH += h; o.ot += misMoney(r, 0, h, M.dim).o; } if (r.off[d - 1]) { o.off += 1; o.offRs += w1; } }
    out.push(o);
  }
  return out;
}
/** how every day of the sheet was counted: [{ st, sun, day, n, ot }] up to a day */
export function misCounts(M, persons, to, from = 1) {
  const m = new Map();
  for (const p of persons || []) for (let d = from; d <= to; d += 1) {
    const v = p.x?.[dd(M.month, d)]; if (!v) continue; const sun = isSun(M.month, d), a = misDay(v, sun), k = `${up(v[4])}|${sun ? 1 : 0}|${a}`;
    const o = m.get(k) || { st: up(v[4]), sun, day: a, n: 0, ot: 0 }; o.n += 1; o.ot += misOt(v); m.set(k, o);
  }
  return [...m.values()].sort((x, y) => Number(x.sun) - Number(y.sun) || y.n - x.n);
}

/**
 * the people of the attendance sheet with every day's ₹ as the MIS (p.mc[date] = { w, o }) and the OT hours the MIS counts, so every
 * budget page gives the MIS's total. Without an MIS: the people unchanged.
 */
export function misPersons(persons, { month, people, mis }) {
  if (!persons || !mis?.master || !Object.keys(mis.master).length || !persons.length) return persons;
  const M = misModel({ month, persons, people, mis }); const by = new Map(M.rows.map((r) => [r.key, r]));
  const cost = (r) => { const w1 = misMoney(r, 1, 0, M.dim).w, o1 = misMoney(r, 0, 1, M.dim).o; const mc = {}; r.w.forEach((a, i) => { if (a || r.o[i]) mc[dd(month, i + 1)] = { w: a * w1, o: r.o[i] * o1 }; }); return mc; };
  const offRs = (r) => { const w1 = misMoney(r, 1, 0, M.dim).w, wo = {}; r.off.forEach((a, i) => { if (a) wo[dd(month, i + 1)] = w1; }); return wo; };   // the Sunday off: what a day would cost — in no total
  return persons.map((p) => {
    const r = by.get(normCode(p.c)); if (!r) return { ...p, mc: {} };
    const x = {}; for (const [d, v] of Object.entries(p.x || {})) { const o = r.o[Number(d.slice(8)) - 1]; x[d] = o === n(v[5]) ? v : [...v.slice(0, 5), o]; }
    return { ...p, x, mc: cost(r), wo: offRs(r), bdx: r.bd };
  });
}

/* ── the workbook, as HR's file: Summary · Department wise ot · MANPOWER DETAILS · MIS ─────────────────────────────────────────── */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const misFile = (month, to, from = 1) => `${from > 1 ? `${from}-to-` : ''}${to}-Mis Dec-2026.xlsx`.replace('Dec-2026', `${MON[Number(month.slice(5)) - 1]}-${month.slice(0, 4)}`);
export function misSheets(M, to, from = 1) {   // from > 1: only the days of the range are filled
  const S = misSums(M, to, from), { month, dim } = M, nD = to - from + 1, inR = (d) => d >= from && d <= to; const c = (v, s = 'misNum') => ({ v, s }), f = (x, v, s = 'misNum') => ({ f: x, v, s });
  const xl = (d) => Math.round((Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, d) - Date.UTC(1899, 11, 30)) / 864e5);
  const D = Array.from({ length: dim }, (_, i) => i + 1); const A = colName; const q = (name, k, i) => S.dept[name]?.[k][i] || 0;
  const sumCol = (name, k, list, i) => list.reduce((t, x) => t + q(x, k, i), 0);
  const extra = S.names.filter((x) => !MIS_DEPTS.includes(x)); const sd = [...MIS_DEPTS, ...extra], od = [...OT_DEPTS, ...MIS_DEPTS.filter((x) => !OT_DEPTS.includes(x) && S.dept[x]), ...extra];
  // Summary
  const r0 = 6, rT = r0 + sd.length; const L = A(1 + dim); const sum = [];
  sum[2] = [c('CTC', 'misGreenT'), f(`SUM(C${rT}:${L}${rT})/${nD}*${dim}`, S.ctc, 'misGreenB')];
  sum[4] = [c('Plant', 'misHeadY'), c('Department', 'misHeadY'), ...D.map((d) => c(xl(d), 'misDateY'))];
  sd.forEach((x, k) => { sum[r0 - 1 + k] = [c('C-8', 'misText'), c(x, 'misDept'), ...D.map((d) => (inR(d) ? c(q(x, 'net', d - 1), 'misInt') : c('')))]; });
  sum[rT - 1] = [c(''), c('Total', 'misDept'), ...D.map((d) => f(`SUM(${A(1 + d)}${r0}:${A(1 + d)}${rT - 1})`, sumCol('', 'net', sd, d - 1), 'misTot'))];
  sum[rT + 3] = [c('Total', 'misDept'), f(`SUM(C${rT}:${L}${rT})`, S.day.reduce((t, x) => t + x.net, 0), 'misTot')];
  // Department wise ot (OT earn, as the MIS's OT column) with the wages under it
  const o0 = 4, oT = o0 + od.length; const ot = [];
  ot[2] = [c('Plant', 'misHeadY'), c('Department', 'misHeadY'), ...D.map((d) => c(xl(d), 'misDateY'))];
  od.forEach((x, k) => { ot[o0 - 1 + k] = [c('C-8', 'misText'), c(x, 'misDept'), ...D.map((d) => (inR(d) ? c(q(x, 'otE', d - 1), 'misInt') : c('')))]; });
  const oSum = D.map((d) => sumCol('', 'otE', od, d - 1)), nSum = D.map((d) => sumCol('', 'net', sd, d - 1));
  ot[oT - 1] = [c('TOTAL OT', 'misTotL'), c('', 'misTotL'), ...D.map((d) => f(`SUM(${A(1 + d)}${o0}:${A(1 + d)}${oT - 1})`, oSum[d - 1], 'misTot'))];
  ot[oT + 3] = [c(''), c('', 'misDept'), ...D.map((d) => c(d, 'misHead'))];
  ot[oT + 4] = [c(''), c('TOTAL OT', 'misDept'), ...D.map((d) => f(`${A(1 + d)}${oT}`, oSum[d - 1], 'misInt'))];
  ot[oT + 5] = [c(''), c('TOTAL WAGES', 'misDept'), ...D.map((d) => f(`Summary!${A(1 + d)}${rT}-'Department wise ot'!${A(1 + d)}${oT}`, nSum[d - 1] - oSum[d - 1], 'misInt'))];
  ot[oT + 7] = [c(''), c('TOTAL', 'misDept'), ...D.map((d) => f(`${A(1 + d)}${oT + 5}+${A(1 + d)}${oT + 6}`, nSum[d - 1], 'misBlue'))].map((x, i) => (i > 1 ? { ...x, s: 'misTot' } : x));
  ot[oT + 10] = [c(''), c('Total', 'misDept'), f(`SUM(C${oT + 8}:${L}${oT + 8})`, nSum.reduce((t, v) => t + v, 0), 'misTot')];
  // MANPOWER DETAILS
  const mp = []; mp[2] = [null, c('Plant', 'misHeadY'), c('Department', 'misHeadY'), ...D.map((d) => c(xl(d), 'misDateY'))];
  od.forEach((x, k) => { mp[3 + k] = [null, c('C-8', 'misText'), c(x, 'misDept'), ...D.map((d) => (inR(d) ? c(q(x, 'mp', d - 1)) : c('')))]; });
  mp[3 + od.length] = [null, c('TOTAL NO OF MANPOWER FOR DTIL', 'misTotL'), c('', 'misTotL'), ...D.map((d) => f(`SUM(${A(2 + d)}4:${A(2 + d)}${3 + od.length})`, sumCol('', 'mp', od, d - 1), 'misTot'))];
  // MIS: the same columns as HR's file (A … FL)
  const rows = M.rows.map((r) => ({ r, D: r.w.slice(from - 1, to).reduce((a, b) => a + b, 0), O: r.o.slice(from - 1, to).reduce((a, b) => a + b, 0) })).filter((x) => x.D || x.O).sort((x, y) => x.r.key.length - y.r.key.length || x.r.key.localeCompare(y.r.key));
  const first = 6, end = first + rows.length - 1; const I = (name) => { let k = 0; for (const ch of name) k = k * 26 + ch.charCodeAt(0) - 64; return k - 1; };
  const slots = []; for (let d = 1; d <= dim; d += 1) { slots.push([d, 'w']); if (isSun(month, d)) slots.push([d, 'off']); }   // N …: a Sunday twice
  const cN = I('N'), cBA = I('BA'), cBB = I('BB'), cCG = I('CG'); const offCols = slots.map((x, i) => (x[1] === 'off' ? A(cN + i) : null)).filter(Boolean).reverse();
  const h1 = [], h2 = [], h3 = [], h4 = [];
  const put = (row, name, cell) => { row[typeof name === 'number' ? name : I(name)] = cell; };
  [['A', 'Contractor'], ['B', 'Paycode'], ['C', ''], ['D', "Worker's Name"], ['E', 'GENDER'], ['F', 'OT DAYS'], ['G', 'Days'], ['H', 'OT Hrs'], ['I', 'BASIC'], ['J', 'DA'], ['K', 'HRA'], ['L', 'CON'], ['M', 'GROSS WAGES']].forEach(([a, t]) => put(h4, a, c(t, 'misGreen')));
  for (let i = cN; i < cBA; i += 1) { const s = slots[i - cN]; put(h3, i, c('Days', 'misHead')); put(h4, i, c(s ? s[0] : '', 'misGreenN')); }
  put(h3, 'BA', c('Days', 'misHead')); put(h4, 'BA', c('TTL Days', 'misGreenN'));
  for (let d = 1; d <= 31; d += 1) { put(h3, cBB + d - 1, c('OT', 'misHead')); put(h4, cBB + d - 1, c(d, 'misGreenN')); }
  put(h4, 'CG', c('TTL OT', 'misYellow'));
  put(h3, 'CH', c('Earn Wages Wages', 'misBlue')); put(h3, 'CO', c("Employer's Share", 'misHead')); put(h3, 'CQ', c('Contractor', 'misHead')); put(h3, 'CS', c('Team Lease', 'misHead'));
  [['CH', 'Basic', 'misBlue'], ['CI', 'DA', 'misBlue'], ['CJ', 'HRA', 'misBlue'], ['CK', 'Con', 'misBlue'], ['CL', 'Earn Wages', 'misBlue'], ['CM', 'OT Earn', 'misYellow'], ['CN', 'Gross Earn', 'misBlue'], ['CO', 'ESIC', 'misBlue'], ['CP', 'EPF', 'misBlue'], ['CQ', 'S.charges 4%', 'misBlue'], ['CR', 'S. Charges 2 %', 'misBlue'], ['CS', 'S.Charges 3.5%', 'misBlue'], ['CT', 'Net CTC', 'misYellow'], ['CU', 'Closing', 'misHead'],
    ['FG', 'WAGES', 'misHead'], ['FH', 'OT', 'misHead'], ['FK', 'WAGES', 'misHead'], ['FL', 'OT', 'misHead']].forEach(([a, t, s]) => put(h4, a, c(t, s)));
  put(h4, 'CV', c(xl(to), 'misDate')); for (let d = 1; d <= 31; d += 1) { put(h4, I('CW') + (d - 1) * 2, c(`PLANT ${d}`, 'misHead')); put(h4, I('CX') + (d - 1) * 2, c(`DEPT ${d}`, 'misHead')); }
  const body = rows.map(({ r, D: days, O }, k) => {
    const y = first + k, row = []; const p = (a, cell) => put(row, a, cell);
    const m = misMoney(r, days, O, dim), prevD = days - r.w[to - 1], prevO = O - r.o[to - 1], pm = misMoney(r, prevD, prevO, dim); const gross = r.b + r.da + r.hra + r.con; const num = Number(r.key);
    const tlc = r.tl ? Math.round((m.earn + m.otE) * 0.035) : 0, net = r.tl ? m.earn + m.otE + tlc : m.net, close = r.tl ? pm.earn + pm.otE + Math.round((pm.earn + pm.otE) * 0.035) : pm.net;
    p('A', c(r.co, 'misText')); p('B', c(String(r.code), 'misText')); p('C', c(Number.isFinite(num) ? num : r.key)); p('D', c(r.n, 'misText')); p('E', c(r.gen, 'misText'));
    p('F', c(OT_DAYS)); p('G', c(dim)); p('H', c(OT_HRS)); p('I', c(r.b)); p('J', c(r.da)); p('K', c(r.hra)); p('L', c(r.con)); p('M', f(`SUM(I${y}:L${y})`, gross));
    for (let i = cN; i < cBA; i += 1) { const s = slots[i - cN]; p(i, c(s && inR(s[0]) ? r[s[1]][s[0] - 1] : '')); }
    p('BA', f(`SUM(N${y}:AY${y})${offCols.map((x) => `-${x}${y}`).join('')}`, days, 'misInt'));
    for (let d = 1; d <= 31; d += 1) p(cBB + d - 1, c(inR(d) ? r.o[d - 1] : ''));
    p('CG', f(`SUM(BB${y}:CF${y})`, O));
    p('CH', f(`I${y}/G${y}*BA${y}`, m.basic, 'misInt')); p('CI', f(`J${y}/G${y}*BA${y}`, m.da, 'misInt')); p('CJ', f(`K${y}/G${y}*BA${y}`, m.hra, 'misInt')); p('CK', f(`L${y}/G${y}*BA${y}`, m.con, 'misInt'));
    p('CL', f(`SUM(CH${y}:CK${y})`, m.earn, 'misInt')); p('CM', f(`M${y}/F${y}/H${y}*CG${y}*2`, m.otE, 'misInt')); p('CN', f(`SUM(CL${y}:CM${y})`, m.earn + m.otE, 'misInt'));
    if (r.tl) { for (const a of ['CO', 'CP', 'CQ', 'CR']) p(a, c('')); p('CS', f(`ROUND(CN${y}*3.5/100,0)`, tlc, 'misInt')); }
    else { p('CO', f(`CN${y}*3.25%`, m.esic, 'misInt')); p('CP', f(`(CH${y}+CI${y}+CK${y})*13%`, m.epf, 'misInt')); p('CQ', f(`CL${y}*4%`, m.sw, 'misInt')); p('CR', f(`CM${y}*2%`, m.so, 'misInt')); p('CS', c('')); }
    p('CT', f(`SUM(CN${y}:CS${y})`, net, 'misInt')); p('CU', c(close, 'misInt')); p('CV', f(`+CT${y}-CU${y}`, net - close, 'misInt'));
    for (let d = 1; d <= 31; d += 1) { p(I('CW') + (d - 1) * 2, c(inR(d) ? r.plant : '')); p(I('CX') + (d - 1) * 2, c(inR(d) ? r.de[d - 1] : '')); }
    p('FG', f(`CL${y}+CO${y}+CP${y}+CQ${y}+CR${y}+CS${y}`, net - m.otE, 'misInt')); p('FH', f(`CM${y}`, m.otE, 'misInt')); p('FI', c(close - pm.otE, 'misInt')); p('FJ', c(pm.otE, 'misInt'));
    p('FK', f(`+FG${y}-FI${y}`, net - m.otE - close + pm.otE, 'misInt')); p('FL', f(`+FH${y}-FJ${y}`, m.otE - pm.otE, 'misInt'));
    return { row, net };
  });
  for (let i = cN; i <= cCG; i += 1) if (i !== cCG) put(h2, i, f(`SUM(${A(i)}${first}:${A(i)}${end})`, body.reduce((t, x) => t + n(x.row[i]?.v), 0)));
  const net = body.reduce((t, x) => t + x.net, 0); put(h2, 'CH', f('SUM(BB3:CG3)', S.otH));
  put(h3, 'CT', f(`SUM(CT${first}:CT${end})`, net, 'misTot')); put(h3, 'CU', f(`CT4/${nD}*${dim}`, (net / nD) * dim, 'misTot'));
  const mis = [h1, [], h2, h3, h4, ...body.map((x) => x.row)]; const width = I('FL') + 1; for (const r of mis) for (let i = 0; i < width; i += 1) if (r[i] === undefined) r[i] = null;
  const fill = (rs) => Array.from(rs, (r) => r || []); const cw = (list) => list.map((w) => ({ width: w }));
  const mcols = Array.from({ length: width }, (_, i) => ({ width: i === 0 ? 24.4 : i === 3 ? 18 : i < 13 ? 7.5 : i < cBA ? 4.6 : i < cCG ? 4.6 : i < I('CW') ? 9 : i < I('FG') ? 9 : 9 }));
  return [
    { name: 'Summary', title: `MIS ${month}`, freezeRow: 5, freezeCol: 2, cols: cw([8, 24, ...D.map(() => 10.7)]), rows: fill(sum) },
    { name: 'Department wise ot', freezeRow: 3, freezeCol: 2, cols: cw([12, 24, ...D.map(() => 10.4)]), rows: fill(ot) },
    { name: 'MANPOWER DETAILS', freezeRow: 3, freezeCol: 3, cols: cw([3.6, 7.1, 24, ...D.map(() => 9.3)]), rows: fill(mp) },
    { name: 'MIS', freezeRow: 5, freezeCol: 4, cols: mcols, rows: mis, merges: ['CH4:CK4', 'CO4:CP4', 'CQ4:CR4'], autoFilter: `A5:FL${end}`, rowHeights: { 4: 30.75, 5: 35.25 } },
  ];
}
