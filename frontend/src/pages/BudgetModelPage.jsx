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
const NAVY = '#1F3864', RED = '#B91C1C', GREEN = '#15803D', AMBER = '#B45309';
const i0 = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : Math.round(Number(v)).toLocaleString('en-IN'));
const r2 = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const r1 = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toFixed(1));
const lk = (v) => (v == null ? '—' : Math.abs(v) >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${i0(v)}`);
const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '');
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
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
    if (!R || !doc || !plans) return null;
    const bplan = planFor(doc, range.end.slice(0, 7));
    const stdMp = oleConfig().stdMp || {};
    const lines = {};
    for (const l of ALL.map(String)) {
      const t = oleSum((R.days || []).map((d) => d.byLine?.[l]?.total));
      const mps = (R.days || []).map((d) => mpOfDay(D.ent.setup?.[`${d.date}|${l}`])).filter((x) => x > 0);
      const mp = mps.length ? mps.reduce((a, b) => a + b, 0) / mps.length : Number(stdMp[l]) || null;
      const L = lineRateOf({ line: l, plan: bplan, mp, wageHr });
      lines[l] = { ...L, paidH: (Number(t.plannedMin) || 0) / 60 };
    }
    const keyOf = (x) => { const h = masterAnyFor({ model: x.model, company: x.customer, modelCode: x.code }); return h ? `M:${h.code || h.model}` : `N:${String(x.code || x.model || '').toUpperCase().replace(/[^A-Z0-9]/g, '')}`; };
    const cycleOf = (x) => Number(masterAnyFor({ model: x.model, company: x.customer, modelCode: x.code })?.cycle) || null;
    const nameOf = (x) => masterAnyFor({ model: x.model, company: x.customer, modelCode: x.code });
    const out = modelCost({ perf: modelPerf(R, ALL.map(String)), plans: plans.map((p) => ({ ...p, line: String(p.line) })), lines, keyOf, cycleOf });
    for (const r of out.rows) { const h = nameOf(r); if (h) { r.master = h.model; if (!r.customer) r.customer = h.company || ''; if (!r.code) r.code = h.code || ''; } }
    return { ...out, bplanMonth: bplan?.month };
  }, [R, doc, plans, ALL, D.ent.setup, wageHr, range.end, tick]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const excel = () => {
    const H = (v) => ({ v, s: 'hprHead' }), Cc = (v) => ({ v: v ?? '', s: 'hprText' }), N = (v) => ({ v: v == null ? '' : Math.round(v), s: 'int' }), D2 = (v) => ({ v: v == null ? '' : Number(Number(v).toFixed(2)), s: 'dec1' });
    downloadXlsx(buildXlsx([
      { name: 'Model cost', freezeRow: 1, cols: [6, 14, 34, 18, 9, 9, 10, 10, 10, 10, 13, 13, 13, 13].map((width) => ({ width })),
        rows: [['Line', 'Customer', 'Model', 'Code', 'Std CT s', 'Act CT s', 'Plan qty', 'Actual qty', 'Std ₹/unit', 'Act ₹/unit', 'Plan cost ₹', 'Std cost of made ₹', 'Actual cost ₹', 'Variance ₹'].map(H),
          ...shown.map((r) => [Cc(`L${r.line}`), Cc(r.customer), Cc(r.model), Cc(r.code), D2(r.std), D2(r.act), N(r.planQty), N(r.qty), D2(r.stdU), D2(r.actU), N(r.planCost), N(r.stdMade), N(r.actCost), N(r.variance)])] },
      { name: 'Line ₹ an hour', freezeRow: 1, cols: [6, 34, 10, 10, 10, 10, 13, 13, 13, 11].map((width) => ({ width })),
        rows: [['Line', 'Source', 'Manpower', '₹ / hour', 'Paid h', 'Run h', 'Line cost ₹', 'On models ₹', 'Idle / loss ₹', 'Full ₹/unit'].map(H),
          ...C.lines.map((l) => [Cc(`L${l.line}`), Cc(l.src), D2(l.mp), D2(l.rate), D2(l.paidH), D2(l.runH), N(l.lineCost), N(l.onModels), N(l.idleCost), D2(l.fullU)])] },
    ]), `Model_cost_${range.start}_${range.end}.xlsx`);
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
          <input type="date" value={rng.start} max={rng.end} onChange={(e) => setRng((r) => ({ ...r, start: e.target.value || r.start }))} className="h-10 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="From" />
          <input type="date" value={rng.end} min={rng.start} max={today} onChange={(e) => setRng((r) => ({ ...r, end: e.target.value || r.end }))} className="h-10 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="To" />
        </>}
        <span className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Line">
          {[['all', 'All lines'], ...ALL.map((l) => [String(l), `Line ${l}`])].map(([k, l]) => <button key={k} type="button" aria-pressed={lineF === k} onClick={() => setLineF(k)} className="h-10 px-3 text-fs-13 font-bold" style={lineF === k ? { background: NAVY, color: '#fff' } : { background: '#fff', color: '#334155' }}>{l}</button>)}
        </span>
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-slate-300 px-2" style={{ maxWidth: 280 }}><Search size={15} className="text-slate-400" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Model, code or customer" className="min-w-0 flex-1 text-fs-13 outline-none" aria-label="Search a model" /></label>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-10 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="Sort">
          {[['var', 'Sort: ₹ over std ↓'], ['cost', 'Sort: actual cost ↓'], ['plan', 'Sort: plan qty ↓'], ['gap', 'Sort: short of plan ↓'], ['line', 'Sort: line']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </section>

      {!C ? <div className={`${card} p-6 text-center text-fs-14 text-slate-500`}>{D.err ? `Line data: ${D.err}` : 'Reading the lines, the Assembly plan and the Model master…'}</div> : (<>
        <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 185px), 1fr))' }}>
          <Tile label="Plan qty / actual" value={`${i0(T.planQty)} / ${i0(T.qty)}`} sub={T.planQty ? `${((T.qty / T.planQty) * 100).toFixed(1)}% of the plan` : 'no Assembly plan in the period'} color={T.planQty && T.qty < T.planQty ? AMBER : GREEN} />
          <Tile label="Plan cost (std)" value={lk(T.planCost)} sub={T.planU ? `₹${r2(T.planU)} a unit` : '—'} />
          <Tile label="Std cost of made" value={lk(T.stdMade)} sub={T.stdU ? `₹${r2(T.stdU)} a unit (master CT)` : '—'} />
          <Tile label="Actual cost (run)" value={lk(T.actCost)} sub={T.actU ? `₹${r2(T.actU)} a unit (scans)` : '—'} color={T.variance > 0 ? RED : GREEN} />
          <Tile label={T.variance > 0 ? 'Over std' : 'Under std'} value={T.stdMade ? `${sign(T.variance)}${lk(Math.abs(T.variance))}` : '—'} sub={T.stdMade ? `${sign(T.variance)}${Math.abs((T.variance / T.stdMade) * 100).toFixed(1)}% of the std cost${T.noStd ? ` · ${T.noStd} models without a master CT left out` : ''}` : 'no model with a master cycle time'} color={!T.stdMade ? '#94A3B8' : T.variance > 0 ? RED : GREEN} />
          <Tile label="Idle / loss cost" value={lk(idle)} sub={lineCost ? `${((idle / lineCost) * 100).toFixed(0)}% of the line cost ${lk(lineCost)}` : '—'} color={idle > 0 ? AMBER : GREEN} />
        </div>

        <section className={card}>
          <div className="mb-2 flex flex-wrap items-baseline gap-2"><b className="text-fs-16" style={{ color: NAVY }}>Line (machine) cost an hour</b><span className="text-fs-12 text-slate-500">budget plan {C.bplanMonth} for a line with its own department, else manpower × ₹{wageHr}/h · paid hours = the shift less breaks</span></div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse" data-testid="bdmodel-lines">
              <thead><tr style={{ background: NAVY }}>{['Line', '₹ an hour', 'Source', 'Paid h', 'Run h on models', 'Line cost', 'On models', 'Idle / loss', 'Pieces', 'Full ₹ / unit'].map((h, k) => <th key={h} className={`${th} ${k > 2 ? 'text-right' : 'text-left'}`} style={{ color: '#fff', background: NAVY }}>{h}</th>)}</tr></thead>
              <tbody>{LR.map((l, i) => (
                <tr key={l.line} style={{ background: i % 2 ? '#FAFBFC' : '#fff', borderTop: '1px solid #EEF2F7' }}>
                  <td className="px-2 py-2"><span className="rounded-full px-2.5 py-0.5 text-fs-13 font-extrabold text-white" style={{ background: NAVY }}>Line {l.line}</span></td>
                  <td className="px-2 py-2 text-fs-16 font-extrabold tabular-nums" style={{ color: NAVY }}>₹{r2(l.rate)}</td>
                  <td className="px-2 py-2 text-fs-12 text-slate-600">{l.src}{!l.rate ? <div className="text-fs-11 font-bold" style={{ color: AMBER }}>write the Morning entry manpower or the std manpower</div> : null}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{r1(l.paidH)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{r1(l.runH)}</td>
                  <td className="px-2 py-2 text-right font-bold tabular-nums">{lk(l.lineCost)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{lk(l.onModels)}</td>
                  <td className="px-2 py-2 text-right font-bold tabular-nums" style={{ color: l.idleCost > 0 ? AMBER : GREEN }}>{lk(l.idleCost)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{i0(l.qty)}</td>
                  <td className="px-2 py-2 text-right text-fs-15 font-extrabold tabular-nums">{l.fullU ? `₹${r2(l.fullU)}` : '—'}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </section>

        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 600px), 1fr))' }}>
          <Pareto title="₹ over the std — by model" sub="actual cost − std cost of the pieces made (slower than the master)" money color={RED} items={shown.filter((r) => r.variance > 0).map((r) => ({ name: `L${r.line} ${r.model}`, v: r.variance }))} />
          <Pareto title="Actual cost — by model" sub="line time on the model × ₹ an hour" money color={NAVY} items={shown.map((r) => ({ name: `L${r.line} ${r.model}`, v: r.actCost || 0 }))} />
        </div>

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
                  {['Std', 'Actual', 'Plan', 'Actual', 'vs plan', 'Std', 'Actual', 'Plan', 'Std of made', 'Actual', 'Over / under'].map((h) => <th key={h} className={`${th} text-right`}>{h}</th>)}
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
                      <td className="px-2 py-1.5 text-right tabular-nums">{r.stdU != null ? `₹${r2(r.stdU)}` : '—'}</td>
                      <td className="px-2 py-1.5 text-right font-bold tabular-nums" style={{ color: r.actU == null ? '#94A3B8' : r.stdU != null && r.actU > r.stdU ? RED : GREEN }}>{r.actU != null ? `₹${r2(r.actU)}` : '—'}</td>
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
                  <td className="px-2 py-2 text-right font-bold tabular-nums">{T.stdU ? `₹${r2(T.stdU)}` : '—'}</td>
                  <td className="px-2 py-2 text-right font-bold tabular-nums">{T.actU ? `₹${r2(T.actU)}` : '—'}</td>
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
              <span>Line ₹ an hour: the line's own department in the budget plan (Line-1, Line-2 …) = Σ people × wage ÷ days ÷ working hours; a line without one = its manpower (Morning entry average, else std manpower) × ₹{wageHr} an hour.</span>
              <span>Std ₹/unit = ₹/h × Model master cycle time ÷ 3600. Actual ₹/unit = ₹/h × actual cycle time (scans) ÷ 3600. Plan cost = Assembly plan qty × Std ₹/unit. Std cost of made = actual qty × Std ₹/unit. Actual cost = actual qty × Actual ₹/unit. Over / under = Actual cost − Std cost of made.</span>
              <span>Line cost = paid hours × ₹/h; the part not spent on models is the idle / loss cost; Full ₹/unit = line cost ÷ pieces made.</span>
            </div>
          </details>
        </section>
      </>)}
    </div>
  );
}
