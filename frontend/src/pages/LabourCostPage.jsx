import DateField from '../components/DateField';
import React, { useEffect, useMemo, useState } from 'react';
import { Download, IndianRupee, Save } from 'lucide-react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { nf, useOleLines } from '../components/OleParts';
import OleSource from '../components/OleSource';
import useKpiSetup, { loadKpiSetup } from '../hooks/useKpiSetup';
import useUiSettings from '../hooks/useUiSettings';
import { useAuth } from '../components/AuthGate';
import { stdMpOf } from '../utils/lossCost';
import { labourCost, otRateOf } from '../utils/labourCost';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * Labour cost / unit (14-12-2026, plant: "labour cost/unit ki bhi tab de") — KPI 29 in full: line-day by line-day the
 * man-hours (manpower entry, else Morning entry, else std manpower), the wage cost (entry, else wage rates), the pieces and
 * ₹ / unit; by line, by day (trend), the share of OT; the wage rates kept here by the admin (KPI setup → Wage rates).
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const TH = { background: '#1F3864', color: '#FFFFFF' };
const th = 'border border-slate-300 px-1.5 py-1 text-left text-fs-12 font-bold';
const td = 'border border-slate-200 px-1.5 py-1 text-fs-12';
const lbl = 'block text-fs-11 font-bold uppercase text-slate-500';
const inp = 'h-9 w-full rounded-md border border-slate-300 px-2 text-fs-13';
const rs = (v, d = 2) => (v == null ? '—' : `₹ ${Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })}`);
const f1 = (v) => (v == null ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 1 }));
const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
const p2 = (n) => String(n).padStart(2, '0');

export default function LabourCostPage() {
  const ALL = useOleLines();
  const me = useAuth() || {};
  const isAdmin = me.role === 'admin';
  const K = useKpiSetup();
  const { ui } = useUiSettings();
  const today = serverToday();
  const [rng, setRng] = useState({ from: `${today.slice(0, 8)}01`, to: today, line: 'all' });
  const [run, setRun] = useState({ from: `${today.slice(0, 8)}01`, to: today });
  const [ctx, setCtx] = useState(null);
  const [mp, setMp] = useState([]);
  const [cost, setCost] = useState(null);
  const [wEdit, setWEdit] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { api.oleCost().then((r) => setCost(r?.cost || {})).catch(() => setCost({})); }, []);
  useEffect(() => { setCtx(null); api.kpiRecs(['manpower'], run.from, run.to).then((j) => setMp(j.rows?.manpower || [])).catch(() => setMp([])); }, [run.from, run.to]);
  const wages = K.setup?.masters?.wages || [];
  const ids = rng.line === 'all' ? ALL : [rng.line];
  const L = useMemo(() => (ctx ? labourCost({ days: ctx.R.days, ids, setup: ctx.D.ent.setup || {}, manpower: mp, wages, stdMp: Object.fromEntries(ALL.map((l) => [l, stdMpOf(cost, l)])), otFrom: ui?.hpr?.otFrom || '18:00' }) : null),
    [ctx, mp, wages, cost, ids.join(), ui?.hpr?.otFrom]); // eslint-disable-line react-hooks/exhaustive-deps
  const quick = (k) => { const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)); if (k === 'month') return [`${today.slice(0, 8)}01`, today]; const d = new Date(y, m - 2, 1), e = new Date(y, m - 1, 0); return [`${d.getFullYear()}-${p2(d.getMonth() + 1)}-01`, `${e.getFullYear()}-${p2(e.getMonth() + 1)}-${p2(e.getDate())}`]; };
  const saveWages = async () => {
    const rows = wEdit.filter((w) => Number(w.perHour) > 0).map((w) => ({ ...(w.line ? { line: Number(w.line) } : {}), perHour: Number(w.perHour), ...(Number(w.otPerHour) > 0 ? { otPerHour: Number(w.otPerHour) } : {}) }));
    setMsg('Saving the wage rates…');
    try { await api.saveKpiMaster('wages', rows); await loadKpiSetup(); setWEdit(null); setMsg(`Wage rates saved · ${rows.length}`); } catch (e) { setMsg(`Not saved: ${e.message}`); }
  };
  const excel = () => {
    const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprText' });
    downloadXlsx(buildXlsx([{ name: 'Labour cost per unit', freezeRow: 1, cols: [12, 8, 16, 8, 10, 10, 10, 12, 12, 12, 10, 10].map((width) => ({ width })),
      rows: [['Date', 'Line', 'Man-hours from', 'Manpower', 'Normal man-h', 'OT man-h', 'Qty', 'Wage ₹', 'OT ₹', 'Cost ₹', '₹ / unit', 'Units / man-h worked'].map(H),
        ...L.rows.map((r) => [dmy(r.date), `Line ${r.line}`, r.src, r.mp ?? '', f1(r.normalMh), f1(r.otMh), r.qty, f1(r.wageCost), f1(r.otCost), r.cost == null ? 'no wage rate' : f1(r.cost), r.perUnit == null ? '' : r.perUnit.toFixed(2), r.upmh == null ? '' : r.upmh.toFixed(2)].map(C)),
        ['Total', '', '', '', f1(L.total.mh - L.total.otMh), f1(L.total.otMh), L.total.qty, '', f1(L.total.otCost), f1(L.total.cost), L.total.perUnit == null ? '' : L.total.perUnit.toFixed(2), L.total.upmh == null ? '' : L.total.upmh.toFixed(2)].map(H)] }]), `Labour cost per unit ${run.from} to ${run.to}.xlsx`);
  };
  const maxDay = L ? Math.max(0.01, ...L.byDay.map((d) => d.perUnit || 0)) : 1;

  return (
    <div className="flex flex-col gap-3 p-2" data-testid="labourcost">
      <OleSource key={`${run.from}|${run.to}`} start={run.from} end={run.to} ids={ALL} onReady={(c, e) => { if (c) setCtx(c); if (e) setMsg(`Data could not be read: ${e}`); }} />
      <div className={`${card} flex flex-wrap items-center gap-2`}>
        <IndianRupee size={20} className="text-[#1F3864]" aria-hidden />
        <div className="min-w-0 flex-1"><b className="block text-fs-17 text-[#1F3864]">Labour cost / unit — KPI 29</b>
          <span className="text-fs-12 text-slate-500">(wages + OT cost) ÷ pieces made · man-hours: manpower entry, else Morning entry, else std manpower · OT after {ui?.hpr?.otFrom || '18:00'} as the shift rules pay it (from 45 min, to the nearest half hour)</span></div>
      </div>
      <div className={`${card} flex flex-wrap items-end gap-2`}>
        <label><span className={lbl}>From</span><DateField value={rng.from} max={rng.to} onChange={(e) => e.target.value && setRng({ ...rng, from: e.target.value })} className={inp} aria-label="From" /></label>
        <label><span className={lbl}>To</span><DateField value={rng.to} min={rng.from} max={today} onChange={(e) => e.target.value && setRng({ ...rng, to: e.target.value })} className={inp} aria-label="To" /></label>
        <label><span className={lbl}>Line</span><select value={rng.line} onChange={(e) => setRng({ ...rng, line: e.target.value })} className={inp} aria-label="Line"><option value="all">All lines</option>{ALL.map((l) => <option key={l} value={l}>Line {l}</option>)}</select></label>
        {[['month', 'This month'], ['last', 'Last month']].map(([k, l]) => <button key={k} type="button" onClick={() => { const [a, b] = quick(k); setRng({ ...rng, from: a, to: b }); setRun({ from: a, to: b }); }} className="h-9 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700">{l}</button>)}
        <button type="button" onClick={() => setRun({ from: rng.from, to: rng.to })} className="h-9 rounded-lg bg-[#1F3864] px-3 text-fs-13 font-bold text-white" data-testid="lc-show">Show</button>
        <button type="button" disabled={!L?.rows.length} onClick={excel} data-lp-xl="keep" className="ml-auto inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-700 px-3 text-fs-13 font-bold text-white disabled:opacity-40" data-testid="lc-excel"><Download size={14} /> Excel</button>
      </div>
      {msg && <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-fs-12 font-semibold text-slate-700">{msg}</div>}
      {!wages.length && <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fs-12 font-semibold text-amber-900">No wage rate is set — the cost is worked out only where the manpower entry has the wages. {isAdmin ? 'Set the wage rates below.' : 'The admin sets the wage rates.'}</div>}

      {!L ? <div className={card}>Reading the lines…</div> : (<>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }} data-testid="lc-tiles">
          {[['Labour cost / unit', rs(L.total.perUnit), '#C2410C'], ['Labour cost', rs(L.total.cost, 0), '#1F3864'], ['Qty', nf(L.total.qty), '#1F3864'], ['Man-hours paid', f1(L.total.mh), '#1F3864'], ['Units / man-hour', L.total.upmh == null ? '—' : L.total.upmh.toFixed(2), '#15803D', `on ${f1(L.total.workMh)} man-hours worked`], ['OT %', L.total.otPct == null ? '—' : `${(L.total.otPct * 100).toFixed(1)}%`, '#B45309', 'OT ÷ normal man-hours']].map(([k, v, c, sub]) => (
            <div key={k} className={card}><span className={lbl}>{k}</span><b className="font-mono text-fs-20" style={{ color: c }}>{v}</b>{sub && <span className="block text-fs-11 text-slate-500">{sub}</span>}</div>))}
        </div>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))' }}>
          <div className={card}>
            <b className="mb-2 block text-fs-14 text-[#1F3864]">Line wise</b>
            <table className="w-full border-collapse"><thead><tr>{['Line', 'Qty', 'Man-h', 'Cost', '₹ / unit'].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
              <tbody>{L.byLine.map((b) => <tr key={b.key}><td className={`${td} font-bold`}>Line {b.key}</td><td className={`${td} text-right font-mono`}>{nf(b.qty)}</td><td className={`${td} text-right font-mono`}>{f1(b.mh)}</td><td className={`${td} text-right font-mono`}>{rs(b.cost, 0)}</td><td className={`${td} text-right font-mono font-bold`} style={{ color: '#C2410C' }}>{rs(b.perUnit)}</td></tr>)}</tbody></table>
          </div>
          <div className={card}>
            <b className="mb-2 block text-fs-14 text-[#1F3864]">₹ / unit day by day</b>
            <div className="flex flex-col gap-1">{L.byDay.map((d) => <div key={d.key} className="flex items-center gap-2 text-fs-12"><span className="w-20 shrink-0 font-mono">{dmy(d.key)}</span>
              <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100"><div style={{ width: `${((d.perUnit || 0) / maxDay) * 100}%`, height: '100%', background: '#EA580C' }} /></div>
              <span className="w-20 shrink-0 text-right font-mono font-bold">{rs(d.perUnit)}</span></div>)}
              {!L.byDay.length && <span className="text-fs-12 text-slate-500">No production in this period.</span>}</div>
          </div>
        </div>
        <div className={`${card} overflow-x-auto`}>
          <b className="mb-2 block text-fs-14 text-[#1F3864]">Line-day details</b>
          <table className="w-full border-collapse" style={{ minWidth: 900 }} data-testid="lc-table">
            <thead><tr>{['Date', 'Line', 'Man-hours from', 'Manpower', 'Normal man-h', 'OT man-h', 'Qty', 'Cost', '₹ / unit', 'Units / man-h'].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
            <tbody>{[...L.rows].reverse().map((r) => <tr key={`${r.date}|${r.line}`}><td className={td}>{dmy(r.date)}</td><td className={td}>Line {r.line}</td><td className={td}>{r.src}</td><td className={`${td} text-right font-mono`}>{r.mp ?? '—'}</td><td className={`${td} text-right font-mono`}>{f1(r.normalMh)}</td><td className={`${td} text-right font-mono`}>{f1(r.otMh)}</td><td className={`${td} text-right font-mono`}>{nf(r.qty)}</td><td className={`${td} text-right font-mono`}>{r.cost == null ? <span className="text-amber-700">no rate</span> : rs(r.cost, 0)}</td><td className={`${td} text-right font-mono font-bold`} style={{ color: '#C2410C' }}>{rs(r.perUnit)}</td><td className={`${td} text-right font-mono`}>{r.upmh == null ? '—' : r.upmh.toFixed(2)}</td></tr>)}</tbody>
          </table>
        </div>
      </>)}

      <div className={card}>
        <div className="mb-2 flex flex-wrap items-center gap-2"><b className="text-fs-14 text-[#1F3864]">Wage rates</b><span className="text-fs-12 text-slate-500">₹ per man-hour · line blank = every line · the same list as KPI setup → Wage rates</span>
          {isAdmin && (!wEdit ? <button type="button" onClick={() => setWEdit(wages.length ? wages.map((w) => ({ ...w, line: w.line ? String(w.line) : '' })) : [{ line: '', perHour: '', otPerHour: '' }])} className="ml-auto h-9 rounded-lg bg-[#1F3864] px-3 text-fs-13 font-bold text-white" data-testid="lc-wedit">Edit rates</button>
            : <div className="ml-auto flex gap-2"><button type="button" onClick={() => setWEdit([...wEdit, { line: '', perHour: '', otPerHour: '' }])} className="h-9 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700">+ Rate</button>
              <button type="button" onClick={saveWages} className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-fs-13 font-bold text-white" data-testid="lc-wsave"><Save size={14} /> Save rates</button>
              <button type="button" onClick={() => setWEdit(null)} className="h-9 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700">Cancel</button></div>)}</div>
        <table className="border-collapse" style={{ minWidth: 420 }}><thead><tr>{['Line', '₹ / man-hour', 'OT ₹ / man-hour', ''].map((h) => <th key={h} className={th} style={TH}>{h}</th>)}</tr></thead>
          <tbody>{(wEdit || wages).map((w, i) => <tr key={i}>{wEdit ? <>
            <td className={td}><select value={w.line || ''} onChange={(e) => setWEdit(wEdit.map((x, j) => (j === i ? { ...x, line: e.target.value } : x)))} className={inp} aria-label="Rate line"><option value="">All lines</option>{ALL.map((l) => <option key={l} value={l}>Line {l}</option>)}</select></td>
            <td className={td}><input value={w.perHour ?? ''} inputMode="decimal" onChange={(e) => setWEdit(wEdit.map((x, j) => (j === i ? { ...x, perHour: e.target.value } : x)))} className={inp} aria-label="Wage per man-hour" /></td>
            <td className={td}><input value={w.otPerHour ?? ''} inputMode="decimal" onChange={(e) => setWEdit(wEdit.map((x, j) => (j === i ? { ...x, otPerHour: e.target.value } : x)))} className={inp} aria-label="OT per man-hour" /></td>
            <td className={td}><button type="button" onClick={() => setWEdit(wEdit.filter((_, j) => j !== i))} className="text-red-700" aria-label="Remove rate">✕</button></td></>
            : <><td className={td}>{w.line ? `Line ${w.line}` : 'All lines'}</td><td className={`${td} text-right font-mono`}>{rs(w.perHour)}</td><td className={`${td} text-right font-mono`}>{w.otPerHour ? rs(w.otPerHour) : `${rs(otRateOf(w))} (double)`}</td><td className={td}></td></>}</tr>)}
            {!(wEdit || wages).length && <tr><td colSpan={4} className={`${td} text-slate-500`}>No wage rate yet.</td></tr>}</tbody></table>
      </div>
    </div>
  );
}
