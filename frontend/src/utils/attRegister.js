/**
 * Attendance register (25-12-2026, plant: "jahan hm attendence sheet or daily ka attendence register manage krenge for costing
 * ot normal hours and departmental cost").
 * The month's punches (the uploaded muster, store budget_attp_YYYYMM) kept as a register a day can be corrected in:
 *   a day cell  [shift, in, out, total, status, ot]   status P-P · P-A · A-P · A-A · MIS · OFF
 *   paid day    P-P 1 · P-A / A-P ½ · MIS 1 · else 0          normal hours = paid day × shift hours (8)
 *   ₹           paid day × day wage + OT h × OT rate an hour, the rates of the person's budget department and category
 *   department  of the person on THAT day (a transfer with a date moves the cost from that day on)
 * A day sheet (the same muster, one or a few days) merges into the month; a month sheet replaces it.
 */
import { catOf, deptsOfGroup, rotGroups, isRot } from './attendance';
import { plantDepts } from './deptPeople';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const up = (v) => String(v ?? '').trim().toUpperCase();
export const STATUSES = ['P-P', 'P-A', 'A-P', 'MIS', 'A-A', 'OFF'];
export const ST_LABEL = { 'P-P': 'Present', 'P-A': 'Half (2nd ½ absent)', 'A-P': 'Half (1st ½ absent)', MIS: 'Punch missing', 'A-A': 'Absent', OFF: 'Weekly off' };
export const ST_SHORT = { 'P-P': 'P', 'P-A': '½', 'A-P': '½', MIS: 'M', 'A-A': 'A', OFF: 'O' };
export const payOf = (st) => (st === 'P-P' || st === 'MIS' ? 1 : st === 'P-A' || st === 'A-P' ? 0.5 : 0);
export const SHIFT_HRS = 8;
const hrsOf = (v) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v ?? '').trim()); return m ? Number(m[1]) + Number(m[2]) / 60 : 0; };

/** the budget department of a list person on a date: the transfer in force that day, else the department now */
export function deptOn(m, date) {
  if (!m) return '';
  const mv = (Array.isArray(m.moves) ? m.moves : []).filter((x) => x && x.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!mv.length || !date) return m.bd || '';
  let bd = null;
  for (const x of mv) if (String(x.date) <= date) bd = x.to;
  if (bd != null) return bd || '';
  return mv[0].from || '';
}

/** persons → the head counts the server keeps with the month (same as parseMuster makes from the sheet) */
export function attFromPersons(persons, month) {
  const groups = {}; const dates = new Set();
  for (const p of persons || []) {
    const dept = up(p.d) || '—', sub = up(p.s) || '—';
    const cat = p.cat || catOf(p.co, p.k);
    const key = `${dept}|${sub}`;
    const g = groups[key] || (groups[key] = { dept, sub, heads: 0, cats: {}, days: {} });
    g.heads += 1; g.cats[cat] = (g.cats[cat] || 0) + 1;
    for (const [date, v] of Object.entries(p.x || {})) {
      if (!v || (month && date.slice(0, 7) !== month)) continue;
      const st = up(v[4]); if (!st) continue;
      dates.add(date);
      const day = g.days[date] || (g.days[date] = {});
      const o = day[cat] || (day[cat] = { p: 0, mis: 0, a: 0, off: 0, hrs: 0, ot: 0, wo: 0 });
      if (st === 'P-P') o.p += 1;
      else if (st === 'P-A' || st === 'A-P') { o.p += 0.5; o.a += 0.5; }
      else if (st === 'MIS') { o.p += 1; o.mis += 1; }
      else if (st === 'OFF') { o.off += 1; if (n(v[5]) > 0) o.wo += 1; }
      else o.a += 1;
      o.hrs += hrsOf(v[3]); o.ot += n(v[5]);
    }
  }
  const ds = [...dates].sort();
  return { month: month || (ds.length ? ds[ds.length - 1].slice(0, 7) : null), from: ds[0] || null, to: ds[ds.length - 1] || null, dates: ds, people: (persons || []).length, groups };
}

/** pack for the server: dates of the month and one row a person */
export function packRegister(persons, month) {
  const att = attFromPersons(persons, month);
  const ds = att.dates;
  const rows = (persons || []).map((p) => [p.c, p.n, p.co, p.d, p.s, p.g, p.k, p.cat || catOf(p.co, p.k), p.j, ds.map((d) => p.x?.[d] || null)]);
  return { att, rows, dates: ds };
}

/**
 * a day sheet into the month: the days it has replace those days, every other day stays; new people join.
 * → { persons, days[], added, changed, same }
 */
export function mergeDays(old, inc, month) {
  const map = new Map((old || []).map((p) => [p.c, { ...p, x: { ...(p.x || {}) } }]));
  const days = new Set();
  let added = 0, changed = 0, same = 0;
  for (const p of inc || []) {
    const ex = Object.entries(p.x || {}).filter(([d]) => !month || d.slice(0, 7) === month);
    ex.forEach(([d]) => days.add(d));
    let o = map.get(p.c);
    if (!o) { o = { ...p, x: {} }; map.set(p.c, o); added += 1; }
    else Object.assign(o, { n: p.n || o.n, co: p.co || o.co, d: p.d || o.d, s: p.s || o.s, g: p.g || o.g, k: p.k || o.k, cat: p.cat || o.cat, j: p.j || o.j });
    for (const [d, v] of ex) {
      const a = o.x[d];
      if (a && a[4] === v[4] && n(a[5]) === n(v[5]) && a[1] === v[1] && a[2] === v[2]) same += 1; else if (a) changed += 1;
      o.x[d] = v;
    }
  }
  // 31-12-2026: the daily report lists only the people who came (nobody absent in it) — the others of the rolls were absent that day
  let absent = 0; const DAY = [...days].sort();
  for (const d of DAY) {
    const came = (inc || []).filter((p) => p.x?.[d]); if (came.length < 50 || came.some((p) => p.x[d][4] === 'A-A')) continue;
    const here = new Set(came.map((p) => p.c)); const n0 = {}; for (const p of map.values()) for (const x of Object.keys(p.x)) if (x < d) n0[x] = (n0[x] || 0) + 1;
    const last = Object.keys(n0).filter((x) => n0[x] >= 50).sort().pop();   // the day before in the register: who stood there is still on the rolls
    for (const p of map.values()) { if (here.has(p.c)) continue; const was = p.x[d], b = was || p.x[last]; if (!b || was?.[4] === 'A-A') continue; p.x[d] = [b[0], was?.[1] || '', was?.[2] || '', '', 'A-A', 0]; absent += 1; }
  }
  return { persons: [...map.values()], days: DAY, added, changed, same, absent };
}

/** one cell changed by hand (status / OT / in / out); a list person not in the sheet is added from the list */
export function setCell(persons, code, date, patch, master) {
  let hit = false;
  const out = (persons || []).map((p) => {
    if (p.c !== code) return p;
    hit = true;
    const v = [...(p.x?.[date] || ['', '', '', '', '', 0])];
    if ('st' in patch) { v[4] = patch.st; if (patch.st === 'A-A') v[5] = 0; }   // absent: no OT
    if ('ot' in patch) v[5] = Math.max(0, Math.min(24, n(patch.ot)));
    if ('in' in patch) v[1] = patch.in;
    if ('out' in patch) v[2] = patch.out;
    const x = { ...(p.x || {}) };
    if (!v[4]) delete x[date]; else x[date] = v;
    return { ...p, x };
  });
  if (!hit) {
    const m = (master || {})[code];
    if (!m || !patch.st) return out;
    out.push({ c: code, n: m.name, co: m.company || '', d: m.dept || '', s: m.sub || '', g: m.desig || '', k: m.cadre || '', cat: m.cat || 'Unskilled', j: m.doj || '',
      x: { [date]: ['', patch.in || '', patch.out || '', '', patch.st, Math.max(0, n(patch.ot))] } });
  }
  return out;
}

/** the rates of a category in a department → { dw: ₹ a paid day, oh: ₹ an OT hour } */
export function ratesOf(c) {
  return { dw: c && n(c.wDiv) ? n(c.wage) / n(c.wDiv) : 0, oh: c && n(c.otDiv) ? (n(c.otRate) / n(c.otDiv) / 8) * (n(c.otX) || 1) : 0 };
}

/** a person on a day: paid, normal h, OT h, ₹ — department of that day */
export function cellCost(p, date, master, rateFor) {
  const v = p.x?.[date];
  const m = (master || {})[p.c] || null;
  const bd = deptOn(m, date) || p.bdx || '';
  const cat = m?.cat || p.cat || 'Unskilled';
  const st = v ? up(v[4]) : '';
  const pay = payOf(st);
  const ot = v ? n(v[5]) : 0;
  const mc = p.mc ? p.mc[date] || { w: 0, o: 0 } : null;   // 26-12-2026: HR's MIS
  const { dw, oh } = ratesOf(rateFor ? rateFor(cat, bd, p.k || m?.cadre) : null);
  return { code: p.c, name: m?.name || p.n, bd, auto: m?.auto || '', cat, st, pay, normal: pay * SHIFT_HRS, ot, wage: mc ? mc.w : pay * dw, otRs: mc ? mc.o : ot * oh, total: mc ? mc.w + mc.o : pay * dw + ot * oh, inList: !!m && !m.auto, v };
}

const zero = () => ({ n: 0, pres: 0, abs: 0, off: 0, pay: 0, normal: 0, ot: 0, otP: 0, wage: 0, otRs: 0, total: 0 });
const addC = (o, c) => { o.n += 1; if (c.pay > 0) o.pres += 1; if (c.st === 'A-A') o.abs += 1; if (c.st === 'OFF') o.off += 1; o.pay += c.pay; o.normal += c.normal; o.ot += c.ot; if (c.ot > 0) o.otP += 1; o.wage += c.wage; o.otRs += c.otRs; o.total += c.total; return o; };

/** a day: every person's row (on the rolls that day, or every list person with `all`) and the totals by department */
/** 29-12-2026: the departments that run all 7 days (their weekly off goes round) — utils/attendance isRot, from the register's people */
export function rotIds(persons, dates, master, depts) {
  const groups = {};
  for (const p of persons || []) for (const d of dates || []) { const st = up(p.x?.[d]?.[4]); if (!st) continue; const bd = deptOn((master || {})[p.c] || null, d) || p.bdx || ''; if (!bd) continue; const g = groups[bd] || (groups[bd] = { days: {} }), o = (g.days[d] || (g.days[d] = { x: { p: 0, off: 0 } })).x; o.p += payOf(st); if (st === 'OFF' || st === 'WO' || st === 'WOFF') o.off += 1; }
  const f = rotGroups({ groups, dates: dates || [] }); return new Set((depts || []).filter((d) => isRot(d, f[d.id])).map((d) => d.id));
}
export function dayRegister(persons, date, master, rateFor, { all = false } = {}) {
  const rows = [];
  const seen = new Set();
  for (const p of persons || []) { seen.add(p.c); if (p.x?.[date] || all) rows.push(cellCost(p, date, master, rateFor)); }
  if (all) for (const m of Object.values(master || {})) if (m.act !== false && !seen.has(m.code)) rows.push(cellCost({ c: m.code, n: m.name, cat: m.cat, x: {} }, date, master, rateFor));
  const D = new Map(); const T = zero();
  for (const r of rows) { if (!r.st) continue; const k = r.bd || ''; addC(D.get(k) || D.set(k, zero()).get(k), r); addC(T, r); }
  return { rows, D, T };
}

/** the month by department × day: { depts: Map(bd → { days: { date: totals }, t: totals }), days: { date: totals }, T } */
export function monthByDept(persons, dates, master, rateFor) {
  const depts = new Map(); const days = {}; const T = zero();
  for (const p of persons || []) {
    for (const d of dates || []) {
      if (!p.x?.[d]) continue;
      const c = cellCost(p, d, master, rateFor);
      const k = c.bd || '';
      const o = depts.get(k) || depts.set(k, { days: {}, t: zero() }).get(k);
      addC(o.days[d] || (o.days[d] = zero()), c); addC(o.t, c);
      addC(days[d] || (days[d] = zero()), c); addC(T, c);
    }
  }
  return { depts, days, T };
}

/**
 * 25-12-2026 (plant: "tumhare pass format bhi tha woh department se mapping hogi jo bachenge"): people of the sheet who are not
 * in the people list get their budget department from the sheet's DEPT · SUB-DEPT —
 *   1. learned: every list person of that same sheet group sits in one department → that one
 *   2. rule: the group's name matches exactly one budget department (MOULDING · PRODUCTION → Moulding Production …)
 * whoever is left (APPLIANS · ASSEMBLY could be any line) is "to place": grouped by sheet group, with the departments to pick.
 * 26-12-2026 (the plant's own list of people): a person the people list knows by the plant's department name (pd: Logistics,
 * App Store, IQC …) but could not put in ONE budget department goes by that name, not by HR's group of the sheet —
 * one department: placed ('plant'); a family: to place, grouped by the plant's name with the family's departments.
 * (A Logistics man was MOULDING · PRODUCTION in the sheet: the rule above put him in Moulding Production.)
 * → { eff: master + the auto ones ({ auto: 'learned' | 'rule' | 'plant' }), auto: [{ code, bd, how }], open: [{ key, dept, sub, plant, people[], options[] }] }
 */
export function autoPlace(persons, master, depts) {
  const M = master || {};
  const ids = new Set((depts || []).map((d) => d.id));
  const learned = {};
  for (const m of Object.values(M)) {
    if (m.act === false || !m.bd || !ids.has(m.bd)) continue;
    const k = `${up(m.dept)}|${up(m.sub)}`; (learned[k] || (learned[k] = new Set())).add(m.bd);
  }
  const eff = { ...M }; const auto = []; const open = new Map();
  for (const p of persons || []) {
    const m = M[p.c];
    if (m && m.bd && ids.has(m.bd)) continue;
    const fam = m?.pd ? plantDepts(m.pd, depts).map((d) => d.id) : [];   // the plant's own name for where he works
    const key = fam.length ? `PLANT|${up(m.pd)}` : `${up(p.d)}|${up(p.s)}`;
    const L = fam.length ? null : learned[key];
    let bd = '', how = '';
    if (fam.length === 1) { bd = fam[0]; how = 'plant'; }
    else if (fam.length > 1) { /* a family: to place below, with its departments */ }
    else if (L && L.size === 1) { bd = [...L][0]; how = 'learned'; }
    else {
      const opts = groupOptions(key, depts);
      if (opts.length === 1) { bd = opts[0]; how = 'rule'; }
    }
    const raw = { code: p.c, name: m?.name || p.n, company: p.co || '', dept: up(p.d), sub: up(p.s), desig: p.g || '', cadre: p.k || '', cat: m?.cat || p.cat || 'Unskilled', doj: p.j || '', act: true };
    // 26-12-2026: a person already in the people list keeps what the sheet does not say — placing him here sent the sheet's
    // empty DOJ (the attendance sheet has none) and blanked the one the plant's list had given
    const base = m ? Object.fromEntries(Object.entries(raw).filter(([k, v]) => k === 'code' || v !== '')) : raw;
    if (bd) { eff[p.c] = { ...(m || base), bd, auto: how }; auto.push({ code: p.c, bd, how, rec: base }); continue; }
    const g = open.get(key) || open.set(key, fam.length
      ? { key, dept: String(m.pd).trim(), sub: 'plant list', plant: true, people: [], options: fam }
      : { key, dept: up(p.d) || '—', sub: up(p.s) || '—', people: [], options: L ? [...L] : groupOptions(key, depts) }).get(key);
    g.people.push(base);
  }
  return { eff, auto, open: [...open.values()].sort((a, b) => b.people.length - a.people.length) };
}

/** the departments a sheet group could be (by the name rules of the budget) */
export function groupOptions(key, depts) { return deptsOfGroup(key, { depts }).map((d) => d.id); }
