import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Zap, RefreshCw, Download, Search } from 'lucide-react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * HVIR tests (10-12-2026, plant: "ek alag tab banao HVIR ke naam se, unse link mat karna, admin pe dikhao, sab filter
 * laga ke achhe se"). The electrical safety tester's own database (DB_SafetyAnalyzer.dbo.tbl_TestResult on
 * 192.168.2.97): Ground, IR, HV, Run and Leakage test of every panel — read only (api/hvir.php), kept apart from the line
 * databases (no link to the lines, models or OLE).
 */
const TESTS = [['GT', 'Ground test', 'GroundTest', 'GTResult'], ['IR', 'Insulation (IR)', 'IR', 'IRResult'], ['HV', 'High voltage (HV)', 'HVLeakageCurrent', 'HVResult'], ['RT', 'Run test', 'RunTestWattage', 'RTResult'], ['LC', 'Leakage current', 'LeakageCurrent', 'LCResult']];
const nf = (v) => (v == null ? '—' : Number(v).toLocaleString('en-IN'));
const pc = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '—');
const card = 'rounded-xl border border-slate-200 bg-white shadow-sm';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-fs-13 font-bold disabled:opacity-50';
const fmt = (v) => (v == null ? '' : typeof v === 'object' && v.date ? String(v.date).slice(0, 19) : String(v).replace(/\.0+$/, '').replace(/(\d{2}:\d{2}:\d{2})\.\d+$/, '$1'));
const isFail = (v) => String(v ?? '').trim().toLowerCase() === 'fail';
const isPass = (v) => String(v ?? '').trim().toLowerCase() === 'pass';
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };

export default function HvirPage() {
  const today = serverToday();
  const [f, setF] = useState({ from: today, to: today, result: '', line: '', customer: '', fail: '', q: '' });
  const [qIn, setQIn] = useState('');
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [allCols, setAllCols] = useState(true);
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }));

  const load = useCallback(async () => {
    setBusy(true); setErr('');
    try {
      const j = await api.hvir({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '')), limit: 5000 });
      if (!j?.ok) { setErr(j?.error || 'No answer'); setD(j?.setup ? { setup: true } : null); } else setD(j);
    } catch (e) { setErr(String(e.message || e)); }
    setBusy(false);
  }, [f]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setTimeout(() => set('q', qIn.trim()), 500); return () => clearTimeout(t); }, [qIn]);

  const S = d?.summary;
  const rows = d?.rows || [];
  const cols = d?.cols || [];
  const shownCols = allCols ? cols : cols.filter((c) => ['TRId', 'PanelCode', 'AssyLine', 'FinalResult', 'TestDateTime', 'CustomerCode', 'GTResult', 'IRResult', 'HVResult', 'RTResult', 'LCResult'].includes(c));
  const ci = useMemo(() => Object.fromEntries(cols.map((c, i) => [c, i])), [cols]);
  const lines = useMemo(() => (S?.byLine || []).map((x) => String(x.k)).filter((x) => x && x !== 'null'), [S]);
  const customers = useMemo(() => (S?.byCustomer || []).map((x) => String(x.k)).filter((x) => x && x !== 'null'), [S]);
  const maxH = Math.max(1, ...(S?.byHour || []).map((x) => Number(x.n) || 0));
  const days = S?.byDay || [];

  const exportXl = () => {
    if (!d?.rows) return;
    const sum = {
      name: 'Summary', cols: [26, 12, 12, 12, 10].map((width) => ({ width })),
      rows: [
        [{ v: `HVIR tests ${f.from}${f.to !== f.from ? ` to ${f.to}` : ''}`, s: 'textBold' }],
        ['', 'Tests', 'Pass', 'Fail', 'Pass %'].map((v) => ({ v, s: 'head' })),
        [{ v: 'All', s: 'textBold' }, { v: S.total, s: 'int' }, { v: S.pass, s: 'int' }, { v: S.fail, s: 'int' }, { v: pc(S.pass, S.total), s: 'text' }],
        ...S.byLine.map((x) => [{ v: `Line ${x.k}`, s: 'text' }, { v: Number(x.n), s: 'int' }, { v: Number(x.n) - Number(x.fail), s: 'int' }, { v: Number(x.fail), s: 'int' }, { v: pc(Number(x.n) - Number(x.fail), Number(x.n)), s: 'text' }]),
        [],
        ['Test', 'Fails'].map((v) => ({ v, s: 'head' })),
        ...TESTS.map(([k, name]) => [{ v: name, s: 'text' }, { v: S.byTest[k], s: 'int' }]),
      ],
    };
    const data = {
      name: 'HVIR tests', cols: cols.map((c) => ({ width: c === 'PanelCode' ? 28 : c === 'TestDateTime' ? 20 : 16 })),
      rows: [cols.map((v) => ({ v, s: 'head' })), ...rows.map((r) => r.map((v) => ({ v: fmt(v), s: 'text' })))],
      freezeRow: 1, headerRow: 1,
    };
    downloadXlsx(buildXlsx([sum, data]), `HVIR tests ${f.from}${f.to !== f.from ? `_${f.to}` : ''}.xlsx`);
  };

  const chip = (on) => `h-8 rounded-md px-3 text-fs-13 font-bold ${on ? 'bg-[#1F3864] text-white' : 'border border-slate-300 bg-white text-slate-700'}`;
  const quick = [['Today', today, today], ['Yesterday', addDays(today, -1), addDays(today, -1)], ['Last 7 days', addDays(today, -6), today], ['This month', `${today.slice(0, 8)}01`, today]];
  return (
    <div className="flex flex-col gap-3 p-3" data-testid="hvir">
      <div className={`${card} flex flex-wrap items-center gap-2 p-3`}>
        <Zap size={18} className="text-amber-600" aria-hidden /><b className="text-fs-17 text-[#1F3864]">HVIR tests</b>
        <span className="text-fs-12 text-slate-500">electrical safety tester · DB_SafetyAnalyzer (192.168.2.97) · read only · not linked to the lines</span>
        <span className="ml-auto flex gap-2">
          <button type="button" className={`${btn} border-slate-300 bg-white text-slate-700`} onClick={load} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} aria-hidden /> Refresh</button>
          <button type="button" className={`${btn} border-[#1F3864] bg-[#1F3864] text-white`} onClick={exportXl} disabled={!rows.length} data-testid="hvir-export"><Download size={14} aria-hidden /> Excel</button>
        </span>
      </div>

      <div className={`${card} flex flex-wrap items-center gap-2 p-3`} aria-label="Filters">
        {quick.map(([l, a, b]) => <button key={l} type="button" className={chip(f.from === a && f.to === b)} onClick={() => setF((o) => ({ ...o, from: a, to: b }))}>{l}</button>)}
        <label className="ml-1 inline-flex items-center gap-1 text-fs-13">From <input type="date" className="h-8 rounded-md border border-slate-300 px-2" value={f.from} max={today} onChange={(e) => e.target.value && set('from', e.target.value)} /></label>
        <label className="inline-flex items-center gap-1 text-fs-13">To <input type="date" className="h-8 rounded-md border border-slate-300 px-2" value={f.to} max={today} onChange={(e) => e.target.value && set('to', e.target.value)} /></label>
        <select className="h-8 rounded-md border border-slate-300 px-2 text-fs-13" value={f.result} onChange={(e) => set('result', e.target.value)} aria-label="Final result"><option value="">Pass and Fail</option><option value="Pass">Pass only</option><option value="Fail">Fail only</option></select>
        <select className="h-8 rounded-md border border-slate-300 px-2 text-fs-13" value={f.line} onChange={(e) => set('line', e.target.value)} aria-label="Assy line"><option value="">All assy lines</option>{[...new Set([...lines, f.line].filter(Boolean))].map((l) => <option key={l} value={l}>Assy line {l}</option>)}</select>
        <select className="h-8 rounded-md border border-slate-300 px-2 text-fs-13" value={f.customer} onChange={(e) => set('customer', e.target.value)} aria-label="Customer code"><option value="">All customer codes</option>{[...new Set([...customers, f.customer].filter(Boolean))].map((c) => <option key={c} value={c}>Customer {c}</option>)}</select>
        <select className="h-8 rounded-md border border-slate-300 px-2 text-fs-13" value={f.fail} onChange={(e) => set('fail', e.target.value)} aria-label="Failed test"><option value="">Any test</option>{TESTS.map(([k, n]) => <option key={k} value={k}>Failed: {n}</option>)}</select>
        <span className="relative"><Search size={13} className="absolute left-2 top-2.5 text-slate-400" aria-hidden /><input className="h-8 w-56 rounded-md border border-slate-300 pl-7 pr-2 text-fs-13" placeholder="Panel code" value={qIn} onChange={(e) => setQIn(e.target.value)} aria-label="Panel code" /></span>
        {(f.result || f.line || f.customer || f.fail || f.q) && <button type="button" className="text-fs-12 font-bold text-blue-700 hover:underline" onClick={() => { setQIn(''); setF((o) => ({ ...o, result: '', line: '', customer: '', fail: '', q: '' })); }}>Clear filters</button>}
      </div>

      {err && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900" role="alert">
          {err}
          {d?.setup && <div className="mt-1 text-fs-12">On the server PC: copy <code>backend\config\hvir.sample.php</code> to <code>backend\config\hvir.php</code> and fill a SQL login that may only READ DB_SafetyAnalyzer. The file stays on the server (never in git).</div>}
        </div>
      )}

      {S && (
        <>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
            {[['Tests', nf(S.total), `${nf(S.panels)} panels`, 'text-[#1F3864]'], ['Pass', nf(S.pass), pc(S.pass, S.total), 'text-emerald-700'], ['Fail', nf(S.fail), pc(S.fail, S.total), 'text-red-700'],
              ['Retests', nf(Math.max(0, S.total - S.panels)), 'tests of a panel tested before', 'text-amber-700'], ['First-pass %', pc(S.pass, S.total), 'pass ÷ tests', 'text-[#1F3864]']].map(([l, v, sub, c]) => (
              <div key={l} className={`${card} p-3`}><div className="text-fs-11 font-bold uppercase tracking-wide text-slate-500">{l}</div><div className={`font-mono text-fs-24 font-extrabold ${c}`}>{v}</div><div className="text-fs-12 text-slate-500">{sub}</div></div>
            ))}
          </div>
          <div className="grid gap-2 xl:grid-cols-3">
            <div className={`${card} p-3`}>
              <b className="text-fs-13 text-[#1F3864]">Fails by test</b>
              <div className="mt-2 flex flex-col gap-1.5">
                {TESTS.map(([k, n]) => { const v = S.byTest[k] || 0, m = Math.max(1, ...Object.values(S.byTest)); return (
                  <button key={k} type="button" className={`flex items-center gap-2 rounded px-1 text-left text-fs-12 hover:bg-slate-50 ${f.fail === k ? 'ring-2 ring-[#1F3864]/30' : ''}`} onClick={() => set('fail', f.fail === k ? '' : k)} title="Show only these fails">
                    <span className="w-32 shrink-0 font-semibold text-slate-700">{n}</span>
                    <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-red-500" style={{ width: `${(v / m) * 100}%` }} /></span>
                    <span className="w-10 text-right font-mono font-bold text-red-700">{nf(v)}</span>
                  </button>); })}
              </div>
            </div>
            <div className={`${card} p-3`}>
              <b className="text-fs-13 text-[#1F3864]">By assy line</b>
              <table className="mt-2 w-full text-fs-12"><thead><tr className="text-left text-slate-500"><th>Line</th><th className="text-right">Tests</th><th className="text-right">Fail</th><th className="text-right">Pass %</th></tr></thead>
                <tbody>{S.byLine.map((x) => (
                  <tr key={x.k} className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${f.line === String(x.k) ? 'bg-sky-50' : ''}`} onClick={() => set('line', f.line === String(x.k) ? '' : String(x.k))}>
                    <td className="py-0.5 font-bold">{x.k ?? '—'}</td><td className="text-right font-mono">{nf(x.n)}</td><td className="text-right font-mono text-red-700">{nf(x.fail)}</td><td className="text-right font-mono">{pc(Number(x.n) - Number(x.fail), Number(x.n))}</td>
                  </tr>))}</tbody></table>
            </div>
            <div className={`${card} p-3`}>
              <b className="text-fs-13 text-[#1F3864]">{days.length > 1 ? 'By day' : 'By hour'}</b>
              <div className="mt-2 flex h-28 items-end gap-1" aria-label={days.length > 1 ? 'Tests by day' : 'Tests by hour'}>
                {(days.length > 1 ? days : S.byHour || []).map((x) => { const n = Number(x.n) || 0, fl = Number(x.fail) || 0, mx = days.length > 1 ? Math.max(1, ...days.map((y) => Number(y.n) || 0)) : maxH; return (
                  <div key={x.k} className="flex flex-1 flex-col items-center" title={`${x.k}: ${n} tests, ${fl} fail`}>
                    <div className="flex w-full flex-col justify-end" style={{ height: 90 }}>
                      <div className="w-full rounded-t-sm bg-red-500" style={{ height: `${(fl / mx) * 90}px` }} />
                      <div className="w-full bg-emerald-500" style={{ height: `${((n - fl) / mx) * 90}px` }} />
                    </div>
                    <span className="mt-0.5 text-[10px] text-slate-500">{days.length > 1 ? String(x.k).slice(8, 10) : String(x.k).padStart(2, '0')}</span>
                  </div>); })}
              </div>
              <div className="mt-1 flex gap-3 text-fs-11 text-slate-500"><span><span className="mr-1 inline-block h-2 w-2 bg-emerald-500" />Pass</span><span><span className="mr-1 inline-block h-2 w-2 bg-red-500" />Fail</span></div>
            </div>
          </div>
        </>
      )}

      {d?.rows && (
        <div className={`${card} flex flex-col gap-2 p-3`}>
          <div className="flex items-center gap-3 text-fs-13">
            <b className="text-[#1F3864]">Tests</b>
            <span className="text-slate-500">{nf(rows.length)} shown{S && S.total > rows.length ? ` of ${nf(S.total)} (newest first — narrow the dates for all)` : ''}</span>
            <label className="ml-auto inline-flex items-center gap-1"><input type="checkbox" checked={allCols} onChange={(e) => setAllCols(e.target.checked)} /> All columns</label>
          </div>
          <div className="overflow-auto rounded-lg border border-slate-200" style={{ maxHeight: 600 }}>
            <table className="w-full border-collapse text-fs-13" aria-label="HVIR tests">
              <thead><tr>{shownCols.map((c) => <th key={c} className="whitespace-nowrap border-b border-slate-300 bg-[#EEF2F8] px-2 py-1.5 text-left text-fs-12 font-extrabold text-[#1F3864]" style={{ position: 'sticky', top: 0 }}>{c}</th>)}</tr></thead>
              <tbody>
                {rows.slice(0, 2000).map((r, i) => (
                  <tr key={i} className={`border-b border-slate-100 ${isFail(r[ci.FinalResult]) ? 'bg-red-50/60' : i % 2 ? 'bg-slate-50/60' : ''}`}>
                    {shownCols.map((c) => { const v = r[ci[c]]; return (
                      <td key={c} className={`whitespace-nowrap px-2 py-1 ${/Result$/.test(c) ? (isFail(v) ? 'font-extrabold text-red-700' : isPass(v) ? 'font-bold text-emerald-700' : '') : c === 'PanelCode' ? 'font-mono text-fs-12 font-semibold' : ''}`}>{fmt(v)}</td>); })}
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={shownCols.length || 1} className="px-3 py-3 text-slate-500">{busy ? 'Reading the HVIR database…' : 'No test in these filters.'}</td></tr>}
              </tbody>
            </table>
          </div>
          {rows.length > 2000 && <p className="text-fs-12 text-slate-500">First 2,000 rows on screen — the Excel has all {nf(rows.length)}.</p>}
        </div>
      )}
    </div>
  );
}
