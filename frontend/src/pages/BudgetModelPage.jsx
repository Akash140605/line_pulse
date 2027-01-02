import { niceTicks } from '../utils/axisTicks';
import { companyName } from '../utils/company';
import React, { useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import BudgetHead from '../components/BudgetHead';
import { useOleLines, useOleData } from '../components/OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { loadMaster } from '../hooks/useAutoTargets';
import useUiSettings from '../hooks/useUiSettings';
import { oleRange, oleSum, modelPerf, mpOfDay, oleConfig } from '../utils/ole';
import { masterAnyFor } from '../utils/targetMethods';
import { modelCost, lineRateOf } from '../utils/modelCost';
import { stdMpOf } from '../utils/lossCost';
import useBoxWidth from '../hooks/useBoxWidth';
import { planFor } from '../components/useBudgetAtt';
import { Pareto } from './BudgetDashPage';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { addDays } from '../utils/mainFilter';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * Model cost (19-12-2026, plant: "budget me model wise cost nikalo per hour machine ke according … master me cycle time hai
 * hi … plan vs actual model wise, standard wise proper"): every line's ₹ an hour (its budget department, else manpower ×
 * wage rate), every model's Std ₹/unit by the Model master cycle and Actual ₹/unit by its scans, and plan (Assembly plan)
 * against actual — qty and ₹. utils/modelCost.js does the sums.
 */
import { dmy } from '../utils/fmt';
import DateInput from '../components/DateInput';
import { monthLabel } from '../utils/budget';
const NAVY = '#1F3864', RED = '#B91C1C', GREEN = '#15803D', AMBER = '#B45309';
const i0 = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : Math.round(Number(v)).toLocaleString('en-IN'));
const r2 = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const r1 = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toFixed(1));
const lk = (v) => (v == null ? '—' : `₹ ${i0(v)}`);
const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '');
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const th = 'px-2 py-2 text-fs-12 font-bold whitespace-nowrap';
const daysOf = (a, b) => { const out = []; for (let d = a; d <= b && out.length < 62; d = addDays(d, 1)) out.push(d); return out; };

function Tile({ label, value, sub, color = NAVY }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-white px-3 py-2.5 shadow-sm" style={{ border: '1px solid #DCE3EC', borderTop: `3px solid ${color}` }}>
      <div className="text-fs-11 font-bold uppercase text-slate-500">{label}</div>
      <div className="font-extrabold tabular-nums" style={{ fontSize: 22, lineHeight: 1.15, color }}>{value}</div>
      {sub && <div className="text-fs-11 text-slate-500">{sub}</div>}
    </div>
  );
}

const wd = (d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${d}T12:00:00`).getDay()];
/** 21-12-2026: day by day — line cost (grey), actual cost of the models (red / green against the std), std cost of made (navy tick) */
function DayCost({ daily, height = 280 }) {
  const [ref, bw0] = useBoxWidth(900);
  const n = daily.length || 1;
  const W = Math.max(bw0, 56 + n * 34), H = height, P = { l: 72, r: 12, t: 22, b: 40 };
  const topV = Math.max(1, ...daily.map((d) => Math.max(d.lineCost, d.actCost, d.stdMade))), nice = niceTicks(topV);
  const max = Math.max(nice.top, topV * 1.08);
  const step = (W - P.l - P.r) / n, bw = Math.min(40, step * 0.7);
  const y = (v) => P.t + (H - P.t - P.b) * (1 - v / max);
  const fs = step >= 34 ? 12 : step >= 26 ? 11 : 10;
  const L = (v) => i0(v);
  return (
    <div ref={ref} style={{ width: '100%', overflowX: W > bw0 ? 'auto' : 'hidden' }}>
      <svg width={W} height={H} style={{ display: 'block' }} role="img" aria-label="Cost day by day">
        {nice.ticks.map((v) => <g key={v}><line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke="#EEF2F7" /><text x={P.l - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="#64748B">{L(v)}</text></g>)}
        {daily.map((d, i) => {
          const x = P.l + i * step + (step - bw) / 2; const ran = d.qty > 0 || d.lineCost > 0;
          const over = d.stdMade > 0 && d.actStd > d.stdMade;
          return (
            <g key={d.date}>
              <title>{`${dmy(d.date)} ${wd(d.date)}${ran ? ` · made ${i0(d.qty)}${d.planQty ? ` of plan ${i0(d.planQty)}` : ''} · line cost ₹ ${i0(d.lineCost)} · on models ₹ ${i0(d.actCost)} · std of made ₹ ${i0(d.stdMade)} · idle ₹ ${i0(d.idle)}${d.qty ? ` · ₹ ${r2(d.lineCost / d.qty)} a unit` : ''}` : ' · line did not run'}`}</title>
              <rect x={x} y={y(d.lineCost)} width={bw} height={Math.max(0, H - P.b - y(d.lineCost))} rx="4" fill="#E2E8F0" />
              <rect x={x + bw * 0.18} y={y(d.actCost)} width={bw * 0.64} height={Math.max(0, H - P.b - y(d.actCost))} rx="3" fill={over ? RED : GREEN} />
              {d.stdMade > 0 && <line x1={x + 2} x2={x + bw - 2} y1={y(d.stdMade)} y2={y(d.stdMade)} stroke={NAVY} strokeWidth="3" />}
              {d.qty > 0 && step >= 30 && <text x={x + bw / 2} y={y(Math.max(d.lineCost, d.actCost)) - 5} textAnchor="middle" fontSize={fs - 1} fontWeight="800" fill="#1F2937">₹ {(d.lineCost / d.qty).toFixed(1)}</text>}
              <text x={x + bw / 2} y={H - P.b + 16} textAnchor="middle" fontSize={fs + 1} fontWeight="800" fill={ran ? '#1F2937' : '#94A3B8'}>{d.date.slice(8, 10)}</text>
              <text x={x + bw / 2} y={H - P.b + 30} textAnchor="middle" fontSize={fs - 1} fill={ran ? '#64748B' : '#94A3B8'}>{wd(d.date)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function BudgetModelPage() {
  const ALL = useOleLines();
  const today = serverToday();
  const yest = addDays(today, -1);
  const [mode, setMode] = useState('yest');
  const [rng, setRng] = useState({ start: `${today.slice(0, 8)}01`, end: yest });
  const range = mode === 'yest' ? { start: yest, end: yest } : mode === 'today' ? { start: today, end: today } : mode === 'month' ? { start: `${today.slice(0, 8)}01`, end: today } : rng;
  const [lineF, setLineF] = useState('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('var');
  const [tick, setTick] = useState(0);
  // 21-12-2026: cost base — the line's own people, or with the departments that work for that line only (sub assy, store, QA …)
  const [base, setBase] = useState(() => { try { return localStorage.getItem('bdModelBase') === 'sup' ? 'sup' : 'line'; } catch { return 'line'; } });
  const pickBase = (b) => { setBase(b); try { localStorage.setItem('bdModelBase', b); } catch { /* private mode */ } };
  const [cost, setCost] = useState(null);
  useEffect(() => { api.oleCost().then((r) => setCost(r?.cost || {})).catch(() => setCost({})); }, []);
  useEffect(() => { loadMaster().then(() => setTick((n) => n + 1)).catch(() => {}); }, []);
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL });
  const R = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: ALL }) : null),
    [D.al, settings, D.ent.entries, range.start, range.end, today, D.endMin, ALL]); // eslint-disable-line react-hooks/exhaustive-deps
  const { ui } = useUiSettings();
  const wageHr = Number(ui?.hpr?.rate) || 65;
  const [doc, setDoc] = useState(null);
  useEffect(() => { api.budget().then((j) => setDoc(j.doc || { months: {} })).catch(() => setDoc({ months: {} })); }, []);
  // the Assembly plan of every day of the period
  const [plans, setPlans] = useState(null);
  useEffect(() => {
    let off = false; setPlans(null);
    const ds = daysOf(range.start, range.end);
    Promise.allSettled(ds.map((d) => api.olePlan(d))).then((res) => {
      if (off) return;
      const rows = [];
      res.forEach((r, i) => { const p = r.status === 'fulfilled' ? r.value?.plan : null; for (const x of p?.rows || []) rows.push({ ...x, date: ds[i] }); });
      setPlans(rows);
    });
    return () => { off = true; };
  }, [range.start, range.end]);

  const C = useMemo(() => {
    if (!R || !doc || !plans || !cost) return null;
    const bplan = planFor(doc, range.end.slice(0, 7));
    const stdMp = oleConfig().stdMp || {};
    const rates = {};
    for (const l of ALL.map(String)) {
      const mps = (R.days || []).map((d) => mpOfDay(D.ent.setup?.[`${d.date}|${l}`])).filter((x) => x > 0);
      // 21-12-2026: the plant's std manpower (Loss ₹ setup, 102 / 104 / 98 / 96) — the OLE setting is mostly empty
      const std = stdMpOf(cost, l) || Number(stdMp[l]) || null;
      const mp = mps.length ? mps.reduce((a, b) => a + b, 0) / mps.length : std;
      rates[l] = lineRateOf({ line: l, plan: bplan, mp, mpSrc: mps.length ? 'Morning entry' : 'Std manpower', wageHr, withSupport: base === 'sup' });
    }
    const linesOf = (days) => Object.fromEntries(ALL.map(String).map((l) => [l, { ...rates[l], paidH: (Number(oleSum(days.map((d) => d.byLine?.[l]?.total)).plannedMin) || 0) / 60 }]));
    const lines = linesOf(R.days || []);
    const keyOf = (x) => { const h = masterAnyFor({ model: x.model, company: x.customer, modelCode: x.code }); return h ? `M:${h.code || h.model}` : `N:${String(x.code || x.model || '').toUpperCase().replace(/[^A-Z0-9]/g, '')}`; };
    const cycleOf = (x) => Number(masterAnyFor({ model: x.model, company: x.customer, modelCode: x.code })?.cycle) || null;
    const nameOf = (x) => masterAnyFor({ model: x.model, company: x.customer, modelCode: x.code });
    const out = modelCost({ perf: modelPerf(R, ALL.map(String)), plans: plans.map((p) => ({ ...p, line: String(p.line) })), lines, keyOf, cycleOf });
    for (const r of out.rows) { const h = nameOf(r); if (h) { r.master = h.model; if (!r.customer) r.customer = h.company || ''; if (!r.code) r.code = h.code || ''; } }
    // 21-12-2026: day by day — the same sums on each day alone
    const days = (R.days || []).map((d) => {
      const o = modelCost({ perf: modelPerf({ days: [d] }, ALL.map(String)), plans: plans.filter((p) => p.date === d.date).map((p) => ({ ...p, line: String(p.line) })), lines: linesOf([d]), keyOf, cycleOf });
      return { date: d.date, rows: o.rows, lines: o.lines };
    });
    return { ...out, days, bplanMonth: bplan?.month, headRate: rates };
  }, [R, doc, plans, cost, base, ALL, D.ent.setup, wageHr, range.end, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => {
    if (!C) return [];
    const ql = q.trim().toLowerCase();
    const cmp = { var: (a, b) => (b.variance ?? -1e12) - (a.variance ?? -1e12), cost: (a, b) => (b.actCost || 0) - (a.actCost || 0), plan: (a, b) => b.planQty - a.planQty, gap: (a, b) => a.qtyGap - b.qtyGap, line: (a, b) => a.line.localeCompare(b.line) || (b.actCost || 0) - (a.actCost || 0) }[sort];
    return C.rows.filter((r) => (lineF === 'all' || r.line === lineF) && (!ql || `${r.model} ${r.code} ${r.customer} ${r.scanName || ''}`.toLowerCase().includes(ql))).sort(cmp);
  }, [C, q, lineF, sort]);
  const T = useMemo(() => {
    const s = (k) => shown.reduce((t, r) => t + (Number(r[k]) || 0), 0);
    const o = { planQty: s('planQty'), qty: s('qty'), planCost: s('planCost'), stdMade: s('stdMade'), actCost: s('actCost') };
    // over / under std: only the models with a master cycle (a model without one has no std cost to set against)
    const w = shown.filter((r) => r.variance != null);
    o.variance = w.reduce((t, r) => t + r.variance, 0);
    const qStd = w.reduce((t, r) => t + r.qty, 0), aStd = w.reduce((t, r) => t + (r.actCost || 0), 0);
    o.stdU = qStd ? o.stdMade / qStd : null; o.actU = o.qty ? o.actCost / o.qty : null; o.planU = o.planQty ? o.planCost / o.planQty : null;
    o.stdBase = o.stdMade; o.actStd = aStd; o.noStd = shown.filter((r) => !(r.std > 0)).length;
    return o;
  }, [shown]);
  const LR = C ? C.lines.filter((l) => lineF === 'all' || l.line === lineF) : [];
  const idle = LR.reduce((t, l) => t + l.idleCost, 0), lineCost = LR.reduce((t, l) => t + l.lineCost, 0);
  const daily = useMemo(() => (C ? C.days.map((d) => {
    const rows = d.rows.filter((r) => lineF === 'all' || r.line === lineF), ls = d.lines.filter((l) => lineF === 'all' || l.line === lineF);
    const s = (a, k) => a.reduce((t, x) => t + (Number(x[k]) || 0), 0);
    const w = rows.filter((r) => r.variance != null);
    // 31-12-2026: made on the lines that have an Assembly plan that day — a day without one stood as pieces against no plan
    const onPlan = [...new Set(rows.map((r) => r.line))].reduce((t, l) => { const lr = rows.filter((r) => r.line === l); return s(lr, 'planQty') > 0 ? t + s(lr, 'qty') : t; }, 0);
    return { date: d.date, planQty: s(rows, 'planQty'), onPlan, qty: s(rows, 'qty'), actCost: s(rows, 'actCost'), stdMade: s(w, 'stdMade'), actStd: s(w, 'actCost'), lineCost: s(ls, 'lineCost'), idle: s(ls, 'idleCost') };
  }) : []), [C, lineF]);
  const onPlanQ = q.trim() ? T.qty : daily.reduce((t, d) => t + d.onPlan, 0), noPlanQty = Math.max(0, Math.round(T.qty - onPlanQ)), vsPlan = T.planQty > 0 ? onPlanQ / T.planQty : 0;
  const custs = useMemo(() => {
    const m = new Map();
    for (const r of shown) { const k = companyName(r.customer) || '—'; const o = m.get(k) || { name: k, models: 0, planQty: 0, qty: 0, planCost: 0, stdMade: 0, actCost: 0, variance: 0 }; o.models += 1; for (const f of ['planQty', 'qty', 'planCost', 'stdMade', 'actCost', 'variance']) o[f] += Number(r[f]) || 0; m.set(k, o); }
    return [...m.values()].sort((a, b) => b.actCost - a.actCost);
  }, [shown]);

  const excel = () => {
    const H = (v) => ({ v, s: 'hprHead' }), Cc = (v) => ({ v: v ?? '', s: 'hprText' }), N = (v) => ({ v: v == null ? '' : Math.round(v), s: 'int' }), D2 = (v) => ({ v: v == null ? '' : Number(Number(v).toFixed(2)), s: 'dec1' });
    downloadXlsx(buildXlsx([
      { name: 'Model cost', freezeRow: 1, cols: [6, 14, 34, 18, 9, 9, 10, 10, 10, 10, 13, 13, 13, 13].map((width) => ({ width })),
        rows: [['Line', 'Customer', 'Model', 'Code', 'Std CT s', 'Act CT s', 'Plan qty', 'Actual qty', 'Std ₹/unit', 'Act ₹/unit', 'Plan cost ₹', 'Std cost of made ₹', 'Actual cost ₹', 'Variance ₹'].map(H),
          ...shown.map((r) => [Cc(`L${r.line}`), Cc(r.customer), Cc(r.model), Cc(r.code), D2(r.std), D2(r.act), N(r.planQty), N(r.qty), D2(r.stdU), D2(r.actU), N(r.planCost), N(r.stdMade), N(r.actCost), N(r.variance)])] },
      { name: 'Line ₹ an hour', freezeRow: 1, cols: [6, 34, 10, 10, 10, 10, 13, 13, 13, 11].map((width) => ({ width })),
        rows: [['Line', 'Source', 'Manpower', '₹ / hour', 'Paid h', 'Run h', 'Line cost ₹', 'On models ₹', 'Idle / loss ₹', 'Full ₹/unit'].map(H),
          ...C.lines.map((l) => [Cc(`L${l.line}`), Cc(l.src), D2(l.mp), D2(l.rate), D2(l.paidH), D2(l.runH), N(l.lineCost), N(l.onModels), N(l.idleCost), D2(l.fullU)])] },
      { name: 'Day by day', freezeRow: 1, cols: [12, 10, 10, 13, 13, 13, 13, 11].map((width) => ({ width })),
        rows: [['Date', 'Plan qty', 'Actual qty', 'Line cost ₹', 'On models ₹', 'Std of made ₹', 'Idle / loss ₹', '₹ a unit'].map(H),
          ...daily.map((d) => [Cc(dmy(d.date)), N(d.planQty), N(d.qty), N(d.lineCost), N(d.actCost), N(d.stdMade), N(d.idle), D2(d.qty ? d.lineCost / d.qty : null)])] },
      { name: 'By customer', freezeRow: 1, cols: [18, 8, 10, 10, 13, 13, 13, 13].map((width) => ({ width })),
        rows: [['Customer', 'Models', 'Plan qty', 'Actual qty', 'Plan cost ₹', 'Std of made ₹', 'Actual cost ₹', 'Over / under ₹'].map(H),
          ...custs.map((c) => [Cc(c.name), N(c.models), N(c.planQty), N(c.qty), N(c.planCost), N(c.stdMade), N(c.actCost), N(c.variance)])] },
    ]), `Model_cost_${range.start}_${range.end}${base === 'sup' ? '_with_support' : ''}.xlsx`);
  };

  const period = range.start === range.end ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  return (
    <div className="flex flex-col gap-3 p-2" data-testid="bdmodel">
      <BudgetHead page="bdmodel" info={`${period} · line ₹ an hour × Model master cycle time`} extra={C && <button type="button" onClick={excel} data-lp-xl="keep" className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-fs-13 font-bold text-white" style={{ background: '#107C41' }}><Download size={14} /> Excel</button>} />
      <section className={`${card} flex flex-wrap items-center gap-2`}>
        <span className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Period">
          {[['yest', 'Yesterday'], ['today', 'Today'], ['month', 'This month'], ['range', 'Range']].map(([k, l]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className="h-10 px-3 text-fs-13 font-bold" style={mode === k ? { background: NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }}>{l}</button>)}
        </span>
        {mode === 'range' && <>
          <DateInput value={rng.start} max={rng.end} onChange={(v) => setRng((r) => ({ ...r, start: v }))} label="From" />
          <DateInput value={rng.end} min={rng.start} max={today} onChange={(v) => setRng((r) => ({ ...r, end: v }))} label="To" />
        </>}
        <span className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Line">
          {[['all', 'All lines'], ...ALL.map((l) => [String(l), `Line ${l}`])].map(([k, l]) => <button key={k} type="button" aria-pressed={lineF === k} onClick={() => setLineF(k)} className="h-10 px-3 text-fs-13 font-bold" style={lineF === k ? { background: NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }}>{l}</button>)}
        </span>
        <span className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Cost base" title="Line people only, or with the departments that work for that line only (Sub Assy, Logistics, Store, QA of the line)">
          {[['line', 'Line people'], ['sup', '+ Support depts']].map(([k, l]) => <button key={k} type="button" aria-pressed={base === k} onClick={() => pickBase(k)} className="h-10 px-3 text-fs-13 font-bold" style={base === k ? { background: '#0F766E', color: '#fff' } : { background: '#fff', color: '#334155' }}>{l}</button>)}
        </span>
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-slate-300 px-2" style={{ maxWidth: 280 }}><Search size={15} className="text-slate-400" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Model, code or customer" className="min-w-0 flex-1 text-fs-13 outline-none" aria-label="Search a model" /></label>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-10 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="Sort">
          {[['var', 'Sort: ₹ over std ↓'], ['cost', 'Sort: actual cost ↓'], ['plan', 'Sort: plan qty ↓'], ['gap', 'Sort: short of plan ↓'], ['line', 'Sort: line']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </section>

      {!C ? <div className={`${card} p-6 text-center text-fs-14 text-slate-500`}>{D.err ? `Line data: ${D.err}` : 'Reading the lines, the Assembly plan and the Model master…'}</div> : (<>
        <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 185px), 1fr))' }}>
          <Tile label="Plan qty / actual" value={`${i0(T.planQty)} / ${i0(T.qty)}`} sub={T.planQty ? `${(vsPlan * 100).toFixed(1)}% of the plan${noPlanQty > 0 ? ` · ${i0(noPlanQty)} made on days without one` : ''}` : 'no Assembly plan in the period'} color={T.planQty && vsPlan < 1 ? AMBER : GREEN} />
          <Tile label="Plan cost (std)" value={lk(T.planCost)} sub={T.planU ? `₹ ${r2(T.planU)} a unit` : '—'} />
          <Tile label="Std cost of made" value={lk(T.stdMade)} sub={T.stdU ? `₹ ${r2(T.stdU)} a unit (master CT)` : '—'} />
          <Tile label="Actual cost (run)" value={lk(T.actCost)} sub={T.actU ? `₹ ${r2(T.actU)} a unit (actual cycle)` : '—'} color={T.variance > 0 ? RED : GREEN} />
          <Tile label={T.variance > 0 ? 'Over std' : 'Under std'} value={T.stdMade ? `${sign(T.variance)}${lk(Math.abs(T.variance))}` : '—'} sub={T.stdMade ? `${sign(T.variance)}${Math.abs((T.variance / T.stdMade) * 100).toFixed(1)}% of the std cost${T.noStd ? ` · ${T.noStd} models without a master CT left out` : ''}` : (!T.qty ? 'nothing made in the period' : T.noStd >= shown.length ? 'no model made has a master cycle time' : 'no ₹ an hour for these lines yet')} color={!T.stdMade ? '#94A3B8' : T.variance > 0 ? RED : GREEN} />
          <Tile label="Idle / loss cost" value={lk(idle)} sub={lineCost ? `${((idle / lineCost) * 100).toFixed(0)}% of the line cost ${lk(lineCost)}` : '—'} color={idle > 0 ? AMBER : GREEN} />
        </div>

        <section className={card}>
          <div className="mb-2 flex flex-wrap items-baseline gap-2"><b className="text-fs-16" style={{ color: NAVY }}>Line (machine) cost an hour</b><span className="text-fs-12 text-slate-500">budget plan {C.bplanMonth ? monthLabel(C.bplanMonth) : ''}: the line's own department{base === 'sup' ? ' + its support departments' : ''}; a line without one = manpower × budget ₹ of a line person · paid hours = the shift less breaks</span></div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse" data-testid="bdmodel-lines">
              <thead><tr style={{ background: NAVY }}>{['Line', '₹ an hour', 'Source', 'Paid h', 'Run h on models', 'Line cost', 'On models', 'Idle / loss', 'Pieces', 'Full ₹ / unit'].map((h, k) => <th key={h} className={`${th} ${k > 2 ? 'text-right' : 'text-left'}`} style={{ color: '#fff', background: NAVY }}>{h}</th>)}</tr></thead>
              <tbody>{LR.map((l, i) => (
                <tr key={l.line} style={{ background: i % 2 ? '#FAFBFC' : '#fff', borderTop: '1px solid #EEF2F7', opacity: !l.paidH && !l.qty ? 0.6 : 1 }} title={l.supNames?.length && base === 'sup' ? `Support: ${l.supNames.join(', ')}` : undefined}>
                  <td className="px-2 py-2"><span className="rounded-full px-2.5 py-0.5 text-fs-13 font-extrabold text-white" style={{ background: NAVY }}>Line {l.line}</span></td>
                  <td className="px-2 py-2 text-fs-16 font-extrabold tabular-nums" style={{ color: NAVY }}>₹ {r2(l.rate)}</td>
                  <td className="px-2 py-2 text-fs-12 text-slate-600">{l.src}{l.support > 0 ? <div className="text-fs-11 text-slate-500">people ₹ {r2(l.direct)} + support ₹ {r2(l.support)} an hour</div> : null}{!l.paidH && !l.qty ? <div className="text-fs-11 font-bold text-slate-500">did not run in the period</div> : null}{!l.rate ? <div className="text-fs-11 font-bold" style={{ color: AMBER }}>write the Morning entry manpower or the std manpower</div> : null}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{r1(l.paidH)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{r1(l.runH)}</td>
                  <td className="px-2 py-2 text-right font-bold tabular-nums">{lk(l.lineCost)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{lk(l.onModels)}</td>
                  <td className="px-2 py-2 text-right font-bold tabular-nums" style={{ color: l.idleCost > 0 ? AMBER : GREEN }}>{lk(l.idleCost)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{i0(l.qty)}</td>
                  <td className="px-2 py-2 text-right text-fs-15 font-extrabold tabular-nums">{l.fullU ? `₹ ${r2(l.fullU)}` : '—'}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </section>

        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 600px), 1fr))' }}>
          <Pareto title="₹ over the std — by model" sub="actual cost − std cost of the pieces made (slower than the master)" money color={RED} items={shown.filter((r) => r.variance > 0).map((r) => ({ name: `L${r.line} ${r.model}`, v: r.variance }))} />
          <Pareto title="Actual cost — by model" sub="line time on the model × ₹ an hour" money color={NAVY} items={shown.map((r) => ({ name: `L${r.line} ${r.model}`, v: r.actCost || 0 }))} />
        </div>


        {daily.length > 1 && (
          <section className={card} data-testid="bdmodel-days">
            <div className="mb-1 flex flex-wrap items-baseline gap-2"><b className="text-fs-16" style={{ color: NAVY }}>Day by day</b><span className="text-fs-12 text-slate-500">₹ a unit on top = line cost ÷ pieces · hover a day for the numbers</span>
              <span className="ml-auto flex flex-wrap gap-3 text-fs-12 text-slate-600">
                <span className="inline-flex items-center gap-1"><i style={{ width: 12, height: 12, background: '#E2E8F0', borderRadius: 3, display: 'inline-block' }} /> Line cost (paid hours)</span>
                <span className="inline-flex items-center gap-1"><i style={{ width: 12, height: 12, background: GREEN, borderRadius: 3, display: 'inline-block' }} /> On models, within std</span>
                <span className="inline-flex items-center gap-1"><i style={{ width: 12, height: 12, background: RED, borderRadius: 3, display: 'inline-block' }} /> On models, over std</span>
                <span className="inline-flex items-center gap-1"><i style={{ width: 14, height: 3, background: NAVY, display: 'inline-block' }} /> Std cost of made</span>
              </span></div>
            <DayCost daily={daily} />
          </section>
        )}

        {custs.length > 0 && (
          <section className={card} data-testid="bdmodel-cust">
            <div className="mb-2 flex flex-wrap items-baseline gap-2"><b className="text-fs-16" style={{ color: NAVY }}>By customer</b><span className="text-fs-12 text-slate-500">the models of each customer added up</span></div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-fs-13">
                <thead><tr style={{ background: NAVY }}>{['Customer', 'Models', 'Plan qty', 'Actual qty', 'vs plan', 'Plan cost', 'Std of made', 'Actual cost', '₹ a unit', 'Over / under'].map((h, k) => <th key={h} className={`${th} ${k ? 'text-right' : 'text-left'}`} style={{ color: '#fff', background: NAVY }}>{h}</th>)}</tr></thead>
                <tbody>{custs.map((c, i) => { const gap = c.qty - c.planQty; return (
                  <tr key={c.name} style={{ background: i % 2 ? '#FAFBFC' : '#fff', borderTop: '1px solid #EEF2F7' }}>
                    <td className="px-2 py-1.5 font-bold">{c.name}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{c.models}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{c.planQty ? i0(c.planQty) : '—'}</td>
                    <td className="px-2 py-1.5 text-right font-bold tabular-nums">{i0(c.qty)}</td>
                    <td className="px-2 py-1.5 text-right font-bold tabular-nums" style={{ color: !c.planQty ? '#94A3B8' : gap < 0 ? RED : GREEN }}>{c.planQty ? `${sign(gap)}${i0(Math.abs(gap))}` : '—'}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{i0(c.planCost)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{i0(c.stdMade)}</td>
                    <td className="px-2 py-1.5 text-right font-bold tabular-nums">{i0(c.actCost)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{c.qty ? `₹ ${r2(c.actCost / c.qty)}` : '—'}</td>
                    <td className="px-2 py-1.5 text-right font-extrabold tabular-nums" style={{ color: c.variance > 0.5 ? RED : GREEN }}>{sign(c.variance)}{i0(Math.abs(c.variance))}</td>
                  </tr>); })}</tbody>
              </table>
            </div>
          </section>
        )}

        <section className={card}>
          <div className="mb-2 flex flex-wrap items-baseline gap-2"><b className="text-fs-16" style={{ color: NAVY }}>Model by model — plan vs actual</b><span className="text-fs-12 text-slate-500">{shown.length} models · Std ₹/unit = line ₹/h × master CT ÷ 3600 · Actual ₹/unit = line ₹/h × actual CT ÷ 3600{C.total.noStd ? ` · ${C.total.noStd} without a master cycle` : ''}</span></div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-fs-13" data-testid="bdmodel-table">
              <thead>
                <tr style={{ background: NAVY }}>
                  <th className={`${th} text-left`} style={{ color: '#fff', background: NAVY }} rowSpan={2}>Line</th>
                  <th className={`${th} text-left`} style={{ color: '#fff', background: NAVY }} rowSpan={2}>Model</th>
                  <th className={`${th} text-center`} style={{ color: '#fff', background: '#1F4E8C' }} colSpan={2}>Cycle time (s)</th>
                  <th className={`${th} text-center`} style={{ color: '#fff', background: NAVY }} colSpan={3}>Qty</th>
                  <th className={`${th} text-center`} style={{ color: '#fff', background: '#1F4E8C' }} colSpan={2}>₹ a unit</th>
                  <th className={`${th} text-center`} style={{ color: '#fff', background: NAVY }} colSpan={4}>Cost ₹</th>
                </tr>
                <tr style={{ background: '#E8EEF7', color: '#1F2937' }}>
                  {['Std', 'Actual', 'Plan', 'Actual', 'vs plan', 'Std', 'Actual', 'Plan', 'Std of made', 'Actual', 'Over / under'].map((h, k) => <th key={`${h}${k}`} className={`${th} text-right`}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => {
                  const ov = r.variance > 0.5; const slow = r.varPct > 0.005;
                  return (
                    <tr key={r.id} style={{ background: i % 2 ? '#FAFBFC' : '#fff', borderTop: '1px solid #EEF2F7' }}>
                      <td className="px-2 py-1.5 font-bold">L{r.line}</td>
                      <td className="px-2 py-1.5" style={{ minWidth: 220 }}><b>{r.model}</b><div className="text-fs-11 text-slate-500">{[r.customer, r.code].filter(Boolean).join(' · ')}{!r.std ? <span className="ml-1 rounded px-1 font-bold" style={{ background: '#FEF3C7', color: '#92400E' }}>no master CT</span> : null}</div></td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{r2(r.std)}</td>
                      <td className="px-2 py-1.5 text-right font-bold tabular-nums" style={{ color: r.act == null ? '#94A3B8' : slow ? RED : GREEN }}>{r2(r.act)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{r.planQty ? i0(r.planQty) : '—'}</td>
                      <td className="px-2 py-1.5 text-right font-bold tabular-nums">{r.qty ? i0(r.qty) : '—'}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums" style={{ color: !r.planQty ? '#94A3B8' : r.qtyGap < 0 ? RED : GREEN, fontWeight: 700 }}>{r.planQty ? `${sign(r.qtyGap)}${i0(Math.abs(r.qtyGap))}` : 'not planned'}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{r.stdU != null ? `₹ ${r2(r.stdU)}` : '—'}</td>
                      <td className="px-2 py-1.5 text-right font-bold tabular-nums" style={{ color: r.actU == null ? '#94A3B8' : r.stdU != null && r.actU > r.stdU ? RED : GREEN }}>{r.actU != null ? `₹ ${r2(r.actU)}` : '—'}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{i0(r.planCost)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{i0(r.stdMade)}</td>
                      <td className="px-2 py-1.5 text-right font-bold tabular-nums">{i0(r.actCost)}</td>
                      <td className="px-2 py-1.5 text-right font-extrabold tabular-nums" style={{ color: r.variance == null ? '#94A3B8' : ov ? RED : GREEN }}>{r.variance == null ? '—' : `${sign(r.variance)}${i0(Math.abs(r.variance))}`}</td>
                    </tr>);
                })}
                <tr style={{ background: '#E8EEF7', borderTop: '2px solid #1F3864' }}>
                  <td className="px-2 py-2 font-extrabold" colSpan={4}>Total</td>
                  <td className="px-2 py-2 text-right font-extrabold tabular-nums">{i0(T.planQty)}</td>
                  <td className="px-2 py-2 text-right font-extrabold tabular-nums">{i0(T.qty)}</td>
                  <td className="px-2 py-2 text-right font-extrabold tabular-nums" style={{ color: T.qty < T.planQty ? RED : GREEN }}>{T.planQty ? `${sign(T.qty - T.planQty)}${i0(Math.abs(T.qty - T.planQty))}` : '—'}</td>
                  <td className="px-2 py-2 text-right font-bold tabular-nums">{T.stdU ? `₹ ${r2(T.stdU)}` : '—'}</td>
                  <td className="px-2 py-2 text-right font-bold tabular-nums">{T.actU ? `₹ ${r2(T.actU)}` : '—'}</td>
                  <td className="px-2 py-2 text-right font-extrabold tabular-nums">{i0(T.planCost)}</td>
                  <td className="px-2 py-2 text-right font-extrabold tabular-nums">{i0(T.stdMade)}</td>
                  <td className="px-2 py-2 text-right font-extrabold tabular-nums">{i0(T.actCost)}</td>
                  <td className="px-2 py-2 text-right font-extrabold tabular-nums" style={{ color: T.variance > 0 ? RED : GREEN }}>{sign(T.variance)}{i0(Math.abs(T.variance))}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <details className="mt-2 text-fs-12 text-slate-600">
            <summary className="cursor-pointer font-bold" style={{ color: NAVY }}>How it is worked out</summary>
            <div className="mt-1 flex flex-col gap-0.5">
              <span>Line ₹ an hour: the line's own department in the budget plan (Line-1, Line-2 …) = Σ people × wage ÷ days ÷ working hours; “+ Support depts” adds the departments that work for that line only (Sub Assy, Logistics, Store, QA of Line-N). A line without its own department = its manpower (Morning entry average, else the plant's std manpower) × ₹ an hour of a line person in the budget (Σ Line-N wages ÷ people), else ₹ {wageHr}.</span>
              <span>Std ₹/unit = ₹/h × Model master cycle time ÷ 3600. Actual ₹/unit = ₹/h × actual cycle time (as Plant Efficiency) ÷ 3600. Plan cost = Assembly plan qty × Std ₹/unit. Std cost of made = actual qty × Std ₹/unit. Actual cost = actual qty × Actual ₹/unit. Over / under = Actual cost − Std cost of made.</span>
              <span>Line cost = paid hours × ₹/h; the part not spent on models is the idle / loss cost; Full ₹/unit = line cost ÷ pieces made.</span>
            </div>
          </details>
        </section>
      </>)}
    </div>
  );
}
