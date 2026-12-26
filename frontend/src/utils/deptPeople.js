/**
 * Department people (24-12-2026, plant: "har department me jo jo hain unki details bhi to dalni pdhegi jisse hm upload kren sheet to
 * apni apni jgh chle jayenge but hme manual bhi manage krna hoga … pehli bar plan ke according import excel preview … jo reh jayenge
 * unko manual department ka option").
 * The people of every budget department (Line-1, Line-2, DA QA Line-1 …), kept in the store 'budget_people':
 *   { people: { code: { code, name, company, dept, sub, desig, cadre, cat, doj, pd, bd, act, by, at } }, log: [...] }
 * bd = the budget department id ('' = not placed yet), act = still working (false = left; never removed),
 * pd = the department in the plant's own words (26-12-2026: LINE-1, Logistics, App Store … from the plant's list).
 * An Excel (attendance muster or any list with PAYCODE + NAME) is read in the browser; every person is placed:
 *   1. the sheet's own BUDGET DEPARTMENT / LINE column, when it names a budget department
 *   2. else where the person already sits in the list (a move made by hand is kept)
 *   3. else the department rule of DEPT · SUB-DEPT (utils/attendance deptsOfGroup) when it leads to one department only
 *   4. else not placed — the preview offers the departments the rule found (e.g. Line-1 / Line-2) to choose by hand
 *
 * 26-12-2026 — the plant's own list (S.NO · PAY CODE · NAME · F/H NAME · COMPANY · DEPT · DOJ, 534 people; a file or pasted):
 *   · its DEPT column says where the person WORKS in the plant's words (LINE-1, App QA Line-2, Mould Store -1, Logistics …),
 *     not HR's DEPT · SUB-DEPT of the attendance sheet (40 "App Store" people are APPLIANS · ASSEMBLY / STORE / … there).
 *     A sheet with DEPT but no SUB-DEPT and no BUDGET DEPARTMENT column is read so: plantDepts() turns the plant's name
 *     into the budget department; a family (Logistics → Logistics L1 / L2 / the warehouses, App Store → DA Store L1 / L2,
 *     IQC → DA QA L1 / L2) is offered to choose, and a choice made before is kept.
 *   · a person already placed STAYS where the people list has him — the attendance sheet's group no longer moves him
 *     (it did when HR's group changed; HR's group is not where he works). Only a sheet that names his department does,
 *     and the plant's list only when it changed for him since the last list (a move made by hand in between stays).
 *   · the pay code of such a list comes from Excel as a number (12345): it is written as the attendance sheet writes it
 *     (012345), so the same person is one record.
 *   · a column the sheet does not have changes nothing (the plant's list has no DESIG / CADRE: the category of a person
 *     already in the list stays).
 */
import { catOf, deptsOfGroup } from './attendance';
import { cellDate } from './sheetRead';

const up = (v) => String(v ?? '').trim().toUpperCase();
const txt = (v) => String(v ?? '').trim();
export const normName = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export const PEOPLE_CATS = ['Unskilled', 'Semiskilled', 'Skilled', 'Team Lease'];

const CODE_H = ['PAYCODE', 'PAY CODE', 'EMP CODE', 'EMPCODE', 'EMPLOYEE CODE', 'CODE', 'USER ID'];
const PAY_LEN = 6;   // the attendance sheet writes the pay code with 6 digits (012345)
/** a pay code as the attendance sheet writes it: a number that lost its leading zeros in Excel gets them back */
export const payCode = (v) => { const c = txt(v).replace(/\.0+$/, ''); return /^\d{1,5}$/.test(c) ? c.padStart(PAY_LEN, '0') : c; };

/**
 * the plant's department names → which budget departments they mean (matched on the budget's own names, so another
 * month's sheet with the same names fits). [the plant's name, (match) → test of a budget department name]
 */
const PLANT_DEPTS = [
  [/^line[\s-]*([12])$/, (m) => new RegExp(`^line[\\s-]*${m[1]}$`, 'i')],
  [/^mould(ing)?(\s*prod(uction)?)?$/, () => /moulding\s*prod/i],
  [/^(mould(ing)?\s*)?maint/, () => /^maint/i],
  [/^tool\s*room$/, () => /tool\s*room/i],
  [/^sub\s*ass(embl)?y[\s-]*(line[\s-]*)?([12])$/, (m) => new RegExp(`sub\\s*ass.*${m[3]}\\s*$`, 'i')],
  [/^sub\s*ass(embl)?y$/, () => /sub\s*ass/i],
  [/^mould(ing)?\s*store[\s-]*(line[\s-]*)?([12])$/, (m) => new RegExp(`moulding\\s*store.*${m[3]}\\s*$`, 'i')],
  [/^mould(ing)?\s*store$/, () => /moulding\s*store/i],
  [/^(app|da|appliances?)\s*store[\s-]*(line[\s-]*)?([12])$/, (m) => new RegExp(`^da\\s*store.*${m[3]}\\s*$`, 'i')],
  [/^(app|da|appliances?)\s*store$/, () => /^da\s*store/i],
  [/^(app|da|appliances?)\s*qa[\s-]*(line[\s-]*)?([12])$/, (m) => new RegExp(`^da\\s*qa.*${m[3]}\\s*$`, 'i')],
  [/^(app|da|appliances?)\s*qa$|^iqc$/, () => /^da\s*qa/i],
  [/^mould(ing)?\s*qa[\s-]*(line[\s-]*)?([12])$/, (m) => new RegExp(`moulding\\s*qa.*${m[3]}\\s*$`, 'i')],
  [/^mould(ing)?\s*qa$/, () => /moulding\s*qa/i],
  [/^logistics?[\s-]*(line[\s-]*)?([12])$/, (m) => new RegExp(`^logistics.*${m[2]}\\s*$`, 'i')],
  [/^logistics?$/, () => /logistic|ware\s*house/i],
  [/^cutter$/, () => /^cutter/i],
  [/^house\s*keeping$/, () => /house\s*keep/i],
  [/^hr[\s-]*admin$|^hr$|^admin$/, () => /hr[\s-]*admin/i],
  [/^(mould(ing)?\s*)?deo$|^data\s*entry/, () => /\bdeo\b|data entry/i],
  [/^pantry/, () => /pantry/i],
];
/** the budget departments a plant department name means: [] unknown · one · several (a family to choose from) */
export function plantDepts(name, depts) {
  const k = txt(name).toLowerCase().replace(/\s+/g, ' ');
  if (!k) return [];
  const exact = deptByName(name, depts);
  if (exact) return [exact];
  for (const [rx, to] of PLANT_DEPTS) { const m = rx.exec(k); if (m) { const t = to(m); return (depts || []).filter((d) => t.test(txt(d.name))); } }
  return [];
}
const BD_H = ['BUDGET DEPARTMENT', 'BUDGET DEPT', 'BUDGET DEPT.', 'LINE', 'LINE / DEPARTMENT', 'PLAN DEPARTMENT'];

/** rows of a sheet ([[cells]]) → [{ code, name, company, dept, sub, desig, cadre, cat, doj, bdName }] (one per code) */
export function readPeopleSheet(rows) {
  const hi = (rows || []).findIndex((r) => r && r.some((c) => CODE_H.includes(up(c).replace(/\s+/g, ' '))) && r.some((c) => up(c) === 'NAME'));
  if (hi < 0) throw new Error('No PAYCODE (or EMP CODE) and NAME heading found in this sheet');
  const H = rows[hi].map((c) => up(c).replace(/\s+/g, ' '));   // "PAY⏎CODE" in one cell (pasted from Excel) is PAY CODE
  const col = (ks) => { for (const k of ks) { const i = H.indexOf(k); if (i >= 0) return i; } return -1; };
  const c = { code: col(CODE_H), name: H.indexOf('NAME'), company: col(['COMPANY', 'CONTRACTOR']), dept: col(['DEPT', 'DEPARTMENT']), sub: col(['SUB-DEPT', 'SUB DEPT', 'SUB-DEPARTMENT', 'SUB DEPARTMENT']),
    desig: col(['DESIG', 'DESIGNATION']), st: col(['STATUS']), cadre: col(['CADRE', 'SKILL', 'SKILL LEVEL', 'CATEGORY']), doj: col(['DOJ', 'DATE OF JOINING']), bd: col(BD_H),
    pd: col(['PLANT DEPARTMENT', 'PLANT DEPT', 'PLANT DEPT.', 'WORKING DEPARTMENT', 'WORKING DEPT']) };
  const at = (r, i) => (i >= 0 ? txt(r[i]) : '');
  // 26-12-2026: the plant's own list — DEPT is where the person works (no SUB-DEPT, no BUDGET DEPARTMENT column)
  const plantList = c.dept >= 0 && c.sub < 0 && c.bd < 0;
  // a column the sheet does not have stays undefined: it changes nothing of a person already in the list — and so does an
  // EMPTY cell (the attendance sheet has no DOJ: it blanked the DOJ the plant's list had given). A field is emptied by hand.
  const opt = (r, i, f = txt) => { if (i < 0) return undefined; const v = f(at(r, i)); return v === '' ? undefined : v; };
  const out = []; const seen = new Set();
  for (const r of rows.slice(hi + 1)) {
    if (!r) continue;
    const code = payCode(at(r, c.code)); if (!code || seen.has(code)) continue; seen.add(code);
    const company = at(r, c.company), cadre = at(r, c.cadre);
    // the category: from the company (Team Lease) or the CADRE column; a sheet without CADRE says nothing about it
    const cat = /TEAM\s*LEASE/i.test(company) ? 'Team Lease' : c.cadre >= 0 && cadre ? (PEOPLE_CATS.find((k) => k.toLowerCase() === cadre.toLowerCase()) || catOf(company, cadre)) : undefined;
    const dj = c.doj >= 0 ? (cellDate(r[c.doj]) || at(r, c.doj) || undefined) : undefined;
    out.push({ code, name: at(r, c.name), company: opt(r, c.company), dept: plantList ? undefined : opt(r, c.dept, up), sub: plantList ? undefined : opt(r, c.sub, up),
      desig: opt(r, c.desig), cadre: opt(r, c.cadre), cat, doj: dj, pd: plantList ? opt(r, c.dept) : opt(r, c.pd), bdName: at(r, c.bd), left: /^LEFT$/i.test(at(r, c.st)) });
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
  const kept = prev?.bd && ids.has(prev.bd) ? prev.bd : '';
  // 26-12-2026: the plant's own list names where the person works — one department: he goes there (a change in the list
  // moves him); a family (Logistics, App Store, IQC): the choice made before stays, else the family is offered
  if (p.pd) {
    const fam = plantDepts(p.pd, depts).map((d) => d.id);
    // the list says the same as the last time and the person has a place: that place stays, also one given by hand since
    // (a transfer made in the app, a Logistics man put in a department outside the family) — the list moves a person only
    // when the list itself changed for him. It took such a move back, and un-placed the one outside the family.
    if (fam.length && kept && prev?.pd && normName(prev.pd) === normName(p.pd)) return { bd: kept, how: 'kept', options: fam.includes(kept) ? [] : fam };
    if (fam.length === 1) return { bd: fam[0], how: 'sheet', options: [] };
    if (fam.length > 1) return kept && fam.includes(kept) ? { bd: kept, how: 'kept', options: [] } : { bd: '', how: '', options: fam };
  }
  // 26-12-2026: a person already placed stays (the attendance sheet's DEPT · SUB-DEPT is HR's group, not where he works —
  // it re-placed him when HR changed the group; only a sheet that names his department moves him now)
  if (kept) return { bd: kept, how: 'kept', options: [] };
  // not placed yet, the sheet does not say where he works, but the people list knows the plant's department (Logistics …):
  // that family is what is offered, not HR's group
  if (p.pd === undefined && prev?.pd) {
    const fam = plantDepts(prev.pd, depts).map((d) => d.id);
    if (fam.length === 1) return { bd: fam[0], how: 'rule', options: [] };
    if (fam.length > 1) return { bd: '', how: '', options: fam };
  }
  const opts = p.dept ? deptsOfGroup(`${p.dept}|${p.sub || ''}`, { depts }).map((d) => d.id) : [];
  if (opts.length === 1) return { bd: opts[0], how: 'rule', options: [] };
  return { bd: '', how: '', options: opts };
}

const FIELDS = ['name', 'company', 'dept', 'sub', 'desig', 'cadre', 'cat', 'doj', 'pd'];
/**
 * the preview of an import against the list kept: every person of the sheet with its status
 *   new (not in the list) · moved (another department) · changed (details) · back (was marked left) · gone (STATUS Left) · same
 * and left = people of the list (still working) who are not in the sheet.
 */
export function importPreview(list, master, depts) {
  const M = master || {};
  const rows = list.map((p0) => {
    // a person kept before with the pay code as a plain number (typed by hand): the same record, not a second one
    const short = String(p0.code).replace(/^0+(?=\d)/, '');
    const p = !M[p0.code] && short !== p0.code && M[short] ? { ...p0, code: short } : p0;
    const prev = M[p.code] || null;
    const pl = placeOf(p, depts, prev);
    let status = 'same';
    if (p.left) status = prev && prev.act === false ? 'same' : 'gone';
    else if (!prev) status = 'new';
    else if (prev.act === false) status = 'back';
    else if ((prev.bd || '') !== pl.bd && pl.bd) status = 'moved';
    else if (FIELDS.some((k) => p[k] !== undefined && txt(prev[k]) !== txt(p[k]))) status = 'changed';   // a column the sheet does not have is no change
    // shown in the preview: what the sheet does not say is what the list has (a new person: empty; the category Unskilled)
    const full = Object.fromEntries(FIELDS.map((k) => [k, p[k] !== undefined ? p[k] : (prev?.[k] ?? (k === 'cat' ? 'Unskilled' : ''))]));
    return { ...p, ...full, has: FIELDS.filter((k) => p[k] !== undefined), bd: pl.bd, how: pl.how, options: pl.options, status, prevBd: prev?.bd || '' };
  });
  const inSheet = new Set(list.map((p) => p.code));
  const left = Object.values(M).filter((p) => p && p.act !== false && !inSheet.has(p.code));
  const count = (s) => rows.filter((r) => r.status === s).length;
  return { rows, left, n: { all: rows.length, new: count('new'), moved: count('moved'), changed: count('changed'), back: count('back'), same: count('same'), gone: count('gone'), left: left.length, open: rows.filter((r) => !r.bd && !r.left).length } };
}

/** the records to keep from a preview (bd as chosen on screen); markLeft: the people not in the sheet become left */
export function importRecords(pv, markLeft) {
  // 26-12-2026: only what the sheet says is sent (r.has; an old preview row without it: every field) — the server keeps the
  // rest of a person already in the list; a new person gets the full row (the category at least)
  const set = pv.rows.map((r) => {
    const has = r.has ? new Set(r.status === 'new' ? FIELDS : r.has) : new Set(FIELDS);
    return { code: r.code, ...Object.fromEntries(FIELDS.filter((k) => has.has(k)).map((k) => [k, r[k]])), bd: r.bd || '', act: !r.left };
  });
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
    DOJ: p.doj || '', 'PLANT DEPARTMENT': p.pd || '', 'BUDGET DEPARTMENT': nm[p.bd] || '', STATUS: p.act === false ? 'Left' : 'Working',
  }));
}

/**
 * 24-12-2026 (plant: "jahan se attendance sheet upload krenge … sheets to di to bande to aa hi gye honge"): the people of an
 * attendance sheet already uploaded (Budget vs actual → attendance, api ?attp) as an import list — the same preview follows.
 */
const said = (v) => { const s = txt(v); return s === '' ? undefined : s; };
export function listFromAttendance(persons) {
  const seen = new Set(); const out = [];
  for (const p of persons || []) {
    const code = String(p.c || '').trim(); if (!code || seen.has(code)) continue; seen.add(code);
    // what the sheet does not say stays undefined (pd always; an empty DOJ / designation …): the people list keeps its own
    out.push({ code, name: String(p.n || ''), company: said(p.co), dept: said(p.d)?.toUpperCase(), sub: said(p.s)?.toUpperCase(), desig: said(p.g), cadre: said(p.k), cat: p.cat || undefined, doj: said(p.j), bdName: '' });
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
    const bd = m?.bd || p.bdx || '';
    const cat = m?.cat || p.cat || 'Unskilled';
    const c = rateFor(cat, bd, p.k || m?.cadre);
    const dw = c && num(c.wDiv) ? num(c.wage) / num(c.wDiv) : 0;
    const oh = c && num(c.otDiv) ? (num(c.otRate) / num(c.otDiv) / 8) * (num(c.otX) || 1) : 0;
    let days = 0, ot = 0, pres = 0, abs = 0;
    for (const v of Object.values(p.x || {})) { const st = v?.[4]; const pay = payOf(st); days += pay; ot += num(v?.[5]); if (pay > 0) pres += 1; if (st === 'A-A') abs += 1; }
    const mc = p.mc ? Object.entries(p.mc).filter(([d]) => p.x?.[d]).map(([, c1]) => c1) : null;   // 26-12-2026: HR's MIS
    const wage = mc ? mc.reduce((t, c1) => t + c1.w, 0) : days * dw, otRs = mc ? mc.reduce((t, c1) => t + c1.o, 0) : ot * oh;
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
