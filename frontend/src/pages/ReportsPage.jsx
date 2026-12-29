import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, CheckSquare, Square, RotateCcw, Printer, Eye, Search, X } from 'lucide-react';
import HeaderBar, { segGroup, segBtn } from '../components/HeaderBar';
import { PeriodBar } from '../components/PeriodBar';
import { PageLoader } from '../components/Loader';
import XlsxPreview from '../components/XlsxPreview';
import { serverToday } from '../utils/serverTime';
import { useOleLines, groupNameOf } from '../components/OleParts';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { loadAutoTargets } from '../hooks/useAutoTargets';
import useUiSettings from '../hooks/useUiSettings';
import { buildHprSheets } from '../utils/hpr';
import { buildKpiXlsx, kpiFileName } from '../utils/kpiReport';
import { reworkXlsxSheet } from '../utils/reworkReport';
import { hprDataOf, kpiDataOf, rwkDataOf } from '../utils/reportData';
import { misData, misSheets, misFileName } from '../utils/qualityMis';
import { loadLastScans } from '../utils/lastScans';
import OleSource from '../components/OleSource';
import { REPORTS, dmy, pad, loadMasterRows, loadTargetRows, tableSheet, cellVal } from '../utils/reportDefs';
import { api } from '../api';
import { useAuth } from '../components/AuthGate';
import { reportsAllowed } from '../utils/uiSettings';
import useKpiSetup from '../hooks/useKpiSetup';
import { kraLines, kraRows, kraDays, kraFileName, buildKpiReport, KRA_COLLS } from '../utils/kraReport';
import ReportAccess from '../components/ReportAccess';
import { dprData, dprSheets, dprPrintHtml, custData, custSheets, daysOf, monthLabel, serialBook, serialSheets } from '../utils/prodReports';

/** 23-11-2026: the good scans with their serial numbers of some lines and days (serials.php, read only), 2 at a time */
async function loadSerials(days, ids, onStep) {
  const jobs = days.flatMap((d) => ids.map((l) => [d, l])); const S = {}; let done = 0;
  const one = async ([d, l]) => {
    const rows = []; let after = 0;
    for (let k = 0; k < 40; k += 1) {   // pages of the day (the server answers up to 50 000 rows a page)
      const a = await api.serials(l, d, after);
      rows.push(...(a?.rows || []));
      if (!a?.more || !a.rows?.length) break;
      after = a.lastId;
    }
    S[`${d}|${l}`] = rows; done += 1; onStep?.(done, jobs.length);
  };
  const q = [...jobs];
  await Promise.all([0, 1].map(async () => { while (q.length) await one(q.shift()); }));
  return S;
}

/*
 * Reports: pick a report, the period and the lines, switch columns on / off, see the first rows
 * and download it as Excel (formatted, with a title, filters and frozen header) or CSV. The admin's last choices
 * (columns of each report, lines) are kept in this browser.
 */
const card = 'rounded-xl border border-slate-200 bg-white shadow-sm';
const inp = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-semibold text-slate-900';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-fs-13 font-bold transition disabled:opacity-50';
const STORE = 'ems.reports';

const SRC_NAME = { oleDay: 'OLE', targets: 'Target' };

// 17-12-2026 (plant: "reports ka format woh kar do jo diya us type se"): the reports as one list — category, format, frequency,
// View / Download — as the plant's Production Reports page. Formatted = the plant's own Excel layouts; Data = tables of the MES data.
const META = {
  hpr: ['Production', 'Hourly'], kpi: ['Plant Reports', 'Daily / Monthly'], rwk: ['Quality', 'Hourly'], mis: ['Quality', 'Daily'],
  dpr: ['Production', 'Daily'], srl: ['Production', 'Daily'], kra: ['Plant Reports', 'Monthly'], cust: ['Production', 'Monthly'],
  oleDay: ['OLE', 'Daily'], oleHour: ['OLE', 'Hourly'], modelDay: ['Production', 'Daily'], losses: ['Down Time', 'Daily'],
  targets: ['Planning', 'Live'], master: ['Planning', 'Live'],
};
const FORMATTED = ['hpr', 'kpi', 'rwk', 'mis', 'dpr', 'srl', 'kra', 'cust'];
const readSaved = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { return {}; } };

export default function ReportsPage() {
  const today = serverToday();
  const ALL = useOleLines();
  const saved = readSaved();
  // 23-11-2026: the reports this login may open (the admin chooses them per login — "Who sees which report")
  const me = useAuth() || {};
  const isAdmin = me.role === 'admin';
  const { ui, save: saveUi } = useUiSettings();
  const KS = useKpiSetup();
  const allowed = reportsAllowed(ui, me.user, isAdmin);
  const LIST = allowed ? REPORTS.filter((r) => allowed.includes(r.id)) : REPORTS;
  const [rid0, setRid] = useState(saved.rid && REPORTS.some((r) => r.id === saved.rid) ? saved.rid : 'oleDay');
  const rid = LIST.some((r) => r.id === rid0) ? rid0 : (LIST[0]?.id || 'oleDay');
  const rep = REPORTS.find((r) => r.id === rid);
  const [access, setAccess] = useState(false);   // admin: the "who sees which report" table
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const [wantDl, setWantDl] = useState(null);   // a report to download as soon as it is made
  const [lines, setLines] = useState(() => (Array.isArray(saved.lines) && saved.lines.length ? saved.lines.filter((l) => ALL.includes(l)) : ALL));
  const [colsBy, setColsBy] = useState(() => saved.cols || {});
  const [made, setMade] = useState(null);   // { rid, from, to, lines } of the report on the screen
  const [ctx, setCtx] = useState(null);
  const [auto, setAuto] = useState(null);   // HPR: the automatic targets (the line screens' targets in force)
  const [err, setErr] = useState('');
  const [stepTxt, setStep] = useState('');   // serial numbers: line-days read so far
  const hprSet = ui.hpr || { rate: 65, otFrom: '18:00', otX: 2 };
  const on = colsBy[rid] || rep.cols.map((c) => c[0]);
  const keep = (patch) => { try { localStorage.setItem(STORE, JSON.stringify({ ...readSaved(), ...patch })); } catch { /* storage blocked */ } };
  const setCols = (list) => { const n = { ...colsBy, [rid]: list }; setColsBy(n); keep({ cols: n }); };
  useEffect(() => { keep({ rid, lines }); }, [rid, lines.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const quick = [
    ['This month', `${today.slice(0, 8)}01`, today],
    ['Last month', (() => { const d = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`; })(), (() => { const d = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, 0); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; })()],
    ['Today', today, today],
    ['01-08 → 31-10', `${today.slice(0, 4)}-08-01`, `${today.slice(0, 4)}-10-31`],
  ];
  const ids = useMemo(() => ALL.filter((l) => lines.includes(l)), [ALL.join(), lines.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const longRange = (new Date(to) - new Date(from)) / 86400000 > 100;

  const makeN = React.useRef(0);
  const make = async (id = rid) => {
    const rep = REPORTS.find((r) => r.id === id) || REPORTS[0];
    if (id !== rid) setRid(id);
    setErr(''); setCtx(null); setStep('');
    if (from > to) { setErr('"From" is after "To"'); return; }
    if (rep.maxDays && daysOf(from, to).length > rep.maxDays) { setErr(`This report is made for up to ${rep.maxDays} days at a time — select a shorter period.`); return; }
    const m = { rid: id, from, to, lines: ids, n: ++makeN.current };   // 29-12-2026: n = every ask reads anew — a second report of the same days got no data
    setMade(m);
    try {
      if (rep.hpr || rep.kpi) setAuto(await loadAutoTargets(false).catch(() => ({})) || {});
      if (rep.src === 'master') setCtx({ M: await loadMasterRows(ids) });
      else if (rep.src === 'targets') setCtx({ T: await loadTargetRows(ids) });
    } catch (e) { setErr(`Report could not be made: ${e.message}`); }
  };
  const needOle = made && REPORTS.find((r) => r.id === made.rid)?.src === 'ole';
  // HPR / KPI (21-11-2026): the day's last hour is counted only up to the line's actual last scan, read before the report is made
  const oleSeq = React.useRef(0);
  const onOle = async (c, e) => {
    if (e) setErr(e);
    if (!c) return;
    if (rep.dpr || rep.srl) {   // 23-11-2026: the serial numbers of every line and day (25-11-2026: also the serial list)
      const n = ++oleSeq.current;
      try {
        const S = await loadSerials(daysOf(made.from, made.to), made.lines, (k, all) => setStep(`${k} of ${all} line-days read`));
        if (n === oleSeq.current) setCtx({ ...c, S });
      } catch (e2) { if (n === oleSeq.current) setErr(`Serial numbers could not be read: ${e2.message}`); }
      return;
    }
    if (rep.kra) {   // 15-12-2026: the KPI (KRA) sheet also needs the entries, the Assembly plans and the cost rates
      const n = ++oleSeq.current;
      try {
        const days = kraDays(made.from, made.to > today ? today : made.to);
        const [lastScans, recs, plansL, cost] = await Promise.all([
          loadLastScans(c, today).catch(() => ({})),
          api.kpiRecs(KRA_COLLS, made.from, made.to).then((j) => j?.rows || {}).catch(() => ({})),
          Promise.allSettled(days.map((d) => api.olePlan(d))),
          api.oleCost().then((r) => r?.cost || {}).catch(() => ({})),
        ]);
        const plans = {}; plansL.forEach((r, i) => { if (r.status === 'fulfilled' && r.value?.plan) plans[days[i]] = r.value.plan; });
        if (n === oleSeq.current) setCtx({ ...c, lastScans, kraX: { recs, plans, cost } });
      } catch (e2) { if (n === oleSeq.current) setErr(`KPI report could not be made: ${e2.message}`); }
      return;
    }
    if (!(rep.hpr || rep.kpi)) { setCtx(c); return; }
    const n = ++oleSeq.current;
    const lastScans = await loadLastScans(c, today).catch(() => ({}));
    if (n === oleSeq.current) setCtx({ ...c, lastScans });   // only the newest read lands
  };
  // HPR / SAWM KPI / hourly rework data: the plant-layout reports (utils/reportData.js, shared with Report compare)
  const hprData = useMemo(() => (rep.hpr ? hprDataOf(ctx, auto, hprSet) : null), [ctx, auto, rep.hpr, JSON.stringify(hprSet)]); // eslint-disable-line react-hooks/exhaustive-deps
  const kpiData = useMemo(() => (rep.kpi ? kpiDataOf(ctx, auto) : null), [ctx, auto, rep.kpi]);
  const kraD = useMemo(() => {
    if (!rep.kra || !made || !ctx?.kraX || !ctx.D) return null;
    const end = made.to > today ? today : made.to;
    const lines = kraLines({ D: ctx.D, settings: ctx.settings, ids: (made.lines || ctx.ids || []).map(String), start: made.from, end, today, lastScans: ctx.lastScans || {}, setup: KS.setup || {}, ...ctx.kraX, ui });
    const days = kraDays(made.from, end);
    return { lines, days, rows: kraRows(lines, days) };
  }, [rep.kra, made, ctx, KS.setup, ui, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const rwkData = useMemo(() => ((rep.rwk || rep.mis) && made ? rwkDataOf(ctx, made.from, made.to) : null), [ctx, made, rep.rwk, rep.mis]);
  // 25-11-2026: Quality MIS (IPQC daily, top defects with RCA, summary, hourly rework)
  const misD = useMemo(() => (rep.mis && made && rwkData && ctx?.R ? misData({ W: rwkData, R: ctx.R, ids: (made.lines || ctx.ids || []).map(String), rca: ctx.D?.ent?.rca || {}, from: made.from, to: made.to }) : null), [rep.mis, made, rwkData, ctx]);
  const dprD = useMemo(() => (rep.dpr && made && ctx?.S ? dprData(ctx.S, { from: made.from, to: made.to, ids: made.lines }) : null), [ctx, made, rep.dpr]);
  const custD = useMemo(() => (rep.cust && made && ctx?.R ? custData(ctx, made.from, made.to) : null), [ctx, made, rep.cust]);
  // 25-11-2026: Daily production — serial list (Summary + one sheet per line), one brand or all
  const [srlBrand, setSrlBrand] = useState('');
  const srlD = useMemo(() => (rep.srl && made && ctx?.S ? serialBook(ctx.S, { from: made.from, to: made.to, ids: made.lines, brand: srlBrand }) : null), [ctx, made, rep.srl, srlBrand]);
  // 23-11-2026: the serial pieces of a line-day against the pieces of the OLE screens (both from the good scans)
  const dprCheck = useMemo(() => {
    if (!dprD || !ctx?.R) return [];
    const out = [];
    for (const d of ctx.R.days || []) for (const l of made.lines) {
      const ole = (d.byLine?.[l]?.rows || []).reduce((a, r) => a + (r.future ? 0 : r.qty || 0), 0);
      const sr = dprD.find((x) => x.date === d.date && x.line === String(l))?.total || 0;
      if (ole !== sr) out.push(`Line ${l} ${dmy(d.date)}: ${sr} serials vs ${ole} qty`);
    }
    return out;
  }, [dprD, ctx, made]);
  const rows = useMemo(() => {
    if (!made || !ctx || made.rid !== rid) return null;
    if ((rep.hpr || rep.kpi) && !auto) return null;
    if (rep.dpr && !dprD) return null;
    if (rep.srl && !srlD) return null;
    if (rep.kra && !kraD) return null;
    try { return rep.rows(rep.hpr ? { ...ctx, H: hprData } : rep.kpi ? { ...ctx, K: kpiData } : rep.rwk ? { ...ctx, W: rwkData } : rep.mis ? { ...ctx, M: misD } : rep.dpr ? { ...ctx, P: dprD } : rep.srl ? { ...ctx, B: srlD } : rep.cust ? { ...ctx, C: custD } : rep.kra ? { ...ctx, KR: kraD } : ctx); } catch (e) { return []; }
  }, [ctx, made, rid, auto, hprData, kpiData, rwkData, misD, dprD, custD]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = rep.cols.filter((c) => on.includes(c[0]));
  // 14-12-2026: a decimal column shows 1.52, not 1.5191545574636725 (preview and CSV; the Excel cell keeps the full value with its format)
  const val = (c, r) => { const v = cellVal(c, r); return typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v; };
  const title = `${rep.name} · ${rep.src === 'ole' ? `${dmy(made?.from)} to ${dmy(made?.to)} · ` : ''}${(made?.lines || []).length === ALL.length ? 'All lines' : (made?.lines || []).map((l) => `Line ${l}`).join(', ')}`;
  const fileBase = `${rep.name.replace(/[^A-Za-z0-9 &-]/g, '').replace(/\s+/g, ' ').trim()} ${rep.src === 'ole' ? `${made?.from} to ${made?.to}` : today}`;

  // 23-11-2026: Daily production report on paper — one A4 page per line and day, printed from a hidden frame
  const printDpr = () => {
    const f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    const doc = f.contentWindow.document; doc.open(); doc.write(dprPrintHtml(dprD || [])); doc.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } finally { setTimeout(() => f.remove(), 60000); } }, 300);
  };
  // 17-12-2026 (plant: "view karne par bhi waise hi dikhao jaise download hoti hai"): the report's file, made once —
  // the download saves it and View draws the very same file
  const fileOf = () => {
    if (rep.hpr) { return [buildXlsx(buildHprSheets(hprData || [], hprSet)), `HPR ${made?.from} to ${made?.to}.xlsx`]; }
    if (rep.kpi) { return [buildKpiXlsx(kpiData || []), kpiFileName(made?.to || today)]; }
    if (rep.dpr) { return [buildXlsx(dprSheets(dprD || [])), `Daily production report ${made?.from} to ${made?.to}.xlsx`]; }
    if (rep.srl) { return [buildXlsx(serialSheets(srlD || { lines: [], total: 0 })), `Daily_Production_Lines${(made?.lines || []).join('')}_${made?.from}${made?.to !== made?.from ? `_${made?.to}` : ''}${srlBrand ? `_${srlD?.brand}` : ''}.xlsx`]; }
    if (rep.kra) { if (kraD) return [buildKpiReport({ lines: kraD.lines, days: kraD.days }), kraFileName(made.from, made.to > today ? today : made.to)]; return null; }
    if (rep.cust) { return [buildXlsx(custSheets(custD || {})), `Customer_wise_production_${monthLabel(made?.from || today)}${made?.from?.slice(0, 7) !== made?.to?.slice(0, 7) ? ` to ${monthLabel(made?.to)}` : ''}.xlsx`]; }
    if (rep.mis) { if (misD) return [buildXlsx(misSheets(misD, rwkData)), misFileName(made.to)]; return null; }
    if (rep.rwk) { return [buildXlsx([reworkXlsxSheet(rwkData || { rows: [], hours: [], totals: { total: 0, rs: 0, hours: {} } })]), `Hourly rework data ${made?.from} to ${made?.to}.xlsx`]; }
    return [buildXlsx([tableSheet(rep, rows, cols, title, `Dixon MES · made ${dmy(today)} · ${rows.length} rows`)]), `${fileBase}.xlsx`];
  };
  const excel = () => { const f = fileOf(); if (f) downloadXlsx(f[0], f[1]); };
  // the file on the screen (made again when the report or its columns change)
  const viewFile = useMemo(() => { try { return rows && rows.length ? fileOf() : null; } catch { return null; } }, [rows, cols.map((c) => c[0]).join(), srlBrand]); // eslint-disable-line react-hooks/exhaustive-deps
  const csv = () => {
    const q = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const text = [cols.map((c) => q(c[1])).join(','), ...rows.map((r) => cols.map((c) => q(val(c, r))).join(','))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' })); a.download = `${fileBase}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // Download Excel from the list: the report is made, then saved once its rows are in
  useEffect(() => { if (wantDl && rows && made?.rid === wantDl && rows.length) { setWantDl(null); excel(); } }, [wantDl, rows]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (wantDl && (err || (rows && made?.rid === wantDl && !rows.length))) setWantDl(null); }, [err, rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const cats = ['All', ...[...new Set(LIST.map((r) => META[r.id]?.[0] || 'Other'))]];
  const shown = LIST.filter((r) => (cat === 'All' || (META[r.id]?.[0] || 'Other') === cat) && (!q.trim() || `${r.name} ${r.about || ''}`.toLowerCase().includes(q.trim().toLowerCase())));
  const groups = [['Formatted reports', 'Excel files in the plant\'s own layout', shown.filter((r) => FORMATTED.includes(r.id))], ['Data reports', 'tables of the MES data, downloaded as Excel', shown.filter((r) => !FORMATTED.includes(r.id))]];
  const th2 = 'border border-[#BFBFBF] bg-[#DDEBF7] px-2 py-1 text-left text-fs-14 font-bold text-[#1F3864]';
  const td2 = 'border border-[#D9D9D9] px-2 py-1 align-middle';
  const busy = made && !rows && !err;

  return (
    <div className="flex flex-col gap-3" aria-label="Reports page">
      {needOle && <OleSource key={`${made.n}|${made.from}|${made.to}|${made.lines.join()}`} start={made.from} end={made.to} ids={made.lines} onReady={onOle} />}
      {isAdmin && (
        <div className="flex justify-end">
          <button type="button" aria-expanded={access} onClick={() => setAccess((v) => !v)} className={`${btn} ${access ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'}`}>
            {access ? 'Close' : 'Who sees which report'}</button>
        </div>
      )}
      {isAdmin && access && <ReportAccess ui={ui} save={saveUi} reports={REPORTS} />}
      {!LIST.length && <div className={`${card} p-4 text-fs-14 font-semibold text-slate-600`}>No report is open for this login — the administrator chooses them (Reports → Who sees which report).</div>}
      {LIST.length > 0 && <>
      {/* 17-12-2026 (plant: "yeh filter ek jaisa sab mein dikhe"): the same filter bar as the dashboards — lines · period */}
      <HeaderBar label="Report filters">
        {ALL.length > 1 && <div className={segGroup} role="group" aria-label="Lines">
          <button type="button" aria-pressed={ids.length === ALL.length} onClick={() => setLines(ALL)} className={segBtn(ids.length === ALL.length, 'navy')}>{groupNameOf(ALL)}</button>
          {ALL.map((l) => { const o = ids.length === 1 && ids[0] === l; return <button key={l} type="button" aria-pressed={o} onClick={() => setLines([l])} className={segBtn(o, 'navy')}>Line {l}</button>; })}
        </div>}
        <PeriodBar header today={today} range={{ start: from, end: to }} setRange={(r) => { setFrom(r.start); setTo(r.end > today ? today : r.end); }} text={from === to ? dmy(from) : `${dmy(from)} – ${dmy(to)}`} busy={!!busy} />
      </HeaderBar>

      {/* every report in one table */}
      <section className={`${card} overflow-hidden`} aria-label="All reports">
        <div className="flex flex-wrap items-baseline gap-x-3 bg-[#1F4E79] px-3 py-2 text-white">
          <h2 className="text-fs-20 font-extrabold">All Reports</h2>
          <span className="text-fs-13 text-sky-100">production, quality and OLE reports · View shows a report here before you download it</span>
          <span className="ml-auto text-fs-14 font-bold">{from === to ? dmy(from) : `${dmy(from)} – ${dmy(to)}`}</span>
        </div>
        <div className="flex flex-wrap gap-1 border-b border-slate-200 p-2" role="tablist" aria-label="Category">
          <label className="relative order-last ml-auto"><Search size={14} className="pointer-events-none absolute left-2 top-2 text-slate-400" />
            <input type="search" aria-label="Find report" placeholder="Find report…" value={q} onChange={(e) => setQ(e.target.value)} className={`${inp} h-8 w-56 pl-7`} /></label>
          {(q || cat !== 'All') && <button type="button" onClick={() => { setQ(''); setCat('All'); }} className={`${btn} order-last h-8 border-red-200 bg-red-50 text-red-700`}><X size={14} />Reset</button>}
          {cats.map((c) => { const n = c === 'All' ? LIST.length : LIST.filter((r) => (META[r.id]?.[0] || 'Other') === c).length; return <button key={c} type="button" role="tab" aria-selected={cat === c} onClick={() => setCat(c)} className={`rounded border px-2 py-0.5 text-fs-13 font-bold ${cat === c ? 'border-[#1F4E79] bg-[#DDEBF7] text-[#1F3864]' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{c} {n}</button>; })}
        </div>
        <div className="overflow-x-auto">
          {/* 26-12-2026 phones: a report is a card (name, category · format · frequency, View / Download) — the 6-column table
              squeezed the name to one word a line and hid the buttons off-screen (lp-rep in the CSS) */}
          <table className="lp-rep w-full border-collapse text-fs-14" data-testid="rep-list">
            <colgroup><col style={{ width: 44 }} /><col /><col style={{ width: 140 }} /><col style={{ width: 130 }} /><col style={{ width: 140 }} /><col style={{ width: 290 }} /></colgroup>
            <thead><tr><th className={`${th2} w-10 text-center`}>#</th><th className={th2}>Report</th><th className={th2}>Category</th><th className={th2}>Format</th><th className={th2}>Frequency</th><th className={`${th2} text-right`}>Actions</th></tr></thead>
            <tbody>
              {!shown.length && <tr><td colSpan={6} className={`${td2} py-4 text-center text-slate-500`}>No report matches.</td></tr>}
              {(() => { let n = 0; return groups.map(([g, sub, list]) => list.length > 0 && (
                <React.Fragment key={g}>
                  <tr><td colSpan={6} className="border border-[#D9D9D9] bg-slate-100 px-2 py-1 text-fs-14"><b className="text-[#1F4E79]">{g}</b> <b className="text-[#2E75B6]">{list.length}</b> <span className="text-fs-13 text-slate-600">· {sub}</span></td></tr>
                  {list.map((r) => { n += 1; const sel = rid === r.id && made; const wait = busy && made?.rid === r.id; return (
                    <tr key={r.id} data-testid={`rep-row-${r.id}`} className={sel ? 'bg-[#EEF5FC]' : n % 2 ? 'bg-white' : 'bg-[#FAFBFD]'}>
                      <td className={`${td2} text-center text-slate-500`}>{n}</td>
                      <td className={`${td2} font-bold text-slate-900`} title={r.about}>{r.name}</td>
                      <td className={td2}>{META[r.id]?.[0] || 'Other'}</td>
                      <td className={td2}><span className="rounded border border-emerald-300 bg-emerald-50 px-1.5 text-fs-12 font-bold text-emerald-800">Excel</span>{r.dpr && <span className="ml-1 rounded border border-red-200 bg-red-50 px-1.5 text-fs-12 font-bold text-red-700">Print</span>}</td>
                      <td className={td2}>{META[r.id]?.[1] || 'Daily'}</td>
                      <td className={`${td2} whitespace-nowrap text-right`}>
                        <button type="button" data-testid={`rep-view-${r.id}`} disabled={!ids.length || wait} onClick={() => { setWantDl(null); make(r.id); }} className={`${btn} mr-1 h-8 border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}><Eye size={14} />View</button>
                        <button type="button" data-lp-xl="keep" data-testid={`rep-dl-${r.id}`} disabled={!ids.length || wait} onClick={() => { if (rows && made?.rid === r.id && made.from === from && made.to === to && made.lines.join() === ids.join()) { setRid(r.id); setTimeout(excel, 0); } else { setWantDl(r.id); make(r.id); } }} className={`${btn} h-8 border-[#2E75B6] bg-[#2E75B6] text-white hover:bg-[#1F4E79]`}><Download size={14} />{wait && wantDl === r.id ? 'Making…' : 'Download Excel'}</button>
                      </td>
                    </tr>); })}
                </React.Fragment>)); })()}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-200 px-3 py-1 text-fs-12 text-slate-500">{LIST.length} reports · View shows a report here before you download it</div>
      </section>

      {made && (
      <section className={`${card} p-3`} aria-label="Report settings">
        {rep.src === 'ole' && longRange && <p className="mt-2 text-fs-12 font-semibold text-amber-800">A long period may take longer to load.</p>}
        <div className="mt-3 border-t border-slate-200 pt-3">
          <div className="flex flex-wrap items-center gap-2 text-fs-13 font-bold text-slate-700">Columns · <span className="text-slate-900">{rep.name}</span>
            <button type="button" className="text-fs-12 font-bold text-blue-700 hover:underline" onClick={() => setCols(rep.cols.map((c) => c[0]))}>All</button>
            <button type="button" className="text-fs-12 font-bold text-blue-700 hover:underline" onClick={() => setCols(rep.cols.slice(0, 2).map((c) => c[0]))}>None</button>
            <button type="button" className="inline-flex items-center gap-1 text-fs-12 font-bold text-slate-500 hover:underline" onClick={() => setCols(rep.cols.map((c) => c[0]))}><RotateCcw size={12} />Default</button>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Columns">
            {rep.cols.map((c) => { const o = on.includes(c[0]); return (
              <button key={c[0]} type="button" aria-pressed={o} onClick={() => setCols(o ? on.filter((x) => x !== c[0]) : rep.cols.map((y) => y[0]).filter((k) => k === c[0] || on.includes(k)))}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-fs-12 font-bold ${o ? 'border-blue-300 bg-blue-50 text-blue-900' : 'border-slate-200 bg-white text-slate-400'}`}>{o ? <CheckSquare size={13} /> : <Square size={13} />}{c[1]}</button>
            ); })}
          </div>
        </div>
      </section>)}

      {err && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-fs-13 font-semibold text-red-800">{err}</div>}
      {made && !rows && !err && <PageLoader label={`Making "${rep.name}"`} sub={rep.src === 'ole' ? `${dmy(made.from)} to ${dmy(made.to)}${(rep.dpr || rep.srl) && stepTxt ? ` · serial numbers: ${stepTxt}` : ''}` : ''} steps={['Connecting to the server', 'Reading the data', 'Working out the report', 'Preparing the table']} />}
      {rows && (
        <section className={`${card} p-4`} aria-label="Report preview">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-fs-16 font-extrabold text-slate-900">{title}</h3>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-fs-12 font-bold text-slate-700">{rows.length} rows · {cols.length} columns</span>
            {rep.dpr && dprD && <span className="rounded bg-sky-50 px-2 py-0.5 text-fs-12 font-bold text-sky-800">{dprD.length} sheets (one per line and day) · {dprD.reduce((a, d) => a + d.total, 0).toLocaleString('en-IN')} qty</span>}
            {rep.srl && srlD && <span className="rounded bg-sky-50 px-2 py-0.5 text-fs-12 font-bold text-sky-800" data-testid="srl-info">Summary + {srlD.lines.filter((l) => l.total).length} line sheets · {srlD.total.toLocaleString('en-IN')} scans</span>}
            {rep.srl && srlD && <label className="inline-flex items-center gap-1.5 text-fs-12 font-bold text-slate-700">Brand
              <select data-testid="srl-brand" value={srlBrand} onChange={(e) => setSrlBrand(e.target.value)} className="h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-semibold">
                <option value="">All brands</option>{srlD.brands.map((b) => <option key={b} value={b}>{b}</option>)}
              </select></label>}
            {rep.cust && custD && <span className="rounded bg-sky-50 px-2 py-0.5 text-fs-12 font-bold text-sky-800">Summery + {custD.customers.length} customer sheets · {custD.total.toLocaleString('en-IN')} qty</span>}
            <div className="ml-auto flex gap-2">
              <button type="button" onClick={excel} disabled={!rows.length || !cols.length} data-lp-xl="keep" title="Download as an Excel file (formatted)" data-testid="rep-excel" className={`${btn} border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800`}><Download size={15} />Excel</button>
              <button type="button" onClick={csv} disabled={!rows.length || !cols.length} className={`${btn} border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}><FileText size={15} />CSV</button>
              {rep.dpr && dprD && <button type="button" onClick={printDpr} disabled={!dprD.length} className={`${btn} border-slate-300 bg-white text-slate-800 hover:bg-slate-50`} data-testid="dpr-print"><Printer size={15} />Print</button>}
            </div>
          </div>
          {rep.dpr && dprCheck.length > 0 && <p className="mt-2 text-fs-12 font-semibold text-amber-800" data-testid="dpr-check">Qty differ from the line screens (one without a serial, or a serial scanned twice): {dprCheck.join(' · ')}</p>}
          {!rows.length ? <p className="mt-3 text-fs-14 text-slate-500">Nothing in this period for these lines.</p> : (
            // 17-12-2026: the very file the download saves, drawn as Excel shows it (every sheet, colours, merges)
            <div className="mt-3"><XlsxPreview bytes={viewFile?.[0]} /></div>
          )}
        </section>
      )}
      </>}
    </div>
  );
}
export { SRC_NAME };
