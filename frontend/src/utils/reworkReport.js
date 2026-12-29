/**
 * Hourly rework data (IPQC) — the plant's "Book1" sheet (20-11-2026): one row per day · line · stage · model · category ·
 * defect · root cause · action · operator feedback, with the pieces of every hour (09-10 … 20-21), the total and the loss in ₹ (pieces × ₹ per piece).
 * Built from the rework (and rejection) rows of the entry pages. Pure — tested in tests/reworkReport.calc.test.js.
 */
import { buildFacts } from './drill';
import { qualityFacts, NO_STATION } from './qdrill';
import { KPI_LINES } from './kpiStages';

export const RWK_RATE = 55;             // ₹ per piece (the sheet: 2 pcs = ₹110)
import { hourSpanLabel, SHIFT_PLANT } from './shift';
export const RWK_HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const p2 = (h) => String(h).padStart(2, '0');
// 08-12-2026 (plant: "13–14 must read 13:30"): the hour after lunch starts when lunch ends (plant day 09:00–21:00, lunch 13:00–13:30)
export const hourCol = (h, shift = SHIFT_PLANT) => { const l = h >= 0 && h < 24 ? hourSpanLabel(shift, h) : ''; return l.includes(':') ? l : `${p2(h)}-${p2((h + 1) % 24)}`; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (d) => MONTHS[Number(String(d).slice(5, 7)) - 1] || '';
/** "Line-1 C8" (the sheet's line names) */
export const lineName = (l) => { const k = KPI_LINES.find((x) => x.line === String(l)); return k ? k.label.replace(/\((.*)\)/, ' $1') : `Line-${l}`; };

/**
 * rows of the sheet. entries = OLE entries { "date|line|hour": entry }, stations = the admin's stations,
 * companyOf(model) = brand, kinds = ['rework'] or ['rework', 'reject'].
 * → { rows: [{ date, month, line, lineName, stage, brand, model, cat, defect, cause, action, hours: {h: n}, total, rs, dismantle, kind }], hours: [h…], totals }
 */
export function reworkSheet({ entries = {}, start = '', end = '', ids = null, stations = [], companyOf = () => '', kinds = ['rework', 'reject'], rate = RWK_RATE } = {}) {
  const facts = buildFacts({ entries, start, end, ids });
  const qf = kinds.flatMap((k) => qualityFacts(facts, k, stations));
  const m = new Map();
  for (const f of qf) {
    const stage = f.station && f.station !== NO_STATION ? f.station : '';
    const key = [f.date, f.line, stage, f.model, f.cat || '', f.dept || '', f.defect, f.cause || '', f.action || '', f.opfb || ''].join('|');
    const o = m.get(key) || { date: f.date, month: monthName(f.date), line: String(f.line), lineName: lineName(f.line), stage, brand: f.brand || companyOf(f.model) || '', model: f.model || '',
      cat: f.cat || '', dept: f.dept && f.dept !== 'Not set' ? f.dept : '', defect: f.defect, cause: f.cause || '', action: f.action || '', opfb: f.opfb || '', hours: {}, total: 0, dismantle: 0, kinds: new Set(), first: 99 };
    o.hours[f.hour] = (o.hours[f.hour] || 0) + f.value;
    o.total += f.value; o.dismantle += f.dismantle || 0; o.kinds.add(f.kind); o.first = Math.min(o.first, f.hour);
    m.set(key, o);
  }
  const rows = [...m.values()].sort((a, b) => a.date.localeCompare(b.date) || Number(a.line) - Number(b.line) || a.first - b.first || a.stage.localeCompare(b.stage) || a.defect.localeCompare(b.defect))
    .map((o, i) => ({ ...o, sr: i + 1, rs: o.total * rate, kind: [...o.kinds].join(' + ') }));
  const seen = new Set(RWK_HOURS);
  for (const r of rows) for (const h of Object.keys(r.hours)) seen.add(Number(h));
  const hours = [...seen].sort((a, b) => a - b);
  const totals = { total: rows.reduce((a, r) => a + r.total, 0), rs: rows.reduce((a, r) => a + r.rs, 0), dismantle: rows.reduce((a, r) => a + r.dismantle, 0), hours: Object.fromEntries(hours.map((h) => [h, rows.reduce((a, r) => a + (r.hours[h] || 0), 0)])) };
  return { rows, hours, totals };
}

/** grouped totals for the dashboard: by(rows, 'stage') → [{ key, total, rs, dismantle, n }] most first */
export function groupRows(rows, field) {
  const m = new Map();
  for (const r of rows) {
    const k = (typeof field === 'function' ? field(r) : r[field]) || 'Not given';
    const o = m.get(k) || { key: k, total: 0, rs: 0, dismantle: 0, n: 0 };
    o.total += r.total; o.rs += r.rs; o.dismantle += r.dismantle; o.n += 1; m.set(k, o);
  }
  return [...m.values()].sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
}

/** the department as the plant writes it (MOULDING QA, Prod, IQC, Sub-Assy) */
const DEPT_OUT = { 'moulding qa': 'MOULDING QA', 'sub assy': 'Sub-Assy', prod: 'Prod', iqc: 'IQC' };
const deptCell = (d) => DEPT_OUT[String(d || '').toLowerCase()] || d || '';

/** the sheet as an xlsx sheet (utils/xlsxWriter buildXlsx) — the layout of the plant file */
export function reworkXlsxSheet({ rows, hours, totals }, { title = 'Line Rejection', name = 'Hrly. Rework data(ipqc)' } = {}) {
  const colName = (i) => { let s = ''; i += 1; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
  // 28-11-2026: the columns of the plant's sheet (Line Rejection MIS): no Month, Department after Category, date 1-Nov-26
  const fixed = ['SR. NO.', 'DATE', 'Stage', 'Line', 'BRAND', 'MODEL', 'Category', 'Department', 'DEFECT DESCRIPTION', 'ROOT CAUSE', 'ACTION', 'OPERATOR FEEDBACK'];   // 29-12-2026: Operator feedback
  const nT = fixed.length;               // the Total column
  const lastHour = nT + hours.length;     // last hour column
  const rsCol = lastHour + 1;
  const xd = (d) => { const [y, m, dd] = d.split('-').map(Number); return (Date.UTC(y, m - 1, dd) - Date.UTC(1899, 11, 30)) / 864e5; };
  const head = [...fixed, 'Total', ...hours.map(hourCol), 'INR (Rs)'].map((v) => ({ v, s: 'head' }));
  const r1 = [{ v: title, s: 'title' }, ...Array(lastHour).fill({ v: '' }), { v: 'Loss', s: 'title' }];
  const r2 = [{ v: title, s: 'textBold' }, ...Array(nT - 1).fill({ v: '' }), { v: totals.total, s: 'rwIntB' }, ...hours.map((h) => ({ v: totals.hours[h] || null, s: 'rwIntB' })), { v: totals.rs, s: 'rwIntB' }];
  const body = rows.map((r) => [
    { v: r.sr, s: 'rwInt' }, { v: xd(r.date), s: 'rwDate' }, { v: String(r.stage || '').toUpperCase(), s: 'rwText' }, { v: r.lineName, s: 'rwText' },
    { v: String(r.brand || '').toUpperCase(), s: 'rwText' }, { v: r.model, s: 'rwText' }, { v: String(r.cat || '').toUpperCase(), s: 'rwText' }, { v: deptCell(r.dept), s: 'rwText' },
    { v: String(r.defect || '').toUpperCase(), s: 'rwText' }, { v: String(r.cause || '').toUpperCase(), s: 'rwText' }, { v: String(r.action || '').toUpperCase(), s: 'rwText' }, { v: String(r.opfb || '').toUpperCase(), s: 'rwText' }, { v: r.total, s: 'rwInt' },
    ...hours.map((h) => ({ v: r.hours[h] || null, s: 'rwInt' })), { v: r.rs, s: 'rwInt' },
  ]);
  return {
    name, cols: [7, 10, 22, 11, 12, 20, 12, 14, 30, 26, 18, 26, 7, ...hours.map(() => 6), 10].map((width) => ({ width })),
    rows: [r1, r2, head, ...body],
    merges: [`A1:${colName(lastHour)}1`, `A2:${colName(nT - 1)}2`],
    freezeRow: 3, headerRow: 3, autoFilter: body.length ? `A3:${colName(rsCol)}${3 + body.length}` : null,
  };
}
