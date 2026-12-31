import { ddt } from '../utils/fmt';
import DateField from '../components/DateField';
import { hvirFetch } from '../utils/hvirAll';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Zap, RefreshCw, Download, Search, Settings } from 'lucide-react';
import { api, shiftDate } from '../api';
import { serverToday } from '../utils/serverTime';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { HVIR_FMTS, hvirCodeOf, hvirSerialOf, parseHvirCode } from '../utils/hvirCode';
import { HvirTimingTab, HvirFailTab, HvirLiveScreen } from '../components/HvirTabs';
import useKpiSetup from '../hooks/useKpiSetup';
import { kpiSetupOf } from '../utils/kpiCatalog';

/**
 * HVIR tests (10-12-2026, plant: "ek alag tab banao HVIR ke naam se, unse link mat karna, admin pe dikhao, sab filter
 * laga ke achhe se"). The electrical safety tester's own database (DB_SafetyAnalyzer.dbo.tbl_TestResult on
 * 192.168.2.97): Ground, IR, HV, Run and Leakage test of every panel — read only (api/hvir.php), kept apart from the line
 * databases (no link to the lines, models or OLE).
 */
// 14-12-2026 (plant: "HVIR ka target bhi daldo"): the limits set on the tester (Jabbals automatic testing area screen, 14-12-2026)
const LIMITS = { GT: '≤ 120 mΩ', IR: '≥ 10 MΩ at 500 V DC', HV: '≤ 3.5 mA at 1250 V', RT: '0 – 3 A run current', LC: '≤ 3.5 mA' };
const TESTS = [['GT', 'Ground test', 'GroundTest', 'GTResult'], ['IR', 'Insulation (IR)', 'IR', 'IRResult'], ['HV', 'High voltage (HV)', 'HVLeakageCurrent', 'HVResult'], ['RT', 'Run test', 'RunTestWattage', 'RTResult'], ['LC', 'Leakage current', 'LeakageCurrent', 'LCResult']];
const nf = (v) => (v == null ? '—' : Number(v).toLocaleString('en-IN'));
const pc = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '—');
const card = 'rounded-xl border border-slate-200 bg-white shadow-sm';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-fs-13 font-bold disabled:opacity-50';
const fmt = (v) => (v == null ? '' : typeof v === 'object' && v.date ? String(v.date).slice(0, 19) : String(v).replace(/\.0+$/, '').replace(/(\d{2}:\d{2}:\d{2})\.\d+$/, '$1'));
const isFail = (v) => String(v ?? '').trim().toLowerCase() === 'fail';
const isPass = (v) => String(v ?? '').trim().toLowerCase() === 'pass';
// 11-12-2026 (plant: "kl ka data nhi aa rha"): local date — toISOString() is UTC, so in India (UTC+5:30) local midnight
// was the day before: Yesterday asked for 09-12 instead of 10-12, Last 7 days began a day early
const addDays = (d, n) => shiftDate(d, n);

export default function HvirPage() {
  const today = serverToday();
  const [f, setF] = useState({ from: today, to: today, all: '', result: '', line: '', customer: '', model: '', fail: '', q: '' });
  // 10-12-2026: how the tester writes PanelCode (admin switch, kept on the server): model only (as before) / Model-Line-Date-Serial
  const [fmtSet, setFmtSet] = useState(null);
  const [fmtBusy, setFmtBusy] = useState(false);
  const [fmtOpen, setFmtOpen] = useState(false);
  const [qIn, setQIn] = useState('');
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [view, setView] = useState('tests');
  // 25-12-2026 (plant: "isme unique data kyu nhi aa rha"): the tester keeps one row a panel and writes every retest over it; our
  // copy keeps each test, so a panel tested 6 times is 6 rows. Unique = the last test of each panel (line + code), with how many tests
  const [uniq, setUniq] = useState(() => { try { return localStorage.getItem('hvirUniq') !== '0'; } catch { return true; } });
  const pickUniq = (v) => { setUniq(v); try { localStorage.setItem('hvirUniq', v ? '1' : '0'); } catch { /* private */ } };   // tests = one column per test (value + result) · raw = every DB column
  const [auto, setAuto] = useState(true);
  // 11-12-2026 (plant: "timing, fail analysis, live TV screen — tab bna dena"): the page's tabs
  const [tab, setTab] = useState('overview');
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }));
  // 14-12-2026: the first-pass target = KPI 21 HVIR / Safety Test target of KPI setup (99.5 % unless the admin changed it)
  const KS = useKpiSetup();
  const tgt = kpiSetupOf(KS.setup || {}, 'hvir').target;
  const tgtColor = (p) => (p == null || tgt == null ? '#1F3864' : p >= tgt ? '#047857' : p >= tgt - 0.5 ? '#B45309' : '#B91C1C');

  const load = useCallback(async () => {
    setBusy(true); setErr('');
    try {
      // 15-12-2026 (plant: "Line 1, Line 2 alag sahi, All lines pe dono line ka data nahi"): All lines = the lines added up
      const j = await hvirFetch(api, { ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '')), limit: 5000 });
      if (!j?.ok) { setErr(j?.error || 'No answer'); setD(j?.setup ? { setup: true } : null); } else setD(j);
    } catch (e) { setErr(String(e.message || e)); }
    setBusy(false);
  }, [f]);
  useEffect(() => { load(); }, [load]);
  // today on screen: fresh every 30 s (a test shows half a minute after the tester saves it)
  useEffect(() => {
    if (!auto || f.all || f.to !== today) return undefined;
    const t = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => clearInterval(t);
  }, [auto, f.all, f.to, today, load]);
  useEffect(() => { const t = setTimeout(() => set('q', qIn.trim()), 500); return () => clearTimeout(t); }, [qIn]);

  const codeFmt = fmtSet || (d?.codeFmt === 'serial' ? 'serial' : 'model');
  const serialOn = codeFmt === 'serial';
  const saveFmt = async (v) => {
    if (v === codeFmt) return;
    setFmtBusy(true);
    try { const j = await api.saveHvirFmt(v); if (j?.ok) setFmtSet(j.codeFmt); else setErr(j?.error || 'Not saved'); } catch (e) { setErr(`Setting not saved: ${e.message || e}`); }
    setFmtBusy(false);
  };
  const S = d?.summary;
  const rows = d?.rows || [];
  const cols = d?.cols || [];
  const shownCols = cols;
  const ci = useMemo(() => Object.fromEntries(cols.map((c, i) => [c, i])), [cols]);
  const U = useMemo(() => {
    const times = new Map(); const out = [];
    const key = (r) => `${String(r[ci.AssyLine] ?? '').trim()}|${String(r[ci.PanelCode] ?? '').trim()}`;
    for (const r of rows) { const k = key(r); const t = times.get(k); if (t) { t.n += 1; if (isFail(r[ci.FinalResult])) t.fail += 1; t.first = r[ci.TestDateTime]; continue; } times.set(k, { n: 1, fail: isFail(r[ci.FinalResult]) ? 1 : 0, first: r[ci.TestDateTime] }); out.push(r); }
    return { rows: out, times, key };
  }, [rows, ci]);
  const tRows = uniq ? U.rows : rows;
  const nRetest = rows.length - U.rows.length;
  // 11-12-2026: retests and panels need the tester's own serial; with the model-only code (auto serial) a retest cannot be told apart
  const realSerial = useMemo(() => ci.PanelCode != null && rows.some((r) => parseHvirCode(r[ci.PanelCode]).ok), [rows, ci]);
  const lines = useMemo(() => [...new Set([...(d?.lastByLine || []), ...(S?.byLine || [])].map((x) => String(x.k)).filter((x) => x && x !== 'null'))].sort(), [S, d]);
  const models = useMemo(() => (S?.byModel || []).map((x) => String(x.k)).filter((x) => x && x !== 'null'), [S]);
  const customers = useMemo(() => (S?.byCustomer || []).map((x) => String(x.k)).filter((x) => x && x !== 'null'), [S]);
  const maxH = Math.max(1, ...(S?.byHour || []).map((x) => Number(x.n) || 0));
  const days = S?.byDay || [];

  const exportXl = () => {
    if (!d?.rows) return;
    const sum = {
      name: 'Summary', cols: [26, 12, 12, 12, 10].map((width) => ({ width })),
      rows: [
        [{ v: ddt(`HVIR tests ${f.from}${f.to !== f.from ? ` to ${f.to}` : ''}`), s: 'textBold' }],
        ['', 'Tests', 'Pass', 'Fail', 'Pass %'].map((v) => ({ v, s: 'head' })),
        [{ v: 'All', s: 'textBold' }, { v: S.total, s: 'int' }, { v: S.pass, s: 'int' }, { v: S.fail, s: 'int' }, { v: pc(S.pass, S.total), s: 'text' }],
        ...S.byLine.map((x) => [{ v: `Line ${x.k}`, s: 'text' }, { v: Number(x.n), s: 'int' }, { v: Number(x.n) - Number(x.fail), s: 'int' }, { v: Number(x.fail), s: 'int' }, { v: pc(Number(x.n) - Number(x.fail), Number(x.n)), s: 'text' }]),
        [],
        ['Test', 'Fails'].map((v) => ({ v, s: 'head' })),
        ...TESTS.map(([k, name]) => [{ v: name, s: 'text' }, { v: S.byTest[k], s: 'int' }]),
      ],
    };
    const pi = ci.PanelCode;
    const extra = serialOn && pi != null ? ['Model', 'Line (code)', 'Date (code)', 'Serial'] : [];
    const extraOf = (r) => { if (!extra.length) return []; const p0 = hvirSerialOf(r[pi], r[ci.AssyLine], fmt(r[ci.TestDateTime]), r[ci.SerialNo] ?? r[ci.AutoSerialNo]); const p = r[ci.ModelName] ? { ...p0, model: r[ci.ModelName], full: r[ci.FullCode] || p0.full } : p0; return [p.model, p.line, p.date, p.auto ? `${p.serial} (auto)` : p.serial]; };
    const data = {
      name: 'HVIR tests', cols: [...cols.map((c) => ({ width: c === 'PanelCode' ? 32 : c === 'TestDateTime' ? 20 : 16 })), ...extra.map(() => ({ width: 18 }))],
      rows: [[...cols, ...extra].map((v) => ({ v, s: 'head' })), ...rows.map((r) => [...r.map((v) => fmt(v)), ...extraOf(r)].map((v) => ({ v, s: 'text' })))],
      freezeRow: 1, headerRow: 1,
    };
    downloadXlsx(buildXlsx([sum, data]), `HVIR tests ${f.from}${f.to !== f.from ? `_${f.to}` : ''}.xlsx`);
  };

  const chip = (on) => `h-8 rounded-md px-3 text-fs-13 font-bold ${on ? 'bg-[#1F3864] text-white' : 'border border-slate-300 bg-white text-slate-700'}`;
  const quick = [['Today', today, today], ['Yesterday', addDays(today, -1), addDays(today, -1)], ['Last 7 days', addDays(today, -6), today], ['This month', `${today.slice(0, 8)}01`, today]];
  const lastBy = d?.lastByLine || [];
  return (
    <div className="flex flex-col gap-3 p-3" data-testid="hvir">
      <div className={`${card} flex flex-wrap items-center gap-2 p-3`}>
        <Zap size={18} className="text-amber-600" aria-hidden /><b className="text-fs-17 text-[#1F3864]">HVIR tests</b>
        <span className="text-fs-12 text-slate-500">electrical safety tester · DB_SafetyAnalyzer (192.168.2.97) · read only · not linked to the lines</span>
        {/* 11-12-2026: where the tests come from — our copy of every test (the tester keeps only the last one of a code) */}
        {d?.source === 'capture' && <span className="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-fs-12 font-bold text-emerald-800" data-testid="hvir-src" title={`The tester writes each test over the last one of the same code; our system keeps a copy of every test (checked every 10 s)${d.capture?.task ? `\nCapture task: ${d.capture.task.ok ? 'ok' : 'ERROR ' + (d.capture.task.error || '')} · last look ${d.capture.task.at || '—'} on ${d.capture.task.host || '?'}${d.capture.task.by === 'page' ? ' (by this page — the task is not running)' : ''}` : ''}`}>Every test · our copy{d.capture?.last ? ` · last saved ${String(d.capture.last).slice(11, 16)}` : ''}</span>}
        {d?.source === 'tester' && <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-fs-12 font-bold text-amber-900" data-testid="hvir-src" title="Read straight from the tester: it keeps only the last test of each panel code">Tester only · last test of each code</span>}
        <span className="ml-auto flex gap-2">
          <button type="button" className={`${btn} border-slate-300 bg-white text-slate-700`} onClick={() => setFmtOpen((o) => !o)} aria-expanded={fmtOpen} data-testid="hvir-fmt-btn" title="How the tester writes the panel code"><Settings size={14} aria-hidden /> Panel code: {serialOn ? 'Serial' : 'Model only'}</button>
          <label className="inline-flex items-center gap-1 text-fs-12 text-slate-600" title="Today: read again every 30 s"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Live</label>
          <button type="button" className={`${btn} border-slate-300 bg-white text-slate-700`} onClick={load} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} aria-hidden /> Refresh</button>
          <button type="button" className={`${btn} border-[#1F3864] bg-[#1F3864] text-white`} onClick={exportXl} disabled={!rows.length} data-testid="hvir-export"><Download size={14} aria-hidden /> Excel</button>
        </span>
      </div>

      {fmtOpen && (
        <div className={`${card} flex flex-col gap-2 p-3 text-fs-13`} data-testid="hvir-fmt">
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-[#1F3864]">Panel code written by the tester</b>
            <span className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Panel code format">
              {HVIR_FMTS.map(([k, l]) => <button key={k} type="button" disabled={fmtBusy} aria-pressed={codeFmt === k} onClick={() => saveFmt(k)} className={`h-8 px-3 text-fs-13 font-bold ${codeFmt === k ? 'bg-[#1F3864] text-white' : 'bg-white text-slate-700'} ${k === 'serial' ? 'border-l border-slate-300' : ''}`}>{l}</button>)}
            </span>
            <span className="text-fs-12 text-slate-500">saved for every admin · switch back any time · the HVIR database is not changed</span>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <div className={`rounded-lg border p-2 ${!serialOn ? 'border-[#1F3864] bg-sky-50' : 'border-slate-200'}`}>
              <b>As before — model only</b>
              <div className="font-mono text-fs-12">MWMSA140GDXKG</div>
              <div className="text-fs-12 text-slate-600">Every panel of a model has the same code: tests are counted, but one panel can't be told from another (no retest count).</div>
            </div>
            <div className={`rounded-lg border p-2 ${serialOn ? 'border-[#1F3864] bg-sky-50' : 'border-slate-200'}`}>
              <b>Model-Line-Date-Serial</b>
              <div className="font-mono text-fs-12">{hvirCodeOf('MWMSA140GDXKG', '2', today, 1)}</div>
              <div className="text-fs-12 text-slate-600">Model · assy line · date DDMMYY · serial of that model on that line and day (4 digits, from 0001 every day; with the model-only code the page counts it itself, marked auto), joined by “-”. The page shows Model and Serial apart; a panel tested again counts as a retest. A code still without the serial is read as the model only.</div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1 border-b border-slate-200" role="tablist" aria-label="HVIR views">
        {[['overview', 'Overview'], ['timing', 'Timing'], ['fails', 'Fail analysis'], ['live', 'Live screen']].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={`hvir-tab-${k}`} onClick={() => setTab(k)}
            style={{ marginBottom: -1 }} className={`rounded-t-lg border px-4 py-2 text-fs-13 font-bold ${tab === k ? 'border-slate-200 border-b-white bg-white text-[#1F3864]' : 'border-transparent text-slate-500 hover:text-[#1F3864]'}`}>{l}</button>))}
      </div>

      {tab === 'live' ? <HvirLiveScreen /> : (<>
      <div className={`${card} flex flex-wrap items-center gap-2 p-3`} aria-label="Filters">
        {quick.map(([l, a, b]) => <button key={l} type="button" className={chip(!f.all && f.from === a && f.to === b)} onClick={() => setF((o) => ({ ...o, from: a, to: b, all: '' }))}>{l}</button>)}
        <button type="button" className={chip(!!f.all)} onClick={() => set('all', f.all ? '' : '1')} title="Every test, whatever its date (a tester PC with a wrong clock)" data-testid="hvir-all">All dates</button>
        <label className="ml-1 inline-flex items-center gap-1 text-fs-13">From <DateField className="h-8 rounded-md border border-slate-300 px-2" value={f.from} max={today} onChange={(e) => e.target.value && set('from', e.target.value)} /></label>
        <label className="inline-flex items-center gap-1 text-fs-13">To <DateField className="h-8 rounded-md border border-slate-300 px-2" value={f.to} max={today} onChange={(e) => e.target.value && set('to', e.target.value)} /></label>
        <select className="h-8 rounded-md border border-slate-300 px-2 text-fs-13" value={f.result} onChange={(e) => set('result', e.target.value)} aria-label="Final result"><option value="">Pass and Fail</option><option value="Pass">Pass only</option><option value="Fail">Fail only</option></select>
        <span className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Assy line">
          {['', ...lines].map((l) => <button key={l || 'all'} type="button" aria-pressed={f.line === l} onClick={() => set('line', l)} className={`h-8 px-3 text-fs-13 font-bold ${f.line === l ? 'bg-[#1F3864] text-white' : 'bg-white text-slate-700'} ${l ? 'border-l border-slate-300' : ''}`}>{l ? `Line ${l}` : 'All lines'}</button>)}
        </span>
        <select className="h-8 rounded-md border border-slate-300 px-2 text-fs-13" value={f.customer} onChange={(e) => set('customer', e.target.value)} aria-label="Customer code"><option value="">All customer codes</option>{[...new Set([...customers, f.customer].filter(Boolean))].map((c) => <option key={c} value={c}>Customer {c}</option>)}</select>
        <select className="h-8 rounded-md border border-slate-300 px-2 text-fs-13" style={{ maxWidth: 224 }} value={f.model} onChange={(e) => set('model', e.target.value)} aria-label="Model"><option value="">All models</option>{[...new Set([...models, f.model].filter(Boolean))].map((m) => <option key={m} value={m}>{m}</option>)}</select>
        <select className="h-8 rounded-md border border-slate-300 px-2 text-fs-13" value={f.fail} onChange={(e) => set('fail', e.target.value)} aria-label="Failed test"><option value="">Any test</option>{TESTS.map(([k, n]) => <option key={k} value={k}>Failed: {n}</option>)}</select>
        <span className="relative"><Search size={13} className="absolute left-2 top-2.5 text-slate-400" aria-hidden /><input className="h-8 w-56 rounded-md border border-slate-300 pl-7 pr-2 text-fs-13" placeholder="Panel code" value={qIn} onChange={(e) => setQIn(e.target.value)} aria-label="Panel code" /></span>
        {(f.result || f.line || f.customer || f.model || f.fail || f.q) && <button type="button" className="text-fs-12 font-bold text-blue-700 hover:underline" onClick={() => { setQIn(''); setF((o) => ({ ...o, result: '', line: '', customer: '', model: '', fail: '', q: '' })); }}>Clear filters</button>}
      </div>

      {err && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900" role="alert">
          {err}
          {d?.setup && <div className="mt-1 text-fs-12">On the server PC: copy <code>backend\config\hvir.sample.php</code> to <code>backend\config\hvir.php</code> and fill a SQL login that may only READ DB_SafetyAnalyzer. The file stays on the server (never in git).</div>}
        </div>
      )}

      {lastBy.length > 0 && (
        <div className={`${card} flex flex-wrap items-center gap-2 p-3 text-fs-12`} data-testid="hvir-last">
          <b className="text-fs-13 text-[#1F3864]">Last test of each assy line</b>
          {lastBy.map((x) => { const day = String(x.last || '').slice(0, 10), old = day && day < addDays(today, -1); return (
            <span key={x.k} className={`rounded-md border px-2 py-1 ${old ? 'border-amber-400 bg-amber-50 text-amber-900' : 'border-slate-200 bg-slate-50 text-slate-700'}`} title={`${nf(x.n)} tests in all · first ${ddt(x.first)}`}>
              <b>Line {x.k ?? '—'}</b> · {x.last || '—'}{old ? ' · no test today' : ''}</span>); })}
          {lastBy.some((x) => String(x.last || '').slice(0, 4) !== today.slice(0, 4)) && <span className="text-amber-800">A line whose last test is in another year: its tester PC clock may be wrong — press <b>All dates</b> to see its tests.</span>}
        </div>
      )}

      {tab === 'timing' && d?.rows && <HvirTimingTab rows={rows} ci={ci} total={S?.total || rows.length} />}
      {tab === 'fails' && d?.rows && <HvirFailTab rows={rows} ci={ci} total={S?.total || rows.length} />}

      {tab === 'overview' && S && (
        <>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
            {[['Tests', nf(S.total), serialOn && realSerial ? `${nf(S.panels)} panels` : `${nf((S.byModel || []).length)} models`, 'text-[#1F3864]'], ['Pass', nf(S.pass), pc(S.pass, S.total), 'text-emerald-700'], ['Fail', nf(S.fail), pc(S.fail, S.total), 'text-red-700'],
              serialOn && realSerial ? ['Retests', nf(Math.max(0, S.total - S.panels)), 'tests of a panel tested before', 'text-amber-700'] : ['Retests', '—', serialOn ? 'the tester writes the model only (serial auto)' : 'needs a serial in the panel code', 'text-slate-400'], ['First-pass %', pc(S.pass, S.total), tgt != null ? `target ${tgt}% · pass ÷ tests` : 'pass ÷ tests', '', 'fp']].map(([l, v, sub, c, id]) => {
              const fp = S.total ? (S.pass / S.total) * 100 : null;
              return (
              <div key={l} className={`${card} p-3`} style={id === 'fp' && fp != null && tgt != null ? { borderTop: `4px solid ${tgtColor(fp)}` } : undefined} data-testid={id === 'fp' ? 'hvir-fp' : undefined}>
                <div className="text-fs-11 font-bold uppercase tracking-wide text-slate-500">{l}</div>
                <div className={`font-mono text-fs-24 font-extrabold ${c}`} style={id === 'fp' ? { color: tgtColor(fp) } : undefined}>{v}</div>
                <div className="text-fs-12 text-slate-500">{sub}</div>
                {id === 'fp' && fp != null && tgt != null && <div className="mt-1 text-fs-12 font-bold" style={{ color: tgtColor(fp) }}>{fp >= tgt ? 'On target' : `${(tgt - fp).toFixed(2)} points below target`}</div>}
              </div>); })}
          </div>
          <div className="grid gap-2 xl:grid-cols-3">
            <div className={`${card} p-3`}>
              <b className="text-fs-13 text-[#1F3864]">Fails by test <span className="text-fs-11 font-normal text-slate-500">· limits as set on the tester</span></b>
              <div className="mt-2 flex flex-col gap-1.5">
                {TESTS.map(([k, n]) => { const v = S.byTest[k] || 0, m = Math.max(1, ...Object.values(S.byTest)); return (
                  <button key={k} type="button" className={`flex items-center gap-2 rounded px-1 text-left text-fs-12 hover:bg-slate-50 ${f.fail === k ? 'ring-2 ring-[#1F3864]/30' : ''}`} onClick={() => set('fail', f.fail === k ? '' : k)} title="Show only these fails">
                    <span className="w-40 shrink-0 font-semibold text-slate-700">{n}<span className="block text-[10px] font-normal text-slate-500">limit {LIMITS[k]}</span></span>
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
                    <td className="py-0.5 font-bold">{x.k ?? '—'}</td><td className="text-right font-mono">{nf(x.n)}</td><td className="text-right font-mono text-red-700">{nf(x.fail)}</td><td className="text-right font-mono font-bold" style={{ color: tgtColor(Number(x.n) ? ((Number(x.n) - Number(x.fail)) / Number(x.n)) * 100 : null) }}>{pc(Number(x.n) - Number(x.fail), Number(x.n))}</td>
                  </tr>))}</tbody></table>
              {tgt != null && <div className="mt-1 text-[11px] text-slate-500">Pass % against the target {tgt}% (KPI setup → HVIR / Safety Test)</div>}
              {(S.byModel || []).length > 0 && (<>
                <b className="mt-3 block text-fs-13 text-[#1F3864]">By model</b>
                <div className="mt-1 overflow-auto" style={{ maxHeight: 160 }}>
                  <table className="w-full text-fs-12" aria-label="Tests by model"><thead><tr className="text-left text-slate-500"><th>Model</th><th className="text-right">Tests</th><th className="text-right">Fail</th><th className="text-right">Pass %</th></tr></thead>
                    <tbody>{[...S.byModel].sort((a, b) => Number(b.n) - Number(a.n)).map((x) => (
                      <tr key={x.k} className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${f.model === String(x.k) ? 'bg-sky-50' : ''}`} onClick={() => set('model', f.model === String(x.k) ? '' : String(x.k))}>
                        <td className="py-0.5 font-semibold">{x.k ?? '—'}</td><td className="text-right font-mono">{nf(x.n)}</td><td className="text-right font-mono text-red-700">{nf(x.fail)}</td><td className="text-right font-mono">{pc(Number(x.n) - Number(x.fail), Number(x.n))}</td>
                      </tr>))}</tbody></table>
                </div>
              </>)}
            </div>
            <div className={`${card} p-3`}>
              <b className="text-fs-13 text-[#1F3864]">{days.length > 1 ? 'By day' : 'By hour'}</b>
              {/* 12-12-2026 (phones): the bars keep a readable width and the box scrolls sideways; all dates: the newest 60 days */}
              {days.length > 60 && <span className="ml-2 text-fs-11 text-slate-500">newest 60 of {days.length} days</span>}
              <div className="mt-2 overflow-x-auto pb-1" ref={(el) => { if (el) el.scrollLeft = el.scrollWidth; }}><div className="flex h-28 items-end gap-1" style={{ minWidth: (days.length > 1 ? Math.min(60, days.length) : (S.byHour || []).length) * 26 }} aria-label={days.length > 1 ? 'Tests by day' : 'Tests by hour'}>
                {(days.length > 1 ? days.slice(-60) : S.byHour || []).map((x) => { const n = Number(x.n) || 0, fl = Number(x.fail) || 0, mx = days.length > 1 ? Math.max(1, ...days.map((y) => Number(y.n) || 0)) : maxH; return (
                  <div key={x.k} className="flex flex-1 flex-col items-center" style={{ maxWidth: 56 }} title={`${x.k}: ${n} tests, ${fl} fail`}>
                    <div className="flex w-full flex-col justify-end" style={{ height: 90 }}>
                      <div className="w-full rounded-t-sm bg-red-500" style={{ height: `${(fl / mx) * 90}px` }} />
                      <div className="w-full bg-emerald-500" style={{ height: `${((n - fl) / mx) * 90}px` }} />
                    </div>
                    <span className="mt-0.5 text-[10px] text-slate-500">{days.length > 1 ? String(x.k).slice(8, 10) : `${String(x.k).padStart(2, '0')}h`}</span>
                    <span className="text-[10px] font-bold text-slate-700">{n}{fl ? <span className="text-red-600">/{fl}</span> : null}</span>
                  </div>); })}
              </div></div>
              <div className="mt-1 flex gap-3 text-fs-11 text-slate-500"><span><span className="mr-1 inline-block h-2 w-2 bg-emerald-500" />Pass</span><span><span className="mr-1 inline-block h-2 w-2 bg-red-500" />Fail</span></div>
            </div>
          </div>
        </>
      )}

      {tab === 'overview' && d?.rows && (
        <div className={`${card} flex flex-col gap-2 p-3`}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-fs-13">
            <b className="whitespace-nowrap text-[#1F3864]">Tests{f.all ? ' · all dates' : ''}</b>
            <span className="text-slate-500">{uniq ? <>{nf(U.rows.length)} unique panels · {nf(rows.length)} tests{nRetest > 0 ? ` (${nf(nRetest)} retests)` : ''}</> : `${nf(rows.length)} tests`} shown{S && S.total > rows.length ? ` of ${nf(S.total)} (newest first — narrow the dates for all)` : ''}</span>
            <span className="inline-flex shrink-0 overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Rows">
              {[[true, 'Unique panels'], [false, 'Every test']].map(([k, l]) => <button key={l} type="button" aria-pressed={uniq === k} onClick={() => pickUniq(k)} data-testid={`hvir-uniq-${k ? 'on' : 'off'}`} className={`h-7 whitespace-nowrap px-2.5 text-fs-12 font-bold ${uniq === k ? 'bg-[#1F3864] text-white' : 'bg-white text-slate-700'}`}>{l}</button>)}
            </span>
            <span className="ml-auto inline-flex shrink-0 overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Table view">
              {[['tests', 'By test'], ['raw', 'All DB columns']].map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={`h-7 whitespace-nowrap px-2.5 text-fs-12 font-bold ${view === k ? 'bg-slate-700 text-white' : 'bg-white text-slate-700'}`}>{l}</button>)}
            </span>
          </div>
          {view === 'tests' ? <TestTable rows={tRows} ci={ci} busy={busy} serialOn={serialOn} U={uniq ? U : null} /> : (
          <div className="overflow-auto rounded-lg border border-slate-200" style={{ maxHeight: 600 }}>
            <table className="w-full border-collapse text-fs-13" aria-label="HVIR tests">
              <thead><tr>{shownCols.map((c) => <th key={c} className="whitespace-nowrap border-b border-slate-300 bg-[#EEF2F8] px-2 py-1.5 text-left text-fs-12 font-extrabold text-[#1F3864]" style={{ position: 'sticky', top: 0 }}>{c}</th>)}</tr></thead>
              <tbody>
                {tRows.slice(0, 2000).map((r, i) => (
                  <tr key={i} className={`border-b border-slate-100 ${isFail(r[ci.FinalResult]) ? 'bg-red-50/60' : i % 2 ? 'bg-slate-50/60' : ''}`}>
                    {shownCols.map((c) => { const v = r[ci[c]]; return (
                      <td key={c} className={`whitespace-nowrap px-2 py-1 ${/Result$/.test(c) ? (isFail(v) ? 'font-extrabold text-red-700' : isPass(v) ? 'font-bold text-emerald-700' : '') : c === 'PanelCode' ? 'font-mono text-fs-12 font-semibold' : ''}`}>{fmt(v)}{c === 'PanelCode' && uniq && <TimesBadge t={U.times.get(U.key(r))} />}</td>); })}
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={shownCols.length || 1} className="px-3 py-3 text-slate-500">{busy ? 'Reading the HVIR database…' : 'No test in these filters.'}</td></tr>}
              </tbody>
            </table>
          </div>
          )}
          {rows.length > 2000 && <p className="text-fs-12 text-slate-500">First 2,000 rows on screen — the Excel has all {nf(rows.length)}.</p>}
        </div>
      )}
      </>)}
    </div>
  );
}

/** one column per test: its reading and its Pass / Fail, the panel's final result first */
/** how many times a panel was tested (unique view) */
function TimesBadge({ t }) {
  if (!t || t.n < 2) return null;
  return <span className="ml-1.5 px-1 text-[11px] font-extrabold" style={{ background: t.fail ? '#FEE2E2' : '#FEF3C7', color: t.fail ? '#991B1B' : '#92400E' }} title={`Tested ${t.n} times${t.fail ? ` (${t.fail} failed)` : ''} — first ${ddt(fmt(t.first))}`} data-testid="hvir-times">×{t.n}</span>;
}

function TestTable({ rows, ci, busy, serialOn, U }) {
  const get = (r, c) => (ci[c] == null ? null : r[ci[c]]);
  const chipOf = (v) => (isFail(v) ? <span className="rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-extrabold text-white">FAIL</span> : isPass(v) ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800">Pass</span> : <span className="text-slate-400">—</span>);
  const cell = (r, vals, res) => (
    <td className={`whitespace-nowrap px-2 py-1 align-top ${isFail(get(r, res)) ? 'bg-red-50' : ''}`}>
      <div className="flex items-center gap-1.5">{chipOf(get(r, res))}<span className="font-mono text-fs-12 text-slate-700">{vals.map((c) => fmt(get(r, c))).filter(Boolean).join(' · ')}</span></div>
    </td>
  );
  const th = 'whitespace-nowrap border-b border-slate-300 bg-[#EEF2F8] px-2 py-1.5 text-left text-fs-12 font-extrabold text-[#1F3864]';
  return (
    <div className="overflow-auto rounded-lg border border-slate-200" style={{ maxHeight: 600 }}>
      <table className="w-full border-collapse text-fs-13" aria-label="HVIR tests">
        <thead><tr>{['Time', 'Panel code', ...(serialOn ? ['Model', 'Serial'] : []), 'Line', 'Customer', 'Result', 'Ground', 'Insulation (IR)', 'High voltage (HV)', 'Run test', 'Leakage'].map((h) => <th key={h} className={th} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.slice(0, 2000).map((r, i) => (
            <tr key={i} className={`border-b border-slate-100 ${i % 2 ? 'bg-slate-50/60' : ''}`}>
              <td className="whitespace-nowrap px-2 py-1 font-mono text-fs-12">{fmt(get(r, 'TestDateTime')).replace(/^(\d{4})-(\d{2})-(\d{2}) /, '$3-$2-$1 ')}</td>
              <td className="whitespace-nowrap px-2 py-1 font-mono text-fs-12 font-semibold">{fmt(get(r, 'PanelCode'))}{U && <TimesBadge t={U.times.get(U.key(r))} />}</td>
              {serialOn && (() => { const p0 = hvirSerialOf(get(r, 'PanelCode'), get(r, 'AssyLine'), fmt(get(r, 'TestDateTime')), get(r, 'SerialNo') ?? get(r, 'AutoSerialNo'))   /* 12-12-2026: the serial stored in our copy first */; const p = get(r, 'ModelName') ? { ...p0, model: get(r, 'ModelName'), full: get(r, 'FullCode') || p0.full } : p0   /* 12-12-2026: the model of a barcode (our copy) */; return (<>
                <td className="whitespace-nowrap px-2 py-1 font-semibold">{p.model}</td>
                <td className="whitespace-nowrap px-2 py-1 font-mono text-fs-12">{p.ok ? <span title={`line ${p.line} · ${ddt(p.date)}`}>{p.serial} <span className="text-slate-500">· {ddt(p.date)}</span></span>
                  : p.auto ? <span data-testid="hvir-auto-serial" title={`Numbered by this page (test ${Number(p.serial)} of this model on line ${p.line} on ${ddt(p.date)}): ${p.full}. The tester wrote the model only; a panel tested again gets the next number.`}>{p.serial} <span className="text-slate-500">· {ddt(p.date)}</span> <span className="rounded bg-slate-100 px-1 text-[10px] font-bold text-slate-500">auto</span></span>
                  : <span className="text-slate-400">—</span>}</td>
              </>); })()}
              <td className="px-2 py-1 font-bold">{fmt(get(r, 'AssyLine'))}</td>
              <td className="px-2 py-1">{fmt(get(r, 'CustomerCode'))}</td>
              <td className="px-2 py-1">{isFail(get(r, 'FinalResult')) ? <span className="rounded bg-red-600 px-2 py-0.5 text-fs-12 font-extrabold text-white">FAIL</span> : isPass(get(r, 'FinalResult')) ? <span className="rounded bg-emerald-600 px-2 py-0.5 text-fs-12 font-extrabold text-white">PASS</span> : fmt(get(r, 'FinalResult'))}</td>
              {cell(r, ['GroundTest'], 'GTResult')}
              {cell(r, ['IR'], 'IRResult')}
              {cell(r, ['HVLeakageCurrent', 'HVTestVoltage'], 'HVResult')}
              {cell(r, ['RunTestVoltage', 'RunTestCurrent', 'RunTestWattage'], 'RTResult')}
              {cell(r, ['LeakageCurrent'], 'LCResult')}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={serialOn ? 12 : 10} className="px-3 py-3 text-slate-500">{busy ? 'Reading the HVIR database…' : 'No test in these filters.'}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
