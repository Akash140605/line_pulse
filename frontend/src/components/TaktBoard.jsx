import React, { useMemo, useState } from 'react';
import { taktGroups, taktTotal } from '../utils/taktBoard';

/*
 * Takt vs Cycle Time board (12-12-2026, plant: "takt time hamara standard cycle time hai — iske reference me actual
 * company, model, line wise analysis ke liye"). Takt = the Model master's standard cycle; actual = the cycle of Plant
 * Efficiency (26-12-2026: one actual cycle on every page — utils/peCycle).
 * Views: by company · by model · by line · every line × model. Slowest first.
 */
const f1 = (v) => (v == null ? '—' : Number(v).toFixed(1));
const f2 = (v) => (v == null ? '—' : Number(v).toFixed(2));   // 26-12-2026: a line × model row is the Plant Efficiency row — written as there (17.39); groups are qty-weighted means (one decimal)
const nf = (v) => (v == null ? '—' : Math.round(v).toLocaleString('en-IN'));
const tone = (p) => (p == null ? { bg: '#F1F5F9', ink: '#64748B' } : p <= 100 ? { bg: '#DCFCE7', ink: '#166534' } : p <= 110 ? { bg: '#FEF3C7', ink: '#92400E' } : { bg: '#FEE2E2', ink: '#991B1B' });
const VIEWS = [['company', 'By company'], ['model', 'By model'], ['line', 'By line'], ['detail', 'Line × model']];

function Pct({ p }) {
  const t = tone(p);
  return <span className="inline-block rounded px-1.5 py-0.5 text-right font-mono font-extrabold tabular-nums" style={{ minWidth: 64, background: t.bg, color: t.ink }}>{p == null ? '—' : `${p.toFixed(1)}%`}</span>;
}

export default function TaktBoard({ rows = [] }) {
  const [view, setView] = useState('company');
  const [line, setLine] = useState('all');
  const [co, setCo] = useState('all');
  const linesL = useMemo(() => [...new Set(rows.map((r) => r.line))].sort(), [rows]);
  const cosL = useMemo(() => [...new Set(rows.map((r) => r.company || 'No company'))].sort(), [rows]);
  const rs = useMemo(() => rows.filter((r) => (line === 'all' || r.line === line) && (co === 'all' || (r.company || 'No company') === co)), [rows, line, co]);
  const tot = useMemo(() => taktTotal(rs), [rs]);
  const list = useMemo(() => (view === 'detail'
    ? [...rs].sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.qty - a.qty).map((r) => ({ key: `${r.line}|${r.model}`, name: r.model, line: r.line, company: r.company, qty: r.qty, std: r.std, act: r.act, few: r.act == null && !!r.std, pct: r.pct, extraMin: r.extraMin }))
    : taktGroups(rs, view).map((g) => ({ key: g.name, ...g }))), [rs, view]);
  const chip = (on) => `h-8 rounded-full border px-3 text-fs-12 font-bold ${on ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`;
  if (!rows.length) return <p className="rounded-md bg-slate-50 px-3 py-3 text-fs-13 font-semibold text-slate-500">No scans in this period.</p>;
  const maxP = Math.max(120, ...list.map((r) => r.pct || 0));
  return (
    <div className="flex flex-col gap-2" data-testid="takt-board">
      <div className="flex flex-wrap items-center gap-2">
        {VIEWS.map(([k, l]) => <button key={k} type="button" className={chip(view === k)} onClick={() => setView(k)} data-testid={`takt-view-${k}`}>{l}</button>)}
        <select className="h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-12 font-semibold" value={line} onChange={(e) => setLine(e.target.value)} aria-label="Line">
          <option value="all">All lines</option>{linesL.map((l) => <option key={l} value={l}>Line {l}</option>)}
        </select>
        <select className="h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-12 font-semibold" value={co} onChange={(e) => setCo(e.target.value)} aria-label="Company">
          <option value="all">All companies</option>{cosL.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <span className="ml-auto text-fs-12 font-semibold text-slate-600">Std <b className="font-mono">{f1(tot.std)} s</b> · Actual <b className="font-mono">{f1(tot.act)} s</b> · <Pct p={tot.pct} /> · extra <b className="font-mono">{nf(tot.extraMin)} min</b></span>
      </div>
      <div className="overflow-auto rounded-md border border-slate-200" style={{ maxHeight: 420 }}>
        <table className="w-full text-fs-12">
          <thead className="sticky top-0 bg-slate-100 text-left text-slate-600">
            <tr>
              <th className="px-2 py-1.5">{view === 'company' ? 'Company' : view === 'line' ? 'Line' : 'Model'}</th>
              {view === 'detail' && <><th className="px-2">Line</th><th className="px-2">Company</th></>}
              {view !== 'detail' && <th className="px-2 text-right">{view === 'model' ? 'Lines' : 'Models'}</th>}
              <th className="px-2 text-right">Qty</th><th className="px-2 text-right">Std CT (s)</th><th className="px-2 text-right">Actual CT (s)</th>
              <th className="px-2 text-right">Actual vs std</th><th className="px-2" style={{ minWidth: 120 }} /><th className="px-2 text-right">Extra time (min)</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.key} className="border-t border-slate-100">
                <td className="px-2 py-1 font-semibold text-slate-800">{r.name}</td>
                {view === 'detail' && <><td className="px-2">{r.line}</td><td className="px-2">{r.company || '—'}</td></>}
                {view !== 'detail' && <td className="px-2 text-right font-mono">{r.n}</td>}
                <td className="px-2 text-right font-mono">{nf(view === 'detail' ? r.qty : r.allQty)}</td>
                <td className="px-2 text-right font-mono">{r.std ? (view === 'detail' ? f2(r.std) : f1(r.std)) : <span className="text-amber-700">no std</span>}</td>
                <td className="px-2 text-right font-mono">{r.few ? <span className="text-slate-500" title="too few pieces for an actual cycle of its own">too few</span> : view === 'detail' ? f2(r.act) : f1(r.act)}</td>
                <td className="px-2 text-right"><Pct p={r.pct} /></td>
                <td className="px-2"><div className="relative h-2 rounded bg-slate-100"><div className="absolute inset-y-0 left-0 rounded" style={{ width: `${Math.min(100, ((r.pct || 0) / maxP) * 100)}%`, background: tone(r.pct).ink }} /><div className="absolute w-px bg-slate-500" style={{ top: -2, bottom: -2, left: `${(100 / maxP) * 100}%` }} title="Standard (100 %)" /></div></td>
                <td className="px-2 text-right font-mono" style={{ color: (r.extraMin || 0) > 0 ? '#991B1B' : '#166534' }}>{r.extraMin == null ? '—' : nf(r.extraMin)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
