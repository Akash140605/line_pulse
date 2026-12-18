import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useOleLines, useOleData } from './OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { useLastScans } from '../hooks/useLastScans';
import { oleRange, oleSum, normEntry } from '../utils/ole';
import { availDash, perfDash } from '../utils/factorDash';
import { lossCost } from '../utils/lossCost';
import useUiSettings from '../hooks/useUiSettings';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { addDays } from '../utils/mainFilter';

/**
 * 18-12-2026 (plant: "Dixon AI — chaaron line ka numerical data point analysis, popup summary: kal ki, month ki, date range ki"):
 * every line of the plant in one card — PE (A × P × Q), qty against target, idle hours and their top reason, the slowest
 * model, rework and its top defect, the P&L in ₹ — and a written summary in points (in a popup), worked out from the numbers
 * only (no guessing). The same figures as Plant Efficiency and Profit & Loss.
 */
const nf = (v) => (v == null || !Number.isFinite(v) ? '—' : Math.round(v).toLocaleString('en-IN'));
const p1 = (v) => (v == null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(1)}%`);
const hrs = (m) => (m == null || !Number.isFinite(m) ? '—' : `${(m / 60).toFixed(1)} h`);
const rs = (v) => (v == null || !Number.isFinite(v) ? '—' : `₹ ${Math.round(Math.abs(v)).toLocaleString('en-IN')}`);
const tone = (v, ok = 0.95, watch = 0.85) => (v == null ? '#64748B' : v >= ok ? '#15803D' : v >= watch ? '#B45309' : '#C00000');
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');

/** the top defect of a line in the period (rework rows of the Quality entry) */
function topDefect(R, l) {
  const m = new Map();
  for (const d of R?.days || []) for (const r of d.byLine?.[l]?.rows || []) {
    if (r.future || r.closed) continue;
    const e = r.e || normEntry(r.entry);
    for (const x of e.rework || []) { const q = Number(x.qty) || 0; if (q) m.set(x.reason || 'Not given', (m.get(x.reason || 'Not given') || 0) + q); }
  }
  const t = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  return t ? { name: t[0], qty: t[1] } : null;
}

/** the points of one line, from its numbers */
function pointsOf(x) {
  const P = [];
  if (!x.qty && !x.planned) return ['No production in this period.'];
  P.push(`Plant Efficiency (PE) ${p1(x.ole)} = Availability ${p1(x.A)} × Performance ${p1(x.P)} × Quality ${p1(x.Q)}.`);
  if (x.target) {
    const d = x.qty - x.target;
    P.push(`Made ${nf(x.qty)} against a target of ${nf(x.target)} — ${d >= 0 ? `${nf(d)} more than the target` : `${nf(-d)} short`} (${p1(x.target ? x.qty / x.target : null)}).`);
  } else P.push(`Made ${nf(x.qty)} qty (no target for this period).`);
  const weak = [['Availability', x.A], ['Performance', x.P], ['Quality', x.Q]].filter(([, v]) => v != null).sort((a, b) => a[1] - b[1])[0];
  if (weak && weak[1] < 0.95) P.push(`Weakest factor: ${weak[0]} at ${p1(weak[1])} — work on it first.`);
  if (x.idle > 0) P.push(`Idle ${hrs(x.idle)} out of ${hrs(x.planned)} planned${x.topReason ? `; the top reason is "${x.topReason.name}" (${hrs(x.topReason.min)})` : ''}${x.topDept ? `, mostly ${x.topDept.name}` : ''}.`);
  else P.push('No idle time written.');
  if (x.worst) P.push(`Slowest model against its standard cycle: ${x.worst}.`);
  if (x.act && x.std) P.push(`Cycle time ${x.act.toFixed(2)} s against a standard of ${x.std.toFixed(2)} s (${x.act <= x.std ? 'faster' : 'slower'} than standard).`);
  if (x.rework > 0) P.push(`Rework ${nf(x.rework)} qty${x.defect ? `; top defect "${x.defect.name}" (${nf(x.defect.qty)})` : ''}.`);
  if (x.pl != null) P.push(`P&L ${x.pl > 0.5 ? `${rs(x.pl)} loss` : x.pl < -0.5 ? `${rs(x.pl)} profit` : '₹ 0'} (Availability ${rs(x.availRs)}, Performance ${x.perfRs > 0.5 ? `${rs(x.perfRs)} loss` : x.perfRs < -0.5 ? `${rs(x.perfRs)} profit` : '₹ 0'}, Quality ${rs(x.qualRs)}).`);
  if (x.achUpph != null && x.tgtUpph) P.push(`UPPH ${x.achUpph.toFixed(2)} against a target of ${x.tgtUpph.toFixed(2)}.`);
  return P;
}

export default function DixonAiLines() {
  const ALL = useOleLines();
  const today = serverToday();
  const yest = addDays(today, -1);
  const [mode, setMode] = useState('yest');
  const [rng, setRng] = useState({ start: `${today.slice(0, 8)}01`, end: today });
  const range = mode === 'yest' ? { start: yest, end: yest } : mode === 'month' ? { start: `${today.slice(0, 8)}01`, end: today } : rng;
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL });
  const R0 = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: ALL }) : null),
    [D.al, settings, D.ent.entries, range.start, range.end, today, D.endMin, ALL]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastScans = useLastScans({ R: R0, ids: ALL, today });
  const R = useMemo(() => (R0 && Object.keys(lastScans).length ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids: ALL, lastScans }) : R0),
    [R0, lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const { ui } = useUiSettings();
  const hpr = ui?.hpr || { rate: 65 };
  const [rates, setRates] = useState(null);
  useEffect(() => { let off = false; api.oleCost().then((r) => { if (!off) setRates(r?.cost || {}); }).catch(() => { if (!off) setRates({}); }); return () => { off = true; }; }, []);
  const rows = useMemo(() => {
    if (!R) return [];
    let PL = null; try { PL = rates ? lossCost(R, ALL, { setups: D.ent.setup, hpr, cost: rates }) : null; } catch { PL = null; }
    return ALL.map((l) => {
      const t = oleSum((R.days || []).map((d) => d.byLine?.[l]?.total));
      const a = availDash(R, [l]).lines[0] || {};
      const p = perfDash(R, [l]).lines[0] || {};
      const c = (PL?.lines || []).find((x) => String(x.line) === String(l));
      return {
        line: l, ole: t.ole ?? null, A: t.A ?? null, P: t.P ?? null, Q: t.Q ?? null, qty: p.qty || t.qty || 0, target: p.target || null,
        planned: a.planned || 0, idle: a.idle || 0, topReason: a.topReason || null, topDept: a.topDept || null,
        worst: p.worst || null, std: p.std || null, act: p.act || null, rework: t.rework || 0, defect: topDefect(R, l),
        pl: c ? c.lossRs : null, availRs: c?.availRs, perfRs: c?.perfRs, qualRs: c?.qualRs, achUpph: c?.achUpph ?? null, tgtUpph: c?.tgtUpph ?? null,
      };
    });
  }, [R, rates, ALL, D.ent.setup]); // eslint-disable-line react-hooks/exhaustive-deps
  const best = [...rows].filter((r) => r.ole != null).sort((a, b) => b.ole - a.ole);
  const plant = useMemo(() => {
    if (!rows.length) return [];
    const qty = rows.reduce((a, r) => a + r.qty, 0), tgt = rows.reduce((a, r) => a + (r.target || 0), 0);
    const idle = rows.reduce((a, r) => a + r.idle, 0), pl = rows.reduce((a, r) => a + (r.pl || 0), 0);
    const P = [`All ${rows.length} lines made ${nf(qty)}${tgt ? ` against a target of ${nf(tgt)} (${p1(qty / tgt)})` : ''}.`];
    if (best.length) P.push(`Best line: Line ${best[0].line} (PE ${p1(best[0].ole)}); needs most attention: Line ${best[best.length - 1].line} (PE ${p1(best[best.length - 1].ole)}).`);
    if (idle > 0) { const w = [...rows].sort((a, b) => b.idle - a.idle)[0]; P.push(`Idle time ${hrs(idle)} in all — most on Line ${w.line} (${hrs(w.idle)}).`); }
    const rw = [...rows].sort((a, b) => b.rework - a.rework)[0]; if (rw?.rework) P.push(`Most rework: Line ${rw.line} (${nf(rw.rework)} qty${rw.defect ? `, "${rw.defect.name}"` : ''}).`);
    if (rates) P.push(`P&L of the plant: ${pl > 0 ? `${rs(pl)} loss` : `${rs(pl)} profit`}.`);
    return P;
  }, [rows, rates]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pop, setPop] = useState(null);   // { title, points }
  const periodText = range.start === range.end ? dmy(range.start) : `${dmy(range.start)} – ${dmy(range.end)}`;
  const btn = (on) => `h-9 rounded-md border px-3 text-fs-13 font-bold ${on ? 'bg-dixon-navy text-white' : 'border-slate-300 bg-white text-[#1F3864] hover:bg-slate-50'}`;
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid="dixon-ai-lines">
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles size={18} style={{ color: '#1F4E8C' }} aria-hidden />
        <h2 className="text-fs-18 font-extrabold" style={{ color: '#0B2545' }}>Dixon AI — line by line</h2>
        <span className="text-fs-13 text-slate-500">{periodText}</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button type="button" className={btn(mode === 'yest')} onClick={() => setMode('yest')}>Yesterday</button>
          <button type="button" className={btn(mode === 'month')} onClick={() => setMode('month')}>This month</button>
          <button type="button" className={btn(mode === 'range')} onClick={() => setMode('range')}>Date range</button>
          {mode === 'range' && (<>
            <input type="date" value={rng.start} max={rng.end} onChange={(e) => setRng((r) => ({ ...r, start: e.target.value || r.start }))} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="From" />
            <input type="date" value={rng.end} max={today} min={rng.start} onChange={(e) => setRng((r) => ({ ...r, end: e.target.value || r.end }))} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13" aria-label="To" />
          </>)}
          <button type="button" data-testid="ai-plant-summary" disabled={!rows.length} onClick={() => setPop({ title: `All lines · ${periodText}`, points: [...plant, ...rows.map((r) => `Line ${r.line}: PE ${p1(r.ole)}, ${nf(r.qty)} qty${r.target ? ` / ${nf(r.target)}` : ''}, idle ${hrs(r.idle)}.`)] })}
            className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-fs-13 font-bold text-white disabled:opacity-50" style={{ background: 'linear-gradient(90deg,#0B2545,#1F4E8C)' }}><Sparkles size={14} aria-hidden /> Plant summary</button>
        </div>
      </div>
      {!R ? <p className="py-6 text-center text-fs-14 text-slate-500">Reading the numbers…</p> : (
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
          {rows.map((r) => (
            <div key={r.line} className="flex flex-col gap-2 rounded-xl p-3" style={{ border: '2px solid #0B2545' }} data-testid={`ai-line-${r.line}`}>
              <div className="flex items-center gap-2">
                <span className="lp-linepill">Line {r.line}</span>
                <span className="ml-auto rounded-md px-2 py-0.5 font-mono text-fs-15 font-extrabold text-white" style={{ background: tone(r.ole) }}>PE {p1(r.ole)}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center">
                {[['Availability', r.A], ['Performance', r.P], ['Quality', r.Q]].map(([k, v]) => (
                  <div key={k} className="rounded-md bg-slate-50 px-1 py-1"><div className="text-fs-11 font-bold uppercase text-slate-500">{k}</div><div className="font-mono text-fs-15 font-extrabold" style={{ color: tone(v) }}>{p1(v)}</div></div>))}
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-fs-13">
                <span className="text-slate-500">Qty / target</span><b className="text-right font-mono">{nf(r.qty)} / {nf(r.target)}</b>
                <span className="text-slate-500">Idle time</span><b className="text-right font-mono" style={{ color: r.idle > 0 ? '#C00000' : undefined }}>{hrs(r.idle)}</b>
                <span className="text-slate-500">Rework</span><b className="text-right font-mono">{nf(r.rework)}</b>
                <span className="text-slate-500">P&amp;L</span><b className="text-right font-mono" style={{ color: r.pl == null ? undefined : r.pl > 0 ? '#C00000' : '#15803D' }}>{r.pl == null ? '—' : Math.abs(r.pl) < 0.5 ? '₹ 0' : `${rs(r.pl)} ${r.pl > 0 ? 'loss' : 'profit'}`}</b>
              </div>
              <button type="button" data-testid={`ai-line-summary-${r.line}`} onClick={() => setPop({ title: `Line ${r.line} · ${periodText}`, points: pointsOf(r) })}
                className="mt-auto inline-flex h-9 items-center justify-center gap-1.5 rounded-md text-fs-13 font-bold" style={{ border: '1px solid #1F4E8C', background: '#EEF4FC', color: '#0B2545' }}><Sparkles size={14} aria-hidden /> Summary</button>
            </div>
          ))}
        </div>
      )}
      {pop && (
        <div className="fixed inset-0 flex items-center justify-center p-4" style={{ zIndex: 3000, background: 'rgba(15,23,42,.45)' }} role="dialog" aria-label={pop.title} onClick={() => setPop(null)}>
          <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()} data-testid="ai-popup">
            <div className="flex items-center gap-2 rounded-t-2xl px-4 py-3 text-white" style={{ background: 'linear-gradient(90deg,#0B2545,#1F4E8C)' }}>
              <Sparkles size={18} aria-hidden /><b className="text-fs-16">Dixon AI · {pop.title}</b>
              <button type="button" onClick={() => setPop(null)} className="ml-auto rounded p-1 hover:bg-white/15" aria-label="Close"><X size={18} /></button>
            </div>
            <ul className="flex flex-col gap-2 px-5 py-4 text-fs-14 text-slate-800">
              {pop.points.map((p, i) => <li key={i} className="flex gap-2"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: '#1F4E8C' }} aria-hidden />{p}</li>)}
            </ul>
            <p className="px-5 pb-4 text-fs-12 text-slate-500">Worked out from the plant's numbers (Plant Efficiency, Profit &amp; Loss) for this period — no guessing.</p>
          </div>
        </div>
      )}
    </section>
  );
}
