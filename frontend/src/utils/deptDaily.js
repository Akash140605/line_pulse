import { payOf } from './attRegister';
/**
 * 26-12-2026 (plant: "department apne users dekhega daily basis pr"): the pure parts of a department login's page.
 * data = api budget.php ?mine=YYYY-MM → { dates, people: [{ c, n, co, g, cat, bd, left, d: [dept per date], x: [cell per date] }] }
 * a day cell [shift, in, out, total, status, ot]
 */
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** the people of a day → { rows: [{ code, name, …, bd, v, st, ot }], T: { n, pres, half, abs, off, none, ot, otP } }; dept '' = all of the login's */
export function dayPeople(data, date, dept = '') {
  const i = (data?.dates || []).indexOf(date);
  const rows = [];
  for (const p of data?.people || []) {
    const bd = i >= 0 ? p.d?.[i] || '' : p.left ? '' : p.bd;
    if (!bd || (dept && bd !== dept)) continue;
    const v = i >= 0 ? p.x?.[i] || null : null;
    if (p.left && !v) continue;
    rows.push({ code: p.c, name: p.n, company: p.co, desig: p.g, cat: p.cat, now: p.bd, left: !!p.left, bd, v, st: v?.[4] || '', ot: n(v?.[5]) });
  }
  const T = { n: rows.length, pres: 0, abs: 0, off: 0, none: 0, ot: 0, otP: 0 };
  for (const r of rows) {
    if (payOf(r.st) > 0) T.pres += 1; else if (r.st === 'A-A') T.abs += 1; else if (r.st === 'OFF') T.off += 1; else if (!r.st) T.none += 1;
    T.ot += r.ot; if (r.ot > 0) T.otP += 1;
  }
  return { rows, T, onSheet: i >= 0 };
}
/** one person's month: { pres (paid days), abs, ot } */
export function monthOf(p) {
  const o = { pres: 0, abs: 0, ot: 0 };
  for (const v of p?.x || []) if (v) { o.pres += payOf(v[4]); if (v[4] === 'A-A') o.abs += 1; o.ot += n(v[5]); }
  return o;
}
/** the departments of a day still to check → { done, left: [ids] } */
export function checksOf(checks, date, ids) {
  const left = ids.filter((d) => !checks?.[`${date}|${d}`]);
  return { done: ids.length - left.length, left };
}
