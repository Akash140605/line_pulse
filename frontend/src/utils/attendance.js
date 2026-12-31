/**
 * Attendance sheet → Budget vs actual (19-12-2026, plant: "Att. till 18 Dec.xlsx — yse sheet hm upload kr skte hain, budget vs
 * actual aayega").
 * The plant's attendance muster (one row a person: PAYCODE, NAME, COMPANY, DEPT, SUB-DEPT, DESIG, CADRE … then for every day
 * DATE n, SHIFT n, IN n, OUT n, TOTAL n, STATUS n, OT n) is read in the browser and kept only as head counts — no names:
 *   group (DEPT · SUB-DEPT) → category (Unskilled / Semiskilled / Skilled / Team Lease) → day → present, MIS, absent, off, hours, OT h
 * Status: P-P present · P-A / A-P half a day · MIS punch missing (came in: counted present) · A-A absent · OFF weekly off.
 * Actual ₹ of a day = present × the category's day wage (budget column: wage ÷ wDiv) + OT hours × OT rate ÷ otDiv ÷ 8 × otX.
 * Budget = the budget of one working day of the departments of the group (utils/budget deptCalc) × the working days.
 */
import { cellDate } from './sheetRead';
import { deptCalc, colDay } from './budget';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const up = (v) => String(v ?? '').trim().toUpperCase();
const hrsOf = (v) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v ?? '').trim()); return m ? Number(m[1]) + Number(m[2]) / 60 : 0; };

/** the budget category of a person: Team Lease by company, else by cadre */
export function catOf(company, cadre) {
  if (/TEAM\s*LEASE/i.test(company)) return 'Team Lease';
  const c = up(cadre);
  if (c.startsWith('SEMI')) return 'Semiskilled';
  if (c.includes('SKILLED') && !c.startsWith('UN')) return 'Skilled';
  return 'Unskilled';
}

/** rows of the sheet ([[cells]]) → the kept summary { dates, people, groups: { key: { dept, sub, heads, cats, days } } } */
/** 31-12-2026: a PAYCODE is 6 digits; a sheet where Excel made it a number has lost its zeros in front (021456 → 21456) */
export const padCode = (v) => { const s = String(v ?? '').trim(); return /^\d{4,5}$/.test(s) ? s.padStart(6, '0') : s; };
export function parseMuster(rows) {
  const hi = (rows || []).findIndex((r) => r && r.some((c) => up(c) === 'PAYCODE') && r.some((c) => up(c) === 'NAME'));
  if (hi < 0) throw new Error('This is not the attendance sheet: no PAYCODE / NAME heading found');
  const H = rows[hi].map(up);
  const col = (k) => H.indexOf(k);
  const cDept = col('DEPT'), cSub = col('SUB-DEPT'), cCadre = col('CADRE'), cComp = col('COMPANY'), cCode = col('PAYCODE');
  const cName = col('NAME'), cDesig = col('DESIG'), cDoj = col('DOJ');
  if (cDept < 0 || cSub < 0) throw new Error('DEPT / SUB-DEPT columns not found');
  const blocks = [];   // per day number: the columns of DATE, STATUS, TOTAL, OT
  H.forEach((h, i) => {
    const m = /^DATE\s+(\d{1,2})\b/.exec(h);
    if (!m) return;
    const d = m[1]; const find = (k) => H.findIndex((x, j) => j > i && j < i + 9 && new RegExp(`^${k}\\s+${d}\\b`).test(x));
    blocks.push({ d: Number(d), date: i, status: find('STATUS'), total: find('TOTAL'), ot: find('OT'), shift: find('SHIFT'), in: find('IN'), out: find('OUT') });
  });
  if (!blocks.length) throw new Error('No day columns (DATE 1, STATUS 1 …) found');
  const groups = {}; const dates = new Set(); const seen = new Set(); let people = 0;
  const persons = [];   // 19-12-2026 (plant: "micro detail punch tk dekhna"): every person with every day's punch
  const cell = (r, i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
  for (const r of rows.slice(hi + 1)) {
    if (!r || !String(r[cCode] ?? '').trim()) continue;
    const code = padCode(r[cCode]); if (seen.has(code)) continue; seen.add(code); people += 1;
    const dept = up(r[cDept]) || '—', sub = up(r[cSub]) || '—';
    const cat = catOf(r[cComp], r[cCadre]);
    const key = `${dept}|${sub}`;
    const g = groups[key] || (groups[key] = { dept, sub, heads: 0, cats: {}, days: {} });
    g.heads += 1; g.cats[cat] = (g.cats[cat] || 0) + 1;
    const pr = { c: code, n: cell(r, cName), co: cell(r, cComp), d: dept, s: sub, g: cell(r, cDesig), k: cell(r, cCadre), cat, j: cell(r, cDoj), x: {} };
    persons.push(pr);
    for (const b of blocks) {
      const date = cellDate(r[b.date]); if (!date) continue;
      const st = up(b.status >= 0 ? r[b.status] : '');
      if (!st) continue;   // not on the rolls that day
      pr.x[date] = [cell(r, b.shift), cell(r, b.in), cell(r, b.out), cell(r, b.total), st, n(r[b.ot])];
      dates.add(date);
      const day = g.days[date] || (g.days[date] = {});
      const o = day[cat] || (day[cat] = { p: 0, mis: 0, a: 0, off: 0, hrs: 0, ot: 0, wo: 0 });
      if (st === 'P-P') o.p += 1;
      else if (st === 'P-A' || st === 'A-P') { o.p += 0.5; o.a += 0.5; }
      else if (st === 'MIS') { o.p += 1; o.mis += 1; }
      else if (st === 'OFF' || st === 'WO' || st === 'WOFF') { o.off += 1; if (b.ot >= 0 && n(r[b.ot]) > 0) o.wo += 1; }   // came on the weekly off: OT only
      else o.a += 1;
      o.hrs += b.total >= 0 ? hrsOf(r[b.total]) : 0;
      o.ot += b.ot >= 0 ? n(r[b.ot]) : 0;
    }
  }
  if (!people) throw new Error('No person found under the heading');
  const ds = [...dates].sort();
  // 29-12-2026: HR's sheet of the full month also brings the people who had already left: absent on every day, and their days stop before the
  // sheet does. They cost nothing and are nobody's people, so they are not kept (they stood as "Not placed" in the budget)
  const left = persons.filter((p) => { const d = Object.keys(p.x).sort(); return d.length && d[d.length - 1] < ds[ds.length - 1] && d.every((x) => p.x[x][4] === 'A-A'); });
  for (const p of left) {
    const k = `${p.d}|${p.s}`, g = groups[k]; people -= 1; g.heads -= 1; g.cats[p.cat] -= 1; if (!g.cats[p.cat]) delete g.cats[p.cat];
    for (const d of Object.keys(p.x)) g.days[d][p.cat].a -= 1; if (!g.heads) delete groups[k];
  }
  if (left.length) persons.splice(0, persons.length, ...persons.filter((p) => !left.includes(p)));
  return { left: left.map((p) => p.c), month: ds.length ? ds[ds.length - 1].slice(0, 7) : null, from: ds[0] || null, to: ds[ds.length - 1] || null, dates: ds, people, groups, persons };
}

/**
 * 26-12-2026 (plant: "24 department alag alag dikhao, ab mapping sahi ho gayi"): the people of the sheet in their OWN budget
 * department — the people list says it (Attendance & people), on the day (a transfer moves the cost from its date), not HR's
 * DEPT · SUB-DEPT, which could only say "Line-1 + Line-2". A person moved in the month is in two parts (counted as a head in
 * the last one). Somebody not in the list goes by HR's group when that is one department, else "Not placed".
 * → persons with d = '@<department id>', s = '', hr = HR's group, cat of the people list
 */
const onDay = (m, date) => {
  const mv = (Array.isArray(m?.moves) ? m.moves : []).filter((x) => x && x.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!mv.length) return m?.bd || '';
  let bd = null; for (const x of mv) if (String(x.date) <= date) bd = x.to;
  return bd != null ? bd || '' : mv[0].from || '';
};
export function placePersons(persons, people, plan, rate = null) {   // rate (cat, cadre) → the person's HR rate column (shiftRules hrRates)
  const ids = new Set((plan?.depts || []).map((d) => d.id)); const out = [];
  for (const p of persons || []) {
    const m = (people || {})[p.c]; const rule = deptsOfGroup(`${p.d}|${p.s}`, plan);
    const fall = rule.length === 1 ? rule[0].id : ids.has(p.bdx) ? p.bdx : '';
    const of = (d) => { const b = m ? onDay(m, d) : ''; return ids.has(b) ? b : fall; };
    const base = { ...p, hr: `${p.d} · ${p.s}`, cat: m?.cat || p.cat };
    if (rate) base.rt = rate(base.cat, p.k || m?.cadre);
    const parts = new Map();
    for (const [d, v] of Object.entries(p.x || {})) { const b = of(d); if (!parts.has(b)) parts.set(b, {}); parts.get(b)[d] = v; }
    if (!parts.size) parts.set(ids.has(m?.bd) ? m.bd : fall, {});
    const last = [...parts].sort((a, b) => Object.keys(a[1]).sort().pop()?.localeCompare(Object.keys(b[1]).sort().pop() || '') || 0).pop()[0];
    for (const [b, x] of parts) out.push({ ...base, d: `@${b}`, s: '', x, dn: (plan?.depts || []).find((d) => d.id === b)?.name || 'Not placed', part: b !== last });
  }
  return out;
}
/** the month's sheet as head counts of the budget departments (the same shape as the sheet's own groups) */
export function attOfPersons(att, persons) {
  const groups = {};
  for (const p of persons) {
    const key = `${p.d}|${p.s}`; const g = groups[key] || (groups[key] = { dept: p.d, sub: p.s, heads: 0, cats: {}, days: {} });
    if (!p.part) { g.heads += 1; g.cats[p.cat] = (g.cats[p.cat] || 0) + 1; }
    for (const [date, v] of Object.entries(p.x || {})) {
      const st = up(v[4]); if (!st) continue;
      const day = g.days[date] || (g.days[date] = {}); const o = day[p.cat] || (day[p.cat] = { h: 0, p: 0, mis: 0, a: 0, off: 0, hrs: 0, ot: 0, wo: 0 }); const p0 = o.p;
      if (st === 'P-P') o.p += 1; else if (st === 'P-A' || st === 'A-P') { o.p += 0.5; o.a += 0.5; } else if (st === 'MIS') { o.p += 1; o.mis += 1; }
      else if (st === 'OFF' || st === 'WO' || st === 'WOFF') { o.off += 1; if (n(v[5]) > 0) o.wo += 1; } else o.a += 1;
      o.hrs += hrsOf(v[3]); o.ot += n(v[5]); if (o.p > p0) o.h += 1; addCost(o, p.rt, o.p - p0, n(v[5]), p.mc ? p.mc[date] || { w: 0, o: 0 } : null);
    }
  }
  return { ...att, groups, placed: true };
}

/** the budget departments of a sheet group (by name; the plant's budget sheet names) */
const RULES = [
  [/^APPLIANS\|ASSEMBLY$/, /^line[\s-]*\d/i],
  [/\|SUB ASSEMBLY$/, /sub\s*ass/i],
  [/^APPLIANS\|STORE$/, /^da\s*store/i],
  [/^APPLIANS\|QUALITY$/, /^da\s*qa/i],
  [/\|LOGISTICS$/, /logistic|ware\s*house/i],
  [/^MOULDING\|PRODUCTION$/, /moulding\s*prod/i],
  [/^MOULDING\|STORE$/, /moulding\s*store/i],
  [/^MOULDING\|QUALITY$/, /moulding\s*qa/i],
  [/\|HOUSE ?KEEPING$/, /house\s*keep/i],
  [/\|(ADMIN|HRD|HR)$/, /hr[\s-]*admin/i],
  [/\|TOOL ROOM$/, /tool\s*room/i],
  [/\|MAINTENANCE$/, /maint/i],
  [/\|DATA ENTRY$/, /\bdeo\b|data entry/i],
];
export function deptsOfGroup(key, plan) {
  if (key.startsWith('@')) { const id = key.slice(1).split('|')[0]; return (plan?.depts || []).filter((d) => d.id === id); }   // placed by the people list
  const r = RULES.find(([g]) => g.test(key));
  return r ? (plan?.depts || []).filter((d) => r[1].test(d.name)) : [];
}

/** the budget column of a category: in the group's departments, else any department, else the first column */
export function rateCol(cat, depts, plan) {
  const lc = cat.toLowerCase();
  const find = (ds) => { for (const d of ds) { const c = (d.cols || []).find((x) => String(x.label).trim().toLowerCase() === lc && (n(x.wage) || n(x.otRate))); if (c) return c; } return null; };
  return find(depts) || find(plan?.depts || []) || plan?.depts?.[0]?.cols?.[0] || null;
}
/** the ₹ of a person's day at their own HR rate, kept in the head count (rw = wages, ro = OT) */
export function addCost(o, rt, pay, ot, mc = null) {
  if (mc) { o.rw = (o.rw || 0) + mc.w; o.ro = (o.ro || 0) + mc.o; return; }   // 26-12-2026: the day as HR's MIS costs it (utils/mis.js)
  if (!rt) return;
  o.rw = (o.rw || 0) + (n(rt.wDiv) ? (n(rt.wage) / n(rt.wDiv)) * pay : 0);
  o.ro = (o.ro || 0) + (n(rt.otDiv) ? (n(rt.otRate) / n(rt.otDiv) / 8) * ot * (n(rt.otX) || 1) : 0);
}
const costOf = (o, c) => {
  if (o.rw != null) return { wage: o.rw, ot: o.ro || 0 };   // every person at the HR rate of their cadre
  const wage = c && n(c.wDiv) ? (n(c.wage) / n(c.wDiv)) * o.p : 0;
  const ot = c && n(c.otDiv) ? (n(c.otRate) / n(c.otDiv) / 8) * o.ot * (n(c.otX) || 1) : 0;
  return { wage, ot };
};

/** the sheet against the month's budget → { rows, daily, workDays, t } */
const presentOf = (att, d) => Object.values(att.groups).reduce((s, g) => s + Object.values(g.days[d] || {}).reduce((a, o) => a + o.p, 0), 0);
/** the working days of a sheet: at least 30 % of its busiest day's people present (Sundays / holidays drop out) */
export function workDaysOf(att) {
  const dates = att?.dates || []; const P = new Map(dates.map((d) => [d, presentOf(att, d)])); const max = Math.max(0, ...P.values());
  return dates.filter((d) => max > 0 && P.get(d) >= 0.3 * max);
}
/**
 * 26-12-2026 (plant: "isme date range ka filter bhi do"): the sheet cut to the days from … to. The working days stay those of the whole
 * month (a range of one Sunday must not turn that Sunday into a working day), so the budget = working days of the range × a day's budget.
 */
/**
 * 29-12-2026 (plant: "budget me zaroori nahi sabka Sunday ko week off ho, moulding 24×7 chalti hai"): the groups whose weekly off goes round —
 * people on normal duty on at least half of the days the plant is off, and weekly offs on week days. { group key: true }
 */
export function rotGroups(att) {
  const out = {}; if (!att?.groups) return out; const W = new Set(att.workDays || workDaysOf(att)), off = (att.dates || []).filter((d) => !W.has(d)); if (!off.length) return out;
  for (const [k, g] of Object.entries(att.groups)) {
    const sum = (d, f) => Object.values(g.days[d] || {}).reduce((a, o) => a + n(o[f]), 0);
    const duty = off.filter((d) => sum(d, 'p') > 0).length, offs = Object.keys(g.days).filter((d) => W.has(d)).reduce((a, d) => a + sum(d, 'off'), 0);
    if (duty * 2 >= off.length && offs >= off.length) out[k] = true;
  }
  return out;
}
/** does the weekly off of a budget department go round? Set in the Budget plan ('rot' | 'sun'); else moulding production always, the others by the sheet */
export const isRot = (d, found = false) => (d?.woff === 'rot' ? true : d?.woff === 'sun' ? false : /moulding\s*prod/i.test(d?.name || '') || !!found);
export function cutAtt(att, range) {
  if (!att?.groups || !range) return att;
  const inR = (d) => d >= range.from && d <= range.to;
  const dates = (att.dates || []).filter(inR);
  return { ...att, dates, from: dates[0] || range.from, to: dates[dates.length - 1] || range.to, workDays: (att.workDays || workDaysOf(att)).filter(inR), rotG: att.rotG || rotGroups(att),
    groups: Object.fromEntries(Object.entries(att.groups).map(([k, g]) => [k, { ...g, days: Object.fromEntries(Object.entries(g.days).filter(([d]) => inR(d))) }])) };
}
/** every person's days cut to the range (the people stay in the list, also those with no day in it) */
export const cutPersons = (persons, range) => (!range || !persons ? persons : persons.map((p) => ({ ...p, x: Object.fromEntries(Object.entries(p.x || {}).filter(([d]) => d >= range.from && d <= range.to)) })));

/**
 * 28-12-2026 (plant: "absent plan ke basis par aayega"): absent = the people of the plan who are missing — plan − present of every working
 * day, 0 on a day with as many as the plan or more. More people on the roll than the plan are not absent. Not in the budget: the sheet's own.
 */
const shortOf = (hc, workDays, byDay, wa, due, rot = false) => { if (hc == null) return { days: wa, pct: due ? (wa / due) * 100 : 0 }; const days = workDays.reduce((s, d) => s + Math.max(0, hc - (rot ? byDay[d]?.off || 0 : 0) - (byDay[d]?.h || 0)), 0); return { days, pct: hc && workDays.length ? (days / (hc * workDays.length)) * 100 : 0 }; };
export const planAbsent = (plan, present) => Math.max(0, Math.round((Number(plan) || 0) - (Number(present) || 0)));
/**
 * 28-12-2026: the days whose sheet is not complete — uploaded while the people were still at work, so the OUT punch is missing for many (over
 * 30 % of those who came): no OT and no hours yet. 26-12-2026 stood as ₹ 1.9 lakh "saved" that way. Such a day is in no comparison with the
 * budget (its ₹, its people and its budget are left out) until its full sheet is uploaded.
 */
export function partialDays(att) {
  const c = {};
  for (const g of Object.values(att?.groups || {})) for (const [d, day] of Object.entries(g.days || {})) for (const o of Object.values(day)) { const x = c[d] || (c[d] = { p: 0, m: 0 }); x.p += n(o.p); x.m += n(o.mis); }
  return (att?.dates || []).filter((d) => c[d] && c[d].p >= 10 && c[d].m > c[d].p * 0.3).map((d) => ({ date: d, mis: c[d].m, p: c[d].p }));
}
/** the same for one person's list of punches (the register, OT & cost) */
export const partialOf = (persons) => {
  const c = {}; for (const p of persons || []) for (const [d, v] of Object.entries(p.x || {})) { const k = dayPay(up(v?.[4])); if (!k) continue; const x = c[d] || (c[d] = { p: 0, m: 0 }); x.p += k; if (up(v[4]) === 'MIS') x.m += 1; }
  return Object.keys(c).sort().filter((d) => c[d].p >= 10 && c[d].m > c[d].p * 0.3).map((d) => ({ date: d, mis: c[d].m, p: c[d].p }));
};
/** the people with the days that are not complete marked: they are shown, but not summed */
export const markPartial = (persons, partial) => (!persons || !partial?.length ? persons : persons.map((p) => ({ ...p, skip: new Set(partial.map((x) => x.date)) })));
export function attVsBudget(att, plan) {
  if (!att?.groups) return null;
  const partial = partialDays(att); const PD = new Set(partial.map((x) => x.date));
  const dates = (att.dates || []).filter((d) => !PD.has(d));
  const workDays = (att.workDays || workDaysOf(att)).filter((d) => !PD.has(d));   // a cut sheet brings the working days of its month
  const W = new Set(workDays), rotG = att.rotG || rotGroups(att);
  // sheet groups that fall on the same budget departments are one row (ADMIN + HRD → HR-Admin), so a budget counts once
  const buckets = new Map();
  for (const [key, g] of Object.entries(att.groups)) {
    const depts = deptsOfGroup(key, plan);
    const bk = depts.length ? depts.map((d) => d.id).sort().join(',') : `sheet:${key}`;
    const o = buckets.get(bk) || { key: bk, depts, groups: [] }; o.groups.push(g); if (rotG[key]) o.found = true; buckets.set(bk, o);
  }
  // every department of the plan has its row, also one nobody came to (26-12-2026: all 24)
  if (att.placed) for (const d of plan?.depts || []) if (!buckets.has(d.id)) buckets.set(d.id, { key: d.id, depts: [d], groups: [] });
  const rows = [...buckets.values()].map(({ key, depts, groups, found }) => {
    // a department that runs all seven days: every day somebody came is a working day of it — its budget counts the Sundays too
    const rot = depts.length > 0 && depts.every((d) => isRot(d, found));
    const days = rot ? dates.filter((d) => W.has(d) || groups.some((g) => Object.values(g.days[d] || {}).some((o) => o.p > 0 || o.wo > 0))) : workDays, WR = rot ? new Set(days) : W;
    const xs = depts.map((d) => deptCalc(d, plan));
    const bDay = xs.reduce((s, x) => s + x.wageDay + x.otDay, 0);
    const planHc = xs.reduce((s, x) => s + x.hc, 0);
    const planOtDay = depts.reduce((s, d) => s + (d.cols || []).reduce((a, c) => a + n(c.qty) * n(c.ot), 0), 0);
    const a = { p: 0, mis: 0, a: 0, off: 0, hrs: 0, ot: 0, wage: 0, otRs: 0 };
    const cats = {};
    const byDay = {};
    let heads = 0; let wp = 0, wa = 0;
    for (const g of groups) {
      heads += g.heads;
      for (const [cat, h] of Object.entries(g.cats)) { const cc = cats[cat] || (cats[cat] = { heads: 0, p: 0, a: 0, ot: 0, rs: 0, wage: 0, otRs: 0, pW: 0 }); cc.heads += h; }
      for (const [d, day] of Object.entries(g.days)) {
        if (PD.has(d)) continue;
        const bd = byDay[d] || (byDay[d] = { h: 0, p: 0, ot: 0, rs: 0, wo: 0, a: 0, off: 0, work: WR.has(d) });
        for (const [cat, o] of Object.entries(day)) {
          const c = rateCol(cat, depts, plan); const k = costOf(o, c);
          a.p += o.p; a.mis += o.mis; a.a += o.a; a.off += o.off; a.hrs += o.hrs; a.ot += o.ot; a.wage += k.wage; a.otRs += k.ot;
          const cc = cats[cat] || (cats[cat] = { heads: 0, p: 0, a: 0, ot: 0, rs: 0, wage: 0, otRs: 0, pW: 0 }); cc.p += o.p; cc.a += o.a; cc.ot += o.ot; cc.rs += k.wage + k.ot; cc.wage += k.wage; cc.otRs += k.ot; if (WR.has(d)) cc.pW += o.p;
          bd.h += o.h ?? o.p; bd.p += o.p; bd.ot += o.ot; bd.rs += k.wage + k.ot; bd.wo += n(o.wo); bd.a += o.a; bd.off += n(o.off);
          if (WR.has(d)) { wp += o.p; wa += o.a; }
        }
      }
    }
    const actual = a.wage + a.otRs;
    const budget = bDay * days.length;
    const pW = days.reduce((s, d) => s + (byDay[d]?.p || 0), 0);
    const name = depts.length ? depts.map((d) => d.name).join(' + ') : att.placed ? 'Not placed' : `${groups[0].sub} (${groups[0].dept})`;
    return { key, name, rot, days, workSet: WR, sl: depts.length ? Math.min(...depts.map((d) => plan.depts.indexOf(d))) + 1 : 999, sheet: groups.map((g) => `${g.dept} · ${g.sub}`), heads, depts, inBudget: depts.length > 0,
      // 31-12-2026: somebody of the sheet with no department yet ("Not placed") is paid too: his ₹ and days are in the actual of the plant —
      // they were in the wages, the OT and the running total but not in the Actual (₹ 90,70,482 beside ₹ 90,71,221)
      unplaced: !!att.placed && !depts.length, counted: depts.length > 0 || !!att.placed, planHc, planOtDay, bDay, a, actual, budget,
      variance: depts.length ? actual - budget : null, avgP: days.length ? pW / days.length : 0,
      absPct: wp + wa ? (wa / (wp + wa)) * 100 : 0, wp, wa, short: shortOf(depts.length ? planHc : null, days, byDay, wa, wp + wa, rot), otBudget: planOtDay * days.length, cats, byDay };
  }).sort((x, y) => Number(y.inBudget) - Number(x.inBudget) || y.actual - x.actual);
  const daily = dates.map((d) => {
    const o = rows.reduce((s, r) => { const b = r.counted && r.byDay[d]; return b ? { p: s.p + b.p, ot: s.ot + b.ot, rs: s.rs + b.rs } : s; }, { p: 0, ot: 0, rs: 0 });
    return { date: d, work: W.has(d), ...o, budget: rows.reduce((s, r) => s + (r.workSet.has(d) ? r.bDay : 0), 0) };
  });
  // only = the departments with a budget; else everybody counted (with the people not placed yet; a sheet group outside the plan is not)
  const s = (f, only) => rows.filter((r) => (only ? r.inBudget : r.counted)).reduce((t, r) => t + f(r), 0);
  const inB = rows.filter((r) => r.inBudget), open = rows.filter((r) => r.unplaced);
  const t = {
    people: att.people, days: dates.length, workDays: workDays.length,
    actual: rows.reduce((x, r) => x + r.actual, 0), actualIn: s((r) => r.actual), budget: s((r) => r.budget, true),
    wage: s((r) => r.a.wage), otRs: s((r) => r.a.otRs), ot: s((r) => r.a.ot), otBudget: s((r) => r.otBudget, true),
    manDays: s((r) => r.a.p), planManDays: s((r) => r.planHc * r.days.length, true),
    absPct: (() => { const p = s((r) => r.wp), a = s((r) => r.wa); return p + a ? (a / (p + a)) * 100 : 0; })(),   // working days only (holidays left out)
    mis: s((r) => r.a.mis), notIn: rows.filter((r) => !r.counted), unmappedRs: rows.reduce((x, r) => x + (r.counted ? 0 : r.actual), 0),
    unplacedRs: open.reduce((x, r) => x + r.actual, 0), unplacedN: open.reduce((x, r) => x + r.heads, 0),
    short: (() => { const days = inB.reduce((x, r) => x + r.short.days, 0), due = inB.reduce((x, r) => x + r.planHc * r.days.length, 0); return { days, pct: due ? (days / due) * 100 : 0 }; })(),
    planHc: inB.reduce((x, r) => x + r.planHc, 0), avgP: s((r) => r.avgP),
  };
  t.variance = t.actualIn - t.budget;
  // the categories over every row: people, man-days present, absent, OT h, ₹
  t.cats = {};
  for (const r of rows) for (const [c, o] of Object.entries(r.cats)) { const x = t.cats[c] || (t.cats[c] = { heads: 0, p: 0, a: 0, ot: 0, rs: 0 }); x.heads += o.heads; x.p += o.p; x.a += o.a; x.ot += o.ot; x.rs += o.rs; }
  return { rows, daily, workDays, t, partial };
}

/**
 * 21-12-2026 (plant: "budget jo maine sheets di thi uske according do … budget vs actual bhi"): budget vs actual laid out as the
 * plant's budget sheet — every department × Unskilled / Semiskilled / Skilled / Team Lease (the sheet's 4 columns by position;
 * Logistics' C-8 / Sai Warehouse / Bala Ji are the same 4) × Qty (people a day), Normal working hrs, OT hrs, Wages ₹, OT ₹ —
 * budget for the working days of the sheet against the attendance.
 */
// 28-12-2026 (plant: "isko unskilled semiskilled highly skilled jo hamari attendance hai uske according do"): the actual stands under the CADRE
// of the attendance sheet, Highly skilled on its own; Team Lease people too go by their cadre (Team Lease keeps the budget the sheet gives it)
export const SHEET_CATS = ['Unskilled', 'Semiskilled', 'Skilled', 'Highly skilled', 'Team Lease'];
/** the skill of a person: the CADRE of the attendance sheet, without one the class of the people list */
export function skillOf(p) {
  const c = up(p.k);
  if (c) return c.startsWith('HIGH') ? 'Highly skilled' : c.startsWith('SEMI') ? 'Semiskilled' : c.includes('SKILLED') && !c.startsWith('UN') ? 'Skilled' : 'Unskilled';
  return SHEET_CATS.includes(p.rt?.label) ? p.rt.label : p.cat || 'Unskilled';
}
/** the same people (same ₹, days, departments) under their skill */
export const bySkill = (persons) => (persons || []).map((p) => ({ ...p, cat: skillOf(p) }));
export function sheetView(R, plan) {
  if (!R) return null;
  const WD = R.workDays.length, hrs = n(plan?.hrs) || 8;
  const zero = () => ({ q: 0, hr: 0, ot: 0, wage: 0, otRs: 0 });
  const add = (x, y) => { for (const k of Object.keys(x)) x[k] += y[k] || 0; return x; };
  // budget departments nobody of the attendance sheet falls on stay in, with no actual (the sheet's 425 heads by its columns)
  const seen = new Set(R.rows.flatMap((r) => r.depts));
  const blank = (plan?.depts || []).filter((d) => !seen.has(d)).map((d) => ({ key: `plan:${d.id}`, name: d.name, depts: [d], cats: {}, inBudget: true, none: true }));
  const rows = [...R.rows.filter((r) => r.counted), ...blank].map((r) => {
    const B = SHEET_CATS.map(zero), A = SHEET_CATS.map(zero), wd = r.days?.length ?? WD;
    for (const d of r.depts) (d.cols || []).forEach((c, i) => {
      const k = [0, 1, 2, 4][Math.min(i, 3)]; const x = colDay(c);   // the budget sheet's 4 columns; it has none for Highly skilled
      add(B[k], { q: x.q, hr: x.q * hrs * wd, ot: x.q * n(c.ot) * wd, wage: x.wage * wd, otRs: x.ot * wd });
    });
    for (const [cat, o] of Object.entries(r.cats)) {
      const k = SHEET_CATS.findIndex((c) => c.toLowerCase() === String(cat).toLowerCase()); const kk = k < 0 ? 0 : k;
      add(A[kk], { q: wd ? (o.pW || 0) / wd : 0, hr: (o.p || 0) * hrs, ot: o.ot || 0, wage: o.wage || 0, otRs: o.otRs || 0 });
    }
    const tB = B.reduce((t, x) => add(t, x), zero()), tA = A.reduce((t, x) => add(t, x), zero());
    const sl = Math.min(...r.depts.map((d) => (plan?.depts || []).indexOf(d)).filter((i) => i >= 0));
    return { key: r.key, name: r.name, rot: !!r.rot, wd, none: !!r.none, unplaced: !!r.unplaced, sl: Number.isFinite(sl) ? sl + 1 : 999, B, A, tB, tA, budget: tB.wage + tB.otRs, actual: tA.wage + tA.otRs };
  }).sort((a, b) => a.sl - b.sl);
  const T = { B: zero(), A: zero() };
  for (const r of rows) { add(T.B, r.tB); add(T.A, r.tA); }
  T.budget = T.B.wage + T.B.otRs; T.actual = T.A.wage + T.A.otRs;
  return { rows, T, WD, hrs };
}

/** a person's punches packed for the store: [code, name, company, dept, sub, desig, cadre, cat, doj, days[] aligned to dates] */
export function packPersons(att) {
  const ds = att.dates || [];
  return (att.persons || []).map((p) => [p.c, p.n, p.co, p.d, p.s, p.g, p.k, p.cat, p.j, ds.map((d) => p.x[d] || null)]);
}
export function unpackPersons(rows, dates) {
  return (rows || []).map((a) => ({ c: a[0], n: a[1], co: a[2], d: a[3], s: a[4], g: a[5], k: a[6], cat: a[7], j: a[8], x: Object.fromEntries((dates || []).map((d, i) => [d, a[9]?.[i] || null]).filter(([, v]) => v)) }));
}

/** a status as a day of pay: P-P 1, P-A / A-P ½, MIS 1 */
export const dayPay = (st) => (st === 'P-P' || st === 'MIS' ? 1 : st === 'P-A' || st === 'A-P' ? 0.5 : 0);

/** one person over the period: present, absent, off, MIS, OT h, hours, ₹ (with the budget's rate of the category) */
export function personSum(p, plan, workDays) {
  const o = { p: 0, a: 0, off: 0, mis: 0, ot: 0, hrs: 0, rs: 0, wage: 0, otRs: 0, aW: 0 };
  const WS = new Set(workDays || []);
  const depts = deptsOfGroup(`${p.d}|${p.s}`, plan);
  const c = p.rt || rateCol(p.cat, depts, plan);
  const dw = c && n(c.wDiv) ? n(c.wage) / n(c.wDiv) : 0;
  const oh = c && n(c.otDiv) ? (n(c.otRate) / n(c.otDiv) / 8) * (n(c.otX) || 1) : 0;
  for (const [d, v] of Object.entries(p.x)) {
    if (p.skip?.has(d)) continue;
    const st = v[4]; const pay = dayPay(st);
    if (WS.has(d) && st !== 'OFF') o.aW += st === 'A-A' ? 1 : pay === 0.5 ? 0.5 : 0;
    o.p += pay; if (st === 'MIS') o.mis += 1; if (st === 'OFF') o.off += 1; else o.a += st === 'A-A' ? 1 : pay === 0.5 ? 0.5 : 0;
    o.ot += n(v[5]); o.hrs += hrsOf(v[3]); const w1 = p.mc ? p.mc[d]?.w || 0 : pay * dw, o1 = p.mc ? p.mc[d]?.o || 0 : n(v[5]) * oh; o.wage += w1; o.otRs += o1; o.rs += w1 + o1;
  }
  const due = (workDays || []).filter((d) => p.x[d] && p.x[d][4] !== 'OFF').length;
  o.due = due; o.absPct = due ? (o.aW / due) * 100 : 0; o.dayWage = dw; o.otHr = oh;
  return o;
}
