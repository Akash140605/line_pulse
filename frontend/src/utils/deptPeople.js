/**
 * Department people (24-12-2026, plant: "har department me jo jo hain unki details bhi to dalni pdhegi jisse hm upload kren sheet to
 * apni apni jgh chle jayenge but hme manual bhi manage krna hoga … pehli bar plan ke according import excel preview … jo reh jayenge
 * unko manual department ka option").
 * The people of every budget department (Line-1, Line-2, DA QA Line-1 …), kept in the store 'budget_people':
 *   { people: { code: { code, name, company, dept, sub, desig, cadre, cat, doj, bd, act, by, at } }, log: [...] }
 * bd = the budget department id ('' = not placed yet), act = still working (false = left; never removed).
 * An Excel (attendance muster or any list with PAYCODE + NAME) is read in the browser; every person is placed:
 *   1. the sheet's own BUDGET DEPARTMENT / LINE column, when it names a budget department
 *   2. else where the person already sits in the list (a move made by hand is kept)
 *   3. else the department rule of DEPT · SUB-DEPT (utils/attendance deptsOfGroup) when it leads to one department only
 *   4. else not placed — the preview offers the departments the rule found (e.g. Line-1 / Line-2) to choose by hand
 */
import { catOf, deptsOfGroup } from './attendance';
import { cellDate } from './sheetRead';

const up = (v) => String(v ?? '').trim().toUpperCase();
const txt = (v) => String(v ?? '').trim();
export const normName = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export const PEOPLE_CATS = ['Unskilled', 'Semiskilled', 'Skilled', 'Team Lease'];

const CODE_H = ['PAYCODE', 'PAY CODE', 'EMP CODE', 'EMPCODE', 'EMPLOYEE CODE', 'CODE', 'USER ID'];
const BD_H = ['BUDGET DEPARTMENT', 'BUDGET DEPT', 'BUDGET DEPT.', 'LINE', 'LINE / DEPARTMENT', 'PLAN DEPARTMENT'];

/** rows of a sheet ([[cells]]) → [{ code, name, company, dept, sub, desig, cadre, cat, doj, bdName }] (one per code) */
export function readPeopleSheet(rows) {
  const hi = (rows || []).findIndex((r) => r && r.some((c) => CODE_H.includes(up(c))) && r.some((c) => up(c) === 'NAME'));
  if (hi < 0) throw new Error('No PAYCODE (or EMP CODE) and NAME heading found in this sheet');
  const H = rows[hi].map(up);
  const col = (ks) => { for (const k of ks) { const i = H.indexOf(k); if (i >= 0) return i; } return -1; };
  const c = { code: col(CODE_H), name: H.indexOf('NAME'), company: col(['COMPANY', 'CONTRACTOR']), dept: col(['DEPT', 'DEPARTMENT']), sub: col(['SUB-DEPT', 'SUB DEPT', 'SUB-DEPARTMENT', 'SUB DEPARTMENT']),
    desig: col(['DESIG', 'DESIGNATION']), st: col(['STATUS']), cadre: col(['CADRE', 'SKILL', 'SKILL LEVEL', 'CATEGORY']), doj: col(['DOJ', 'DATE OF JOINING']), bd: col(BD_H) };
  const at = (r, i) => (i >= 0 ? txt(r[i]) : '');
  const out = []; const seen = new Set();
  for (const r of rows.slice(hi + 1)) {
    if (!r) continue;
    const code = at(r, c.code); if (!code || seen.has(code)) continue; seen.add(code);
    const company = at(r, c.company), cadre = at(r, c.cadre);
    const cat = /TEAM\s*LEASE/i.test(company) ? 'Team Lease' : (PEOPLE_CATS.find((k) => k.toLowerCase() === cadre.toLowerCase()) || catOf(company, cadre));
    const dj = c.doj >= 0 ? (cellDate(r[c.doj]) || at(r, c.doj)) : '';
    out.push({ code, name: at(r, c.name), company, dept: up(at(r, c.dept)), sub: up(at(r, c.sub)), desig: at(r, c.desig), cadre, cat, doj: dj, bdName: at(r, c.bd), left: /^LEFT$/i.test(at(r, c.st)) });
  }
  if (!out.length) throw new Error('No person found under the heading');
  return out;
}

/** the budget department of a name written in a sheet (exact name, then the name without spaces / dashes) */
export function deptByName(name, depts) {
  const k = normName(name); if (!k) return null;
  return (depts || []).find((d) => normName(d.name) === k || normName(d.id) === k) || null;
}

/** where a person goes: { bd, how: 'sheet' | 'kept' | 'rule' | '', options: [dept ids] } */
export function placeOf(p, depts, prev) {
  const s = deptByName(p.bdName, depts);
  if (s) return { bd: s.id, how: 'sheet', options: [] };
  const ids = new Set((depts || []).map((d) => d.id));
  const sameGroup = prev && txt(prev.dept) === txt(p.dept) && txt(prev.sub) === txt(p.sub);
  if (prev?.bd && ids.has(prev.bd) && sameGroup) return { bd: prev.bd, how: 'kept', options: [] };
  const opts = deptsOfGroup(`${p.dept}|${p.sub}`, { depts }).map((d) => d.id);
  if (opts.length === 1) return { bd: opts[0], how: 'rule', options: [] };
  return { bd: '', how: '', options: opts };
}

const FIELDS = ['name', 'company', 'dept', 'sub', 'desig', 'cadre', 'cat', 'doj'];
/**
 * the preview of an import against the list kept: every person of the sheet with its status
 *   new (not in the list) · moved (another department) · changed (details) · back (was marked left) · gone (STATUS Left) · same
 * and left = people of the list (still working) who are not in the sheet.
 */
export function importPreview(list, master, depts) {
  const M = master || {};
  const rows = list.map((p) => {
    const prev = M[p.code] || null;
    const pl = placeOf(p, depts, prev);
    let status = 'same';
    if (p.left) status = prev && prev.act === false ? 'same' : 'gone';
    else if (!prev) status = 'new';
    else if (prev.act === false) status = 'back';
    else if ((prev.bd || '') !== pl.bd && pl.bd) status = 'moved';
    else if (FIELDS.some((k) => txt(prev[k]) !== txt(p[k]))) status = 'changed';
    return { ...p, bd: pl.bd, how: pl.how, options: pl.options, status, prevBd: prev?.bd || '' };
  });
  const inSheet = new Set(list.map((p) => p.code));
  const left = Object.values(M).filter((p) => p && p.act !== false && !inSheet.has(p.code));
  const count = (s) => rows.filter((r) => r.status === s).length;
  return { rows, left, n: { all: rows.length, new: count('new'), moved: count('moved'), changed: count('changed'), back: count('back'), same: count('same'), gone: count('gone'), left: left.length, open: rows.filter((r) => !r.bd && !r.left).length } };
}

/** the records to keep from a preview (bd as chosen on screen); markLeft: the people not in the sheet become left */
export function importRecords(pv, markLeft) {
  const set = pv.rows.map((r) => ({ code: r.code, name: r.name, company: r.company, dept: r.dept, sub: r.sub, desig: r.desig, cadre: r.cadre, cat: r.cat, doj: r.doj, bd: r.bd || '', act: !r.left }));
  if (markLeft) for (const p of pv.left) set.push({ code: p.code, act: false });
  return set;
}

/** the people of a department still working, counted per category → { total, cats: { Unskilled: n … } } */
export function deptHeads(master, bd) {
  const cats = {}; let total = 0;
  for (const p of Object.values(master || {})) {
    if (!p || p.act === false || (p.bd || '') !== (bd || '')) continue;
    total += 1; cats[p.cat || 'Unskilled'] = (cats[p.cat || 'Unskilled'] || 0) + 1;
  }
  return { total, cats };
}

/** the day's entry rows of a department from its people: one row per category the department has people in */
export function rowsFromPeople(master, bd, deptCats, time) {
  const h = deptHeads(master, bd);
  const cats = [...new Set([...(deptCats || []).filter(Boolean), ...Object.keys(h.cats)])];
  return cats.filter((c) => h.cats[c]).map((c) => ({ cat: c, qty: String(h.cats[c]), start: time.start, end: time.end }));
}

/** the list as sheet rows (download; it reads back as an import: the BUDGET DEPARTMENT column places everyone) */
export function peopleSheetRows(master, depts) {
  const nm = Object.fromEntries((depts || []).map((d) => [d.id, d.name]));
  return Object.values(master || {}).sort((a, b) => String(a.code).localeCompare(String(b.code), 'en', { numeric: true })).map((p) => ({
    PAYCODE: p.code, NAME: p.name || '', COMPANY: p.company || '', DEPT: p.dept || '', 'SUB-DEPT': p.sub || '', DESIG: p.desig || '', CADRE: p.cadre || p.cat || '',
    DOJ: p.doj || '', 'BUDGET DEPARTMENT': nm[p.bd] || '', STATUS: p.act === false ? 'Left' : 'Working',
  }));
}

/**
 * 24-12-2026 (plant: "jahan se attendance sheet upload krenge … sheets to di to bande to aa hi gye honge"): the people of an
 * attendance sheet already uploaded (Budget vs actual → attendance, api ?attp) as an import list — the same preview follows.
 */
export function listFromAttendance(persons) {
  const seen = new Set(); const out = [];
  for (const p of persons || []) {
    const code = String(p.c || '').trim(); if (!code || seen.has(code)) continue; seen.add(code);
    out.push({ code, name: String(p.n || ''), company: String(p.co || ''), dept: String(p.d || '').toUpperCase(), sub: String(p.s || '').toUpperCase(), desig: String(p.g || ''), cadre: String(p.k || ''), cat: p.cat || 'Unskilled', doj: p.j || '', bdName: '' });
  }
  return out;
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const payOf = (st) => (st === 'P-P' || st === 'MIS' ? 1 : st === 'P-A' || st === 'A-P' ? 0.5 : 0);
/**
 * 24-12-2026 (plant: "ek tab jisme calculation ho unke OT hour cost bagera"): every person of the month's punches with the
 * department of the people list — paid days, OT hours, wage ₹ and OT ₹ at the budget rate of that department and category
 * (rateFor(cat, bd) → { wage, wDiv, otRate, otDiv, otX } as the plan's columns).
 */
export function peopleCost(persons, master, rateFor) {
  const rows = [];
  for (const p of persons || []) {
    const m = (master || {})[p.c] || null;
    const bd = m?.bd || '';
    const cat = m?.cat || p.cat || 'Unskilled';
    const c = rateFor(cat, bd);
    const dw = c && num(c.wDiv) ? num(c.wage) / num(c.wDiv) : 0;
    const oh = c && num(c.otDiv) ? (num(c.otRate) / num(c.otDiv) / 8) * (num(c.otX) || 1) : 0;
    let days = 0, ot = 0, pres = 0, abs = 0;
    for (const v of Object.values(p.x || {})) { const st = v?.[4]; const pay = payOf(st); days += pay; ot += num(v?.[5]); if (pay > 0) pres += 1; if (st === 'A-A') abs += 1; }
    const wage = days * dw, otRs = ot * oh;
    rows.push({ code: p.c, name: m?.name || p.n, cat, bd, inList: !!m, days, pres, abs, ot, dayWage: dw, otHr: oh, wage, otRs, total: wage + otRs });
  }
  return rows;
}

/** every transfer kept with the people (newest first): { code, name, from, to, date, why, by, at } */
export function transfersOf(master) {
  const out = [];
  for (const p of Object.values(master || {})) for (const m of Array.isArray(p?.moves) ? p.moves : []) out.push({ code: p.code, name: p.name, ...m });
  return out.sort((a, b) => String(b.date || b.at).localeCompare(String(a.date || a.at)) || String(b.at).localeCompare(String(a.at)));
}
