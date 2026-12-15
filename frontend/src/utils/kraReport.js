/**
 * kraReport.js — 15-12-2026 (plant: "KPI Nov-26 jaisi report generate kar do, jo data mil raha hai"): the plant's monthly Production KPI
 * sheet — one sheet per line, one row per KRA, for every day Plan · Actual · % achieved (as in KPI-Nov-26.xlsx), and the
 * month at the end. The MES fills what it knows; a KRA the MES does not have (Lot closure, WIP, LOB, Conversion cost,
 * Manpower cost, TRC over 7 days) stays blank for the line in-charge to write.
 *
 * % achieved, as in the plant's sheet:  higher is better → actual ÷ plan · lower is better → plan ÷ actual
 *                                       scrap / loss minutes → 2 − actual ÷ plan
 */
import { buildXlsx, colName } from './xlsxWriter';
import { oleRange } from './ole';
import { buildKpiContext, computeKpis } from './kpiCalc';
import { kpiSetupOf, KPI_GROUPS, collsOfPage } from './kpiCatalog';
import { reworkRate, stdMpOf } from './lossCost';

/** the entry lists every KPI reads (api.kpiRecs) */
export const KRA_COLLS = [...new Set(KPI_GROUPS.flatMap((g) => collsOfPage(g.page)))];
const PLANT_OF = { 1: 'C-8', 2: 'C-8', 3: 'C-3', 4: 'C-2' };

const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** the KRA rows: sr, name, remarks, unit, weightage, kind of % (up | down | two), what the MES fills (key) */
export const KRA = [
  ['1', 'Production Qty Tgt Vs. Ach(%)', 'Mandatory', 'Numbers', 20, 'up', 'qty'],
  ['2', 'Productivity(Nos)-Unit Per Person Per Hour : UPPH', 'Mandatory', 'Numbers', 20, 'up', 'upph'],
  ['3', 'Manpower Cost', 'Optional', 'Rupees', null, 'up', null],
  ['4', 'Lot Closure (%)', 'Mandatory', 'Numbers', 5, 'up', null],
  ['5', 'Work In Progress (WIP), Floor wise not supervisor wise', 'Mandatory', 'Numbers', 5, 'up', null],
  ['5.a.', 'WIP > 7days', 'Mandatory', 'Numbers', null, 'up', null],
  ['5.b.', 'WIP > 30days', 'Mandatory', 'Numbers', null, 'up', null],
  ['6', 'Defect Rate % -Mandatory', 'Mandatory', '%', 10, 'down', 'defect'],
  ['7', 'UPH (Unit Per Hour)', 'Mandatory', 'Numbers', 15, 'up', 'uph'],
  ['8', 'Line of Balance (LOB)', 'Data to be taken from Production Engineering', '', null, 'up', null],
  ['9', 'OEE (Overall Equipment Efficiency)', 'Data to be taken from Production Engineering', '', null, 'up', 'oee'],
  ['10', 'First Hour Target Vs Achievement', 'Mandatory', 'Numbers', 15, 'up', 'first'],
  ['12.a.', 'TRC/Repair (In)', 'Mandatory', 'Numbers', 5, 'down', 'trcIn'],
  ['12.b.', 'TRC/Repair (Out)', 'Mandatory', 'Numbers', null, 'up', 'trcOut'],
  ['12.c.', 'TRC/Repair (Over 7days)', 'Mandatory', 'Numbers', null, 'up', null],
  ['13', 'Conversion Cost/Cost of Assembly', 'Mandatory', '', null, 'down', null],
  ['14', 'Part & Process Scrap/Rejection (% & INR)', 'Mandatory', '%', 5, 'two', 'scrap'],
  ['15', 'Production Loss Report', 'Mandatory', 'In Minutes', null, 'two', 'loss'],
];

/** % achieved of one plan / actual pair, as the plant's sheet works it out */
export function achieved(kind, plan, act) {
  const p = num(plan), a = num(act);
  if (p == null || a == null) return null;
  if (kind === 'two') return p > 0 ? 2 - a / p : null;
  if (kind === 'down') return a > 0 ? p / a : p >= 0 ? 1 : null;
  return p > 0 ? a / p : a === 0 ? 1 : null;
}

/**
 * one line's day: the KPI context and values of that line and day (utils/kpiCalc) and its hour rows →
 * { qty: [plan, act], upph, defect, uph, oee, first, trcIn, trcOut, scrap, loss } (null = nothing that day)
 */
export function dayCells({ X, V, rows = [], targets = {} }) {
  if (!X || !(X.qty > 0 || X.plannedMin > 0)) return null;
  const plan = X.planSum > 0 ? X.planSum : X.shiftPlan || null;
  const qty = X.qty || 0;
  const r = (v, d = 2) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
  const upph = V?.upmh?.value, uph = V?.uph?.value;
  const first = rows.filter((x) => !x.extra && !x.future && (num(x.shiftPlanQty) || num(x.planQty)) > 0).sort((a, b) => a.hour - b.hour)[0];
  const defects = (num(X.rejects) || 0) + (num(X.rework) || 0);
  return {
    qty: [plan, qty],
    // the target per man-hour / per running hour = the plan qty over the same hours (the plant's sheet: plan ÷ actual = qty plan ÷ qty)
    upph: [upph != null && qty > 0 && plan ? r((plan * upph) / qty) : null, r(upph)],
    defect: [targets.defect ?? 0.033, qty > 0 ? r(defects / qty, 4) : null],
    uph: [uph != null && qty > 0 && plan ? Math.round((plan * uph) / qty) : null, uph != null ? Math.round(uph) : null],
    oee: [targets.oee ?? 0.85, V?.ole?.value != null ? r(V.ole.value / 100, 4) : null],
    first: first ? [num(first.shiftPlanQty) || num(first.planQty), num(first.qty) || 0] : [null, null],
    trcIn: [qty > 0 ? r(qty * (targets.trc ?? 0.035), 2) : null, num(X.rework) || 0],
    trcOut: [num(X.rework) || 0, num(X.rework) || 0],
    scrap: [targets.scrap ?? 0.5, V?.rejpct?.value != null ? r(V.rejpct.value, 4) : null],
    loss: [targets.loss ?? 75, V?.lossmin?.value != null ? r(V.lossmin.value, 2) : null],
  };
}

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** the workbook: lines = [{ line, floor, cells: { 'YYYY-MM-DD': dayCells } }], days = ['YYYY-MM-DD'] */
export function buildKpiReport({ lines, days, title = 'Production Key Performance Indicators (KPI)' }) {
  const H = (v, s = 'hprHead') => ({ v, s });
  const sheets = lines.map(({ line, floor, cells }) => {
    const rows = [];
    const month = days.length ? `${MONTH[Number(days[0].slice(5, 7)) - 1]}-${days[0].slice(2, 4)}` : '';
    rows.push([{ v: title, s: 'hprTitle' }]);
    rows.push([{ v: `Generated by Dixon MES from the line data · ${days.length ? `${days[0]} to ${days[days.length - 1]}` : ''} · blank cells: not in the MES, to be written by the line`, s: 'hprNote' }]);
    const meta = [['Name *', ''], ['Employee Code *', ''], ['Designation *', ''], ['Production Line *', `Line-${line}`], ['Production Floor *', floor || ''], ['Reporting to', ''], ['Department', 'Production'], ['Month', month]];
    meta.forEach(([k, v]) => rows.push([{ v: k, s: 'hprLabel' }, { v, s: 'hprText' }]));
    rows.push([]);
    const head1 = [H('Sr. No.'), H('KRA (2025-26)'), H('Remarks'), H('Measuring Unit'), H('Weightage (%)'), H('Plan\n(Monthly)')];
    const head2 = [H(''), H(''), H(''), H(''), H(''), H('')];
    days.forEach((d, i) => {
      head1.push(H(`Day ${Number(d.slice(8, 10))} · ${d.slice(8, 10)}-${d.slice(5, 7)}`, 'hprHead'), H(''), H(''));
      head2.push(H(`Plan\n(Day ${i + 1})`), H(`Actual:Day ${i + 1}\n(Nos.)`), H(`Actual:Day ${i + 1}\n(% achieved)`));
    });
    head1.push(H('Month'), H(''), H(''));
    head2.push(H('Plan (month)'), H('Actual (month)'), H('% achieved'));
    const h1 = rows.length + 1; rows.push(head1); rows.push(head2);
    const merges = [];
    for (let c = 0; c < 6; c++) merges.push(`${colName(c)}${h1}:${colName(c)}${h1 + 1}`);
    for (let i = 0; i <= days.length; i++) { const c0 = 6 + i * 3; merges.push(`${colName(c0)}${h1}:${colName(c0 + 2)}${h1}`); }
    for (const [sr, name, rem, unit, wt, kind, key] of KRA) {
      const row = [{ v: sr, s: 'hprCenter' }, { v: name, s: 'hprTextB' }, { v: rem, s: 'hprText' }, { v: unit, s: 'hprCenter' }, { v: wt, s: 'hprInt' }, { v: null, s: 'hprCenter' }];
      const valS = key === 'oee' || key === 'defect' ? 'hprPct' : key === 'upph' || key === 'scrap' || key === 'loss' || key === 'trcIn' ? 'hprDec' : 'hprInt';
      let sp = 0, sa = 0, n = 0;
      days.forEach((d) => {
        const c = key ? cells?.[d]?.[key] : null;
        const [p, a] = c || [null, null];
        const ach = key ? achieved(kind, p, a) : null;
        row.push({ v: p, s: valS }, { v: a, s: valS }, { v: ach, s: 'hprPct' });
        if (p != null && a != null) { sp += p; sa += a; n += 1; }
      });
      // the month: totals for counts, averages for rates / %
      const sum = key === 'qty' || key === 'trcIn' || key === 'trcOut' || key === 'loss';
      const mp = n ? (sum ? sp : sp / n) : null, ma = n ? (sum ? sa : sa / n) : null;
      const rr = (v) => (v == null ? null : Math.round(v * 10000) / 10000);
      row.push({ v: rr(mp), s: valS === 'hprInt' ? 'hprIntB' : valS === 'hprPct' ? 'hprPctB' : 'hprDecB' }, { v: rr(ma), s: valS === 'hprInt' ? 'hprIntB' : valS === 'hprPct' ? 'hprPctB' : 'hprDecB' }, { v: key ? achieved(kind, mp, ma) : null, s: 'hprPctB' });
      rows.push(row);
    }
    rows.push([]);
    rows.push([null, { v: 'Prepared By', s: 'hprLabel' }, null, null, { v: 'Approved By', s: 'hprLabel' }]);
    rows.push([null, { v: 'Name :', s: 'hprText' }, null, null, { v: 'Name :', s: 'hprText' }]);
    rows.push([null, { v: 'Signature', s: 'hprText' }, null, null, { v: 'Signature', s: 'hprText' }]);
    const cols = [{ width: 7 }, { width: 44 }, { width: 18 }, { width: 11 }, { width: 10 }, { width: 10 }, ...days.flatMap(() => [{ width: 9 }, { width: 9 }, { width: 10 }]), { width: 11 }, { width: 11 }, { width: 11 }];
    return { name: `LINE-${line}`, cols, rows, merges, freezeRow: h1 + 1, freezeCol: 2, rowHeights: { [h1 + 1]: 30 } };
  });
  return buildXlsx(sheets);
}

/** the days of a period (at most 31) */
export function kraDays(start, end) {
  const out = []; for (let d = start; d <= end && out.length < 31; d = new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10)) out.push(d);
  return out;
}

/**
 * every line × day of the period worked out as the KPI pages do (utils/kpiCalc) → [{ line, floor, cells }].
 * D = useOleData answer, settings = line settings, recs = api.kpiRecs rows, plans = { date: Assembly plan }, cost = api.oleCost
 */
export function kraLines({ D, settings, ids, start, end, today, lastScans = {}, setup = {}, recs = {}, plans = {}, ui = {}, cost = null, plantOf = (l) => PLANT_OF[Number(l)] || '' }) {
  if (!D?.al) return [];
  const days = kraDays(start, end > today ? today : end);
  const tg = (id, def, f = (x) => x) => { const t = kpiSetupOf(setup, id).target; return t != null && t !== '' && Number.isFinite(Number(t)) ? f(Number(t)) : def; };
  const targets = { oee: tg('ole', 0.85, (x) => x / 100), scrap: tg('rejpct', 0.5), defect: 0.033, trc: 0.035, loss: 75 };
  return ids.map((l) => {
    const cells = {};
    for (const d of days) {
      try {
        const Rd = oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: d, end: d, today, nowMin: D.endMin, ids: [l], lastScans });
        const Xd = buildKpiContext({ R: Rd, lines: D.al.lines || [], ent: D.ent, ids: [l], start: d, end: d, recs, setup, plans, rate: Number(ui?.hpr?.rate ?? 65), otFrom: ui?.hpr?.otFrom || '18:00', reworkRs: reworkRate(cost), stdMp: { [l]: stdMpOf(cost, l) } });
        const Vd = computeKpis(Xd);
        const rows = (Rd?.days || []).flatMap((dd) => dd.byLine?.[l]?.rows || dd.byLine?.[String(l)]?.rows || []);
        cells[d] = dayCells({ X: Xd, V: Vd, rows, targets });
      } catch { cells[d] = null; }
    }
    return { line: l, floor: plantOf(l), cells };
  });
}

/** the file name: KPI-Nov-26.xlsx (KPI-Dec-26 (01-15).xlsx for part of a month) */
export function kraFileName(start, end) {
  const m = MONTH[Number(start.slice(5, 7)) - 1];
  const whole = start.slice(8, 10) === '01' && end.slice(0, 7) === start.slice(0, 7) && Number(end.slice(8, 10)) >= 28;
  return `KPI-${m}-${start.slice(2, 4)}${whole ? '' : ` (${start.slice(8, 10)}-${end.slice(8, 10)})`}.xlsx`;
}

/** the screen table of the Reports page: one row per line × KRA with the period's plan, actual and % achieved */
export function kraRows(lines, days) {
  const out = [];
  for (const L of lines) for (const [sr, name, , unit, , kind, key] of KRA) {
    if (!key) continue;
    let sp = 0, sa = 0, n = 0;
    for (const d of days) { const c = L.cells?.[d]?.[key]; if (c && c[0] != null && c[1] != null) { sp += c[0]; sa += c[1]; n += 1; } }
    const sum = key === 'qty' || key === 'trcIn' || key === 'trcOut' || key === 'loss';
    const p = n ? (sum ? sp : sp / n) : null, a = n ? (sum ? sa : sa / n) : null;
    const r = (v) => (v == null ? null : Math.round(v * 1000) / 1000);
    out.push({ line: `Line ${L.line}`, sr, kra: name, unit, days: n, plan: r(p), actual: r(a), ach: achieved(kind, p, a) == null ? null : Math.round(achieved(kind, p, a) * 1000) / 10 });
  }
  return out;
}
