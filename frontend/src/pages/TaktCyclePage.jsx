import DateField from '../components/DateField';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSharedState } from '../utils/sharedFilter';
import { ChevronDown, ChevronRight, FileSpreadsheet, History, RefreshCw, Search, Timer } from 'lucide-react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { LINE_COLOR, nf, useOleLines, NoAnswer } from '../components/OleParts';
import { loadMaster } from '../hooks/useAutoTargets';
import { masterFor, MASTER_BY_DATE } from '../utils/targetMethods';
import { buildCtRows, ctTotals, masterChangesIn } from '../utils/taktCycle';
import { usePeCycles } from '../hooks/usePeCycles';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * Model master CT vs Actual CT — model wise (14-12-2026, plant: "saare model line wise, company, model wise cycle time ka proper ho,
 * master se cycle time jo jo change hui uske according"). Every model that ran on every line: the Model master cycle in
 * force on each day (revisions split the period), the actual cycle and the gap. utils/taktCycle.js does the counting.
 * 01-01-2027 (plant: "takt bhi master wala hi CT hai"): the takt IS the master CT (it was available time ÷ planned qty).
 * 21-12-2026 (plant: "jo naya model master dala, wahi sab jgh use kro"): the master of today counts for every day, past days too.
 * 26-12-2026 (plant: "cycle time sab jagah same ho — Plant Efficiency wala"): the actual cycle is the one Plant Efficiency
 * shows for the line × model (hooks/usePeCycles → utils/peCycle), no longer the mean of the scan gaps.
 */
const DAY = 864e5;
const ymdOf = (t) => new Date(t).toISOString().slice(0, 10);
const ms = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const add = (d, n) => ymdOf(ms(d) + n * DAY);
const dm = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
const s1 = (v) => (v == null ? '—' : Number(v).toFixed(1));
const s2 = (v) => (v == null ? '—' : Number(v).toFixed(2));   // 26-12-2026: a cycle as Plant Efficiency writes it (17.39)
const pc = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`);
const uph = (c) => (c > 0 ? Math.round(3600 / c) : null);

function periodOf(k, today) {
  const dow = (new Date(ms(today)).getUTCDay() + 6) % 7;
  const mStart = `${today.slice(0, 8)}01`;
  const prevM = (() => { const t = new Date(ms(mStart) - DAY); return [`${ymdOf(t).slice(0, 8)}01`, ymdOf(t)]; })();
  return ({ today: [today, today], yday: [add(today, -1), add(today, -1)], week: [add(today, -dow), today], month: [mStart, today], last: prevM, d30: [add(today, -29), today] })[k] || [mStart, today];
}
const PERIODS = [['today', 'Today'], ['yday', 'Yesterday'], ['week', 'This week'], ['month', 'This month'], ['last', 'Last month'], ['d30', 'Last 30 days']];

export const ST = {
  ok: ['#16A34A', '#ECFDF5', 'On master CT'], slow: ['#D97706', '#FFFBEB', 'Slow'], veryslow: ['#DC2626', '#FEF2F2', 'Very slow'],
  fast: ['#2563EB', '#EFF6FF', 'Faster than master'], nomaster: ['#64748B', '#F1F5F9', 'No master CT'], nodata: ['#94A3B8', '#F8FAFC', 'No cycle data'],
};

/** actual cycle bar against the master (black mark) */
function Bullet({ r, max }) {
  const W = 150; const x = (v) => Math.min(W, (v / max) * W);
  const c = ST[r.status.key]?.[0] || '#64748B';
  return (
    <svg width={W} height={18} role="img" aria-label={`actual ${s2(r.actual)} s, master ${s2(r.masterUsed)} s`} style={{ display: 'block' }}>
      <rect x={0} y={5} width={W} height={8} rx={4} fill="#F1F5F9" />
      {r.actual > 0 && <rect x={0} y={5} width={x(r.actual)} height={8} rx={4} fill={c} />}
      {r.masterUsed > 0 && <rect x={x(r.masterUsed) - 1} y={1} width={2.5} height={16} fill="#0F172A" />}
    </svg>
  );
}

function exportXlsx(rows, changes, start, end) {
  const H = ['Line', 'Company', 'Model', 'Model code', 'Days', 'Qty', 'Plan qty', 'Master CT = takt (s)', 'Master CT now (s)', 'Actual CT (s)', 'Gap (s)', 'Gap %', 'UPH master', 'UPH actual', 'Status', 'Master CT periods'];
  const body = rows.map((r) => [
    { v: `Line ${r.line}`, s: 'text' }, { v: r.company, s: 'text' }, { v: r.model, s: 'textBold' }, { v: r.modelCode, s: 'text' }, { v: r.days, s: 'int' }, { v: r.qty, s: 'int' },
    { v: r.plan || '', s: 'int' }, { v: r.masterUsed ?? '', s: 'dec2' }, { v: r.masterNow ?? '', s: 'dec2' }, { v: r.actual ?? '', s: 'dec2' },
    { v: r.actual && r.masterUsed ? Math.round((r.actual - r.masterUsed) * 100) / 100 : '', s: 'dec2' }, { v: r.status.gap != null ? Math.round(r.status.gap * 1000) / 10 : '', s: 'signed1' },
    { v: uph(r.masterUsed) ?? '', s: 'int' }, { v: uph(r.actual) ?? '', s: 'int' }, { v: r.status.label, s: 'center' },
    { v: r.segments.map((g) => `${g.cycle ? `${g.cycle}s` : 'no CT'}${g.rev ? ` (R${g.rev})` : ''} ${dm(g.from)}–${dm(g.to)}: ${nf(g.qty)} pcs, actual ${s2(g.actual)}s`).join(' | '), s: 'wrap' },
  ]);
  const sheet1 = { name: 'Master CT vs Actual', cols: H.map((h, i) => ({ width: [8, 16, 26, 14, 6, 9, 9, 11, 11, 10, 8, 8, 9, 9, 16, 60][i] })), freezeRow: 4, headerRow: 4, autoFilter: `A4:P${rows.length + 4}`,
    rows: [[{ v: 'Model master CT vs Actual CT — model wise', s: 'title' }], [{ v: `${dm(start)} to ${dm(end)} · master CT = the Model master of today for every day · actual CT as Plant Efficiency (Std CT × Target ÷ Actual qty; too few qty: none)`, s: 'subtitle' }], [], H.map((h) => ({ v: h, s: 'head' })), ...body] };
  const C = ['From', 'Revision', 'Company', 'Model', 'Code', 'Old CT (s)', 'New CT (s)', 'Change (s)'];
  const sheet2 = { name: 'Master changes', cols: C.map((_, i) => ({ width: [10, 9, 16, 28, 14, 10, 10, 10][i] })), freezeRow: 3, headerRow: 3,
    rows: [[{ v: 'Model master cycle time changes in the period', s: 'title' }], [], C.map((h) => ({ v: h, s: 'head' })), ...changes.map((c) => [{ v: dm(c.from), s: 'center' }, { v: c.rev ? `R${c.rev}` : '', s: 'center' }, { v: c.company, s: 'text' }, { v: c.model, s: 'text' }, { v: c.code, s: 'text' },
      { v: c.old ?? '', s: 'dec1' }, { v: c.inactive ? 'inactive' : c.new ?? '', s: c.inactive ? 'center' : 'dec1' }, { v: c.old != null && c.new != null ? Math.round((c.new - c.old) * 10) / 10 : '', s: 'signed1' }])] };
  downloadXlsx(buildXlsx([sheet1, sheet2]), `Master_CT_vs_Actual_${start}_${end}.xlsx`);
}

export default function TaktCyclePage() {
  const today = serverToday();
  const ids = useOleLines();
  const [per, setPer] = useState('month');
  const [range0, setShared] = useSharedState('range', null);   // 16-12-2026: one period on every page
  const setRange = (a) => setShared({ start: a[0], end: a[1] });
  const [rangeDef] = useState(() => ((() => periodOf('month', today))()));   // the page's own default until a period is picked anywhere
  const range = range0 ? [range0.start, range0.end] : rangeDef;
  const [start, end] = range;
  const [line, setLine] = useSharedState('line', 'all', (v) => v === 'all' || ids.includes(v));   // 26-12-2026: the line picked on any page stays picked here too
  const [company, setCompany] = useState('');
  const [q, setQ] = useState('');
  const [only, setOnly] = useState('');
  const [open, setOpen] = useState({});
  const [plans, setPlans] = useState({});
  const [master, setMaster] = useState({ rows: [], at: null });
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const ctl = useRef(null);

  const load = useCallback(async (fresh = false) => {
    ctl.current?.abort(); const c = new AbortController(); ctl.current = c;
    setLoading(true); setErr('');
    try {
      const [m] = await Promise.all([api.modelMaster(fresh ? { noCache: true } : {}).catch(() => null), loadMaster()]);
      if (m?.rows) setMaster({ rows: m.rows, at: m.updatedAt || Date.now() });
      if (ctl.current !== c) return;
      // the Assembly plan of every day (the planned qty of a model) — 6 days at a time
      const days = []; for (let d = start; d <= end && days.length < 93; d = add(d, 1)) days.push(d);
      const P = {};
      for (let i = 0; i < days.length; i += 6) {
        const got = await Promise.all(days.slice(i, i + 6).map((d) => api.olePlan(d, { signal: c.signal }).then((j) => [d, j?.plan?.rows || j?.plan || []]).catch(() => [d, []])));
        for (const [d, rows] of got) P[d] = Array.isArray(rows) ? rows : [];
        if (ctl.current !== c) return;
      }
      setPlans(P);
    } catch (x) { if (x.name !== 'AbortError') setErr(String(x.message || x)); } finally { if (ctl.current === c) setLoading(false); }
  }, [start, end, ids.join(), today]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPlans({}); load(false); return () => ctl.current?.abort(); }, [load]);
  // 26-12-2026: the lines' answer of the period comes with the Plant Efficiency numbers (one read, as the OLE pages make it)
  const PE = usePeCycles({ start, end, ids });
  const al = PE.D.al;
  const busy = loading || PE.D.loading;
  const refresh = () => { PE.D.reload(); load(true); };

  const all = useMemo(() => (al && PE.find ? buildCtRows({ lines: al.lines, plans, masterOn: (m, d) => masterFor(m, d), today, pe: PE.find }) : []), [al, PE.find, plans, today, master.at]);
  const companies = useMemo(() => [...new Set(all.map((r) => r.company))].sort(), [all]);
  const rows = useMemo(() => {
    const t = q.trim().toUpperCase();
    return all.filter((r) => (line === 'all' || r.line === line) && (!company || r.company === company) && (!t || `${r.model} ${r.modelCode}`.toUpperCase().includes(t))
      && (!only || (only === 'rev' ? r.revChanged : r.status.key === only)));
  }, [all, line, company, q, only]);
  const T = useMemo(() => ctTotals(all.filter((r) => (line === 'all' || r.line === line) && (!company || r.company === company))), [all, line, company]);
  const changes = useMemo(() => masterChangesIn(master.rows, start, end), [master.rows, start, end]);
  const max = useMemo(() => Math.max(10, ...rows.map((r) => Math.max(r.actual || 0, r.masterUsed || 0))) * 1.08, [rows]);
  const down = (al?.lines || []).filter((r) => r && !r.ok);
  const planDays = Object.values(plans).filter((p) => p.length).length;

  // the lines in order, each with its companies
  const groups = useMemo(() => {
    const by = new Map();
    for (const r of rows) { const k = `${r.line}|${r.company}`; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
    return [...by.entries()];
  }, [rows]);

  const chip = (k, label, n, color) => (
    <button key={k || 'all'} type="button" aria-pressed={only === k} onClick={() => setOnly(only === k ? '' : k)} data-testid={`ct-f-${k || 'all'}`}
      style={{ minWidth: 118 }} className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left ${only === k ? 'border-[#1F3864] ring-2 ring-[#1F3864]/30' : 'border-slate-200'} bg-white hover:bg-slate-50`}>
      <span className="text-fs-11 font-bold uppercase tracking-wide text-slate-500">{label}</span>
      <b className="font-mono text-fs-22" style={{ color }}>{n}</b>
    </button>);

  return (
    <div className="flex flex-col gap-3 p-3" data-testid="ctmodel">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <Timer size={20} className="text-[#1F3864]" aria-hidden />
        <div className="mr-2">
          <b className="block text-fs-17 text-[#16324F]">Model master CT vs Actual CT — model wise</b>
          <span className="text-fs-12 text-slate-500">takt = master CT (the Model master of today, for every day) · actual CT as on Plant Efficiency</span>
        </div>
        <div role="group" aria-label="Period" className="flex flex-wrap overflow-hidden rounded-lg border border-slate-300">
          {PERIODS.map(([k, l]) => <button key={k} type="button" aria-pressed={per === k} onClick={() => { setPer(k); setRange(periodOf(k, today)); }}
            className={`h-8 px-2.5 text-fs-12 font-bold ${per === k ? 'bg-[#1F3864] text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>{l}</button>)}
        </div>
        <span className="inline-flex items-center gap-1 text-fs-12">
          <DateField value={start} max={end} onChange={(e) => { if (e.target.value) { setPer(''); setRange([e.target.value, end]); } }} className="h-8 rounded-md border border-slate-300 px-1.5" aria-label="From" />
          –<DateField value={end} min={start} max={today} onChange={(e) => { if (e.target.value) { setPer(''); setRange([start, e.target.value]); } }} className="h-8 rounded-md border border-slate-300 px-1.5" aria-label="To" />
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" onClick={refresh} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-fs-12 font-bold text-slate-700"><RefreshCw size={13} className={busy ? 'animate-spin' : ''} /> Refresh</button>
          <button type="button" disabled={!rows.length} onClick={() => exportXlsx(rows, changes, start, end)} className="inline-flex h-8 items-center gap-1 rounded-md bg-emerald-700 px-2.5 text-fs-12 font-bold text-white disabled:opacity-40" data-testid="ct-excel"><FileSpreadsheet size={14} /> Excel</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        <div role="tablist" aria-label="Line" className="flex flex-wrap gap-1">
          {['all', ...ids].map((l) => <button key={l} type="button" role="tab" aria-selected={line === l} onClick={() => setLine(l)}
            className={`h-8 rounded-full border px-3 text-fs-12 font-bold ${line === l ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
            {l === 'all' ? 'All lines' : <span className="inline-flex items-center gap-1.5"><i style={{ width: 8, height: 8, borderRadius: 8, background: LINE_COLOR[l] || '#64748B', display: 'inline-block' }} />Line {l}</span>}</button>)}
        </div>
        <select value={company} onChange={(e) => setCompany(e.target.value)} className="h-8 rounded-md border border-slate-300 px-2 text-fs-12" aria-label="Company">
          <option value="">All companies</option>{companies.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <label className="relative">
          <Search size={13} className="absolute left-2 top-2.5 text-slate-400" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Model / code" className="h-8 w-48 rounded-md border border-slate-300 pl-7 pr-2 text-fs-12" aria-label="Search model" />
        </label>
        <span className="ml-auto text-fs-12 text-slate-500">{busy && !all.length ? 'Reading the lines…' : `${nf(T.qty)} pcs · ${T.models} line-models · plan found for ${planDays} day(s)`}</span>
      </div>

      {(err || PE.D.err) && <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900">{err || PE.D.err}</div>}
      {down.map((r) => <NoAnswer key={r.line} L={{ ...r, name: r.name || `Line ${r.line}` }} onRetry={refresh} busy={busy} />)}

      <div className="flex flex-wrap gap-2">
        {chip('', 'Line-models', T.models, '#1F3864')}
        {chip('ok', 'On master CT', T.ok, ST.ok[0])}
        {chip('slow', 'Slow ≤15%', T.slow, ST.slow[0])}
        {chip('veryslow', 'Very slow', T.veryslow, ST.veryslow[0])}
        {chip('fast', 'Faster', T.fast, ST.fast[0])}
        {chip('nomaster', 'No master CT', T.nomaster, ST.nomaster[0])}
        {chip('rev', 'CT revised in period', T.revised, '#7C3AED')}
        <div className="flex min-w-[150px] flex-col justify-center rounded-xl border border-slate-200 bg-white px-3 py-2">
          <span className="text-fs-11 font-bold uppercase tracking-wide text-slate-500">Actual vs master (pcs-weighted)</span>
          <b className="font-mono text-fs-22" style={{ color: T.gap == null ? '#64748B' : T.gap <= 0.05 ? ST.ok[0] : T.gap <= 0.15 ? ST.slow[0] : ST.veryslow[0] }}>{pc(T.gap)}</b>
        </div>
      </div>

      <div className="overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm" style={{ maxHeight: 720 }}>
        <table className="w-full border-collapse text-fs-12" style={{ minWidth: 1080 }} aria-label="Master CT vs actual CT by model">
          <thead className="sticky top-0 z-10" style={{ background: '#0F1B2D' }}>
            <tr>{['', 'Model', 'Code', 'Days', 'Qty', 'Master CT (takt) s', 'Actual CT s', 'Gap', 'UPH std / act', 'Actual · master │', 'Status'].map((h, i) => (
              <th key={i} className={`border-b border-slate-600 px-2 py-2 text-fs-11 font-extrabold uppercase tracking-wide ${i >= 3 && i <= 9 ? 'text-right' : 'text-left'}`} style={{ color: '#fff', background: '#0F1B2D' }}>{h}</th>))}</tr>
          </thead>
          <tbody>
            {groups.map(([k, list]) => {
              const [ln, co] = k.split('|'); const G = ctTotals(list);
              return (
                <React.Fragment key={k}>
                  <tr style={{ background: '#ECE8E1' }}>
                    <td colSpan={11} className="px-2 py-1.5">
                      <span className="inline-flex items-center gap-2 font-extrabold text-slate-800">
                        <i style={{ width: 10, height: 10, borderRadius: 10, background: LINE_COLOR[ln] || '#64748B', display: 'inline-block' }} />Line {ln} · {co}
                        <span className="font-mono text-fs-11 font-bold text-slate-500">{list.length} models · {nf(G.qty)} pcs · gap {pc(G.gap)}</span>
                      </span>
                    </td>
                  </tr>
                  {list.map((r) => {
                    const [c, bg] = ST[r.status.key] || ['#64748B', '#fff'];
                    const isOpen = !!open[r.key];
                    return (
                      <React.Fragment key={r.key}>
                        <tr className="cursor-pointer border-b border-slate-100 hover:bg-sky-50" onClick={() => setOpen((o) => ({ ...o, [r.key]: !o[r.key] }))} data-testid={`ct-row-${r.key}`}>
                          <td className="w-6 px-1 text-slate-400">{isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                          <td className="px-2 py-1.5"><b className="text-slate-800">{r.model}</b>{r.revChanged && <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-violet-100 px-1 text-fs-11 font-bold text-violet-700" title="The master CT changed in this period"><History size={10} />revised</span>}</td>
                          <td className="px-2 font-mono text-slate-500">{r.modelCode || '—'}</td>
                          <td className="px-2 text-right font-mono">{r.days}</td>
                          <td className="px-2 text-right font-mono font-bold">{nf(r.qty)}</td>
                          <td className="px-2 text-right font-mono font-bold" title={r.masterNow != null && r.masterNow !== r.masterUsed ? `master now ${r.masterNow} s` : undefined}>
                            {s2(r.masterUsed)}{r.masterNow != null && r.masterUsed != null && Math.abs(r.masterNow - r.masterUsed) >= 0.05 && <div className="text-fs-11 font-normal text-violet-700">now {s2(r.masterNow)}</div>}</td>
                          <td className="px-2 text-right font-mono font-bold" style={{ color: c }} title={r.few ? 'Too few qty for a cycle of its own (as on Plant Efficiency)' : r.actual != null && r.peTarget ? `As Plant Efficiency: Std CT ${s2(r.peStd)} s × target ${nf(r.peTarget)} ÷ ${nf(r.peQty)} made` : undefined} data-testid={`ct-act-${r.key}`}>{s2(r.actual)}</td>
                          <td className="px-2 text-right font-mono" style={{ color: c }}>{r.actual && r.masterUsed ? <>{(r.actual - r.masterUsed > 0 ? '+' : '') + (r.actual - r.masterUsed).toFixed(2)}s<div className="text-fs-11">{pc(r.status.gap)}</div></> : '—'}</td>
                          <td className="px-2 text-right font-mono">{uph(r.masterUsed) ?? '—'} / <b>{uph(r.actual) ?? '—'}</b></td>
                          <td className="px-2"><Bullet r={r} max={max} /></td>
                          <td className="px-2"><span className="whitespace-nowrap rounded px-1.5 py-0.5 text-fs-11 font-extrabold" style={{ color: c, background: bg, border: `1px solid ${c}55` }}>{r.status.label}</span></td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-slate-50"><td />
                            <td colSpan={10} className="px-2 py-2">
                              <div className="text-fs-11 font-bold uppercase tracking-wide text-slate-500">{MASTER_BY_DATE ? 'Master CT periods (as the master had it on each day)' : 'Master CT of the period (the master of today, for every day)'}</div>
                              <table className="mt-1 text-fs-12"><thead><tr className="text-left text-slate-500">{['Days', 'Master CT', 'Revision', 'Pieces', 'Actual CT', 'Gap'].map((h) => <th key={h} className="px-2 py-0.5">{h}</th>)}</tr></thead>
                                <tbody>{r.segments.map((g, i) => (
                                  <tr key={i} className="border-t border-slate-200">
                                    <td className="px-2 py-0.5 font-mono">{dm(g.from)}{g.to !== g.from ? ` → ${dm(g.to)}` : ''} <span className="text-slate-400">({g.days}d)</span></td>
                                    <td className="px-2 font-mono font-bold">{g.cycle ? `${g.cycle} s` : <span className="text-slate-400">none</span>}</td>
                                    <td className="px-2">{g.rev ? <span className="rounded bg-violet-100 px-1 font-bold text-violet-700">R{g.rev}{g.revFrom ? ` from ${dm(g.revFrom)}` : ''}</span> : <span className="text-slate-400">first master</span>}</td>
                                    <td className="px-2 text-right font-mono">{nf(g.qty)}</td>
                                    <td className="px-2 text-right font-mono">{s2(g.actual)}</td>
                                    <td className="px-2 text-right font-mono">{g.actual && g.cycle ? pc((g.actual - g.cycle) / g.cycle) : '—'}</td>
                                  </tr>))}</tbody></table>
                              <div className="mt-1 text-fs-11 text-slate-500">ran {dm(r.first)} → {dm(r.last)} · plan {r.plan ? nf(r.plan) : '—'} pcs · {r.few ? 'too few qty for a cycle of its own' : r.peTarget ? `actual CT as Plant Efficiency: Std CT ${s2(r.peStd)} s × target ${nf(r.peTarget)} ÷ ${nf(r.peQty)} made` : 'no target on Plant Efficiency'}{r.noStdQty ? ` · ${nf(r.noStdQty)} pcs had no master CT that day` : ''}</div>
                            </td>
                          </tr>)}
                      </React.Fragment>);
                  })}
                </React.Fragment>);
            })}
            {!rows.length && <tr><td colSpan={11} className="px-3 py-6 text-center text-slate-500">{busy ? 'Reading the lines…' : 'No model ran in this period (or none matches the filter).'}</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <b className="inline-flex items-center gap-1.5 text-fs-14 text-[#1F3864]"><History size={15} />Model master — cycle time changes in this period</b>
        <span className="ml-2 text-fs-12 text-slate-500">{MASTER_BY_DATE ? 'each change counts from its day on; the days before keep the old CT' : 'for information: the master of today counts for every day, also the days before a change'}</span>
        <div className="mt-2 overflow-auto" style={{ maxHeight: 320 }}>
          <table className="w-full text-fs-12" aria-label="Master cycle time changes">
            <thead><tr className="text-left text-slate-500">{['From', 'Rev', 'Company', 'Model', 'Code', 'Old CT', 'New CT', 'Change'].map((h) => <th key={h} className="border-b border-slate-200 px-2 py-1">{h}</th>)}</tr></thead>
            <tbody>{changes.map((c, i) => (
              <tr key={i} className="border-b border-slate-100">
                <td className="px-2 py-1 font-mono">{dm(c.from)}</td><td className="px-2">{c.rev ? <b className="text-violet-700">R{c.rev}</b> : '—'}</td>
                <td className="px-2">{c.company}</td><td className="px-2 font-semibold">{c.model}</td><td className="px-2 font-mono text-slate-500">{c.code || '—'}</td>
                <td className="px-2 font-mono">{c.old != null ? `${c.old} s` : '—'}</td>
                <td className="px-2 font-mono font-bold">{c.inactive ? <span className="text-slate-500">inactive</span> : c.new != null ? `${c.new} s` : '—'}</td>
                <td className={`px-2 font-mono font-bold ${c.old != null && c.new != null ? (c.new < c.old ? 'text-emerald-700' : 'text-red-700') : ''}`}>{c.old != null && c.new != null ? `${c.new - c.old > 0 ? '+' : ''}${(c.new - c.old).toFixed(1)} s` : ''}</td>
              </tr>))}
              {!changes.length && <tr><td colSpan={8} className="px-2 py-3 text-slate-500">No cycle time change in the master in this period.</td></tr>}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
