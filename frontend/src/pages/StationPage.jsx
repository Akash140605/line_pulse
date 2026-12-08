import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, ScanLine, Printer, BellRing, CheckCircle2, XCircle, RotateCcw, Settings2, Wifi, WifiOff, Database, Barcode } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../components/AuthGate';
import TouchChoice from '../components/TouchChoice';
import { printLabels, beep, scanPrompt, codesNeeded, MES_LABEL, TEST_LABEL, PART_LABEL, codeWord } from '../utils/traceUi';

/**
 * Station scan (08-12-2026) — the page that runs on the PC of an MES station (touch monitor + USB scanner, the scanner
 * types the code and Enter). The station is chosen once on that PC (kept in this browser). What the page asks for follows
 * the station's MES step of Traceability setup: generate a QR, scan a part, marry two QRs, test OK / NG, rework, labels,
 * packing. Every answer is shown big — green OK, red refused with the reason (and the buzzer) — and written by the server.
 */
const KEY = 'ems.station';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch { return {}; } };
const keep = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } };
const big = 'inline-flex items-center justify-center gap-2 rounded-xl px-5 font-extrabold text-white disabled:opacity-40';
const VALUES = { HVIR1: ['HV kV', 'IR MΩ', 'Leakage mA'], HVIR2: ['HV kV', 'IR MΩ', 'Leakage mA'], FT: [], LQC: [] };
const hm = (t) => String(t || '').slice(11, 19);
// 08-12-2026 (touch monitor): defects offered as tiles — the ones written at this station before come first
const COMMON_DEFECTS = { HVIR1: ['HV fail', 'IR fail', 'Leakage current high', 'Earthing loose', 'Wire pinched'], HVIR2: ['HV fail', 'IR fail', 'Leakage current high', 'Earthing loose', 'Wire pinched'],
  LQC: ['Water leakage', 'Hose loose', 'Seal damaged', 'Drain leakage'], FT: ['Spin not working', 'Wash not working', 'Noise', 'Display not working', 'Drain not working', 'Buzzer not working'],
  QC: ['Part missing', 'Wrong part', 'Wiring loose', 'Scratch / dent', 'Screw missing'], CONT: ['Continuity fail', 'Wiring loose', 'Connector loose', 'Wrong wiring'] };
const DEFAULT_DEFECTS = ['Part missing', 'Wrong part', 'Wiring loose', 'Scratch / dent', 'Noise', 'Leakage'];

/**
 * 08-12-2026: `fixed` = { line, code, operator } — the Supervisor desk drives the page: the station is chosen there (not kept
 * in this browser), no "choose the station" screen and no Station button
 */
export default function StationPage({ fixed = null }) {
  const me = useAuth();
  const [pick0, setPick] = useState(load);            // { line, code, operator, autoPrint }
  const pick = fixed ? { ...pick0, line: fixed.line, code: fixed.code, operator: fixed.operator ?? pick0.operator } : pick0;
  const [setup, setSetup] = useState(null);
  const [info, setInfo] = useState(null);             // GET ?station
  const [err, setErr] = useState('');
  const [codes, setCodes] = useState([]);
  const [firstAt, setFirstAt] = useState(0);
  const [res, setRes] = useState(null);               // last answer { ok, msg, … }
  const [busy, setBusy] = useState(false);
  const [model, setModel] = useState('');
  const [ng, setNg] = useState(null);                 // NG form { dept, type, name, remark }
  const [vals, setVals] = useState({});
  const [rw, setRw] = useState(null);                 // rework: open list + form
  const [carton, setCarton] = useState('');
  const [typing, setTyping] = useState(false);       // 08-12-2026 (touch monitor): no on-screen keyboard on the scan box unless asked
  const [choose0, setChoose] = useState(!load().code);
  const choose = fixed ? false : choose0;
  const inp = useRef(null);
  // 08-12-2026 (plant): status of the station — network, MES database, scanner
  const [lastOk, setLastOk] = useState(0);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const [scanAt, setScanAt] = useState(0);        // last code that came at scanner speed
  const [focused, setFocused] = useState(true);
  const [tick, setTick] = useState(0);
  const keys = useRef([]);
  const line = Number(pick.line || 0);
  const st = info?.station;

  // the desk switched to another station: start clean
  useEffect(() => { if (fixed) { setInfo(null); setRes(null); setCodes([]); setFirstAt(0); setNg(null); setVals({}); setRw(null); setCarton(''); setModel(''); } }, [fixed?.line, fixed?.code]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api.traceSetup().then(setSetup).catch((x) => setErr(`Setup not read: ${x.message}`)); }, []);
  const refresh = useCallback(async () => {
    if (!pick.code || !line) return;
    try { setInfo(await api.traceStation(line, pick.code)); setErr(''); setLastOk(Date.now()); } catch (x) { setErr(x.message); }
  }, [pick.code, line]);
  useEffect(() => { refresh(); const t = setInterval(refresh, 15_000); return () => clearInterval(t); }, [refresh]);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    const t = setInterval(() => { setTick((x) => x + 1); api.serverTime().then(() => setLastOk(Date.now())).catch(() => {}); }, 5000);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(t); };
  }, []);
  const focus = () => { const a = document.activeElement; if (!a || a === document.body || a === inp.current || a.tagName === 'BUTTON') inp.current?.focus(); };
  useEffect(() => { const t = setInterval(focus, 800); return () => clearInterval(t); }, []);
  const reset = () => { setCodes([]); setFirstAt(0); setNg(null); setVals({}); setRw(null); setCarton(''); };

  const send = async (body, after) => {
    setBusy(true);
    try {
      const held = firstAt ? Math.round((Date.now() - firstAt) / 1000) : 0;
      const r = await api.traceDo({ line, station: st.code, operator: pick.operator || '', held, ...body });
      setRes(r); setLastOk(Date.now());
      const bad = !r.ok || r.result === 'NG' || r.route === 'REWORK';
      beep(bad ? 'bad' : 'ok');
      if (r.ok && r.print && pick.autoPrint !== false) printLabels(r.print);
      if (after) after(r);
      if (body.do !== 'andon' && !(r.ok && body.do === 'rework' && body.step !== 'close')) reset();
      refresh();
      return r;
    } catch (x) {
      setRes({ ok: false, msg: x.message }); beep('bad'); return null;
    } finally { setBusy(false); setTimeout(() => inp.current?.focus(), 50); }
  };

  const onScan = (raw) => {
    const c = String(raw || '').trim().toUpperCase();
    if (!c || !st || busy) return;
    if (st.mes === 'REWORK' && rw?.serial && rw.swapKind) { setRw({ ...rw, swapNew: c }); return; }
    if (st.mes === 'PACK' && codes.length === 2) { setCarton(c); return; }
    const next = [...codes, c];
    if (!codes.length) setFirstAt(Date.now());
    setRes(null);
    if (st.mes === 'QR_GEN') { setCodes([c]); return; }
    if (st.mes === 'TEST') { setCodes([c]); return; }
    if (st.mes === 'REWORK') { send({ do: 'rework', step: 'open', codes: [c] }, (r) => r.ok && setRw({ serial: r.serial, model: r.model, open: r.open, failed: r.failed, children: r.children, remark: '', result: 'OK', swapKind: '', swapNew: '' })); return; }
    const need = codesNeeded(st);
    if (next.length >= need && need > 0) {
      const act = { SCAN: 'scan', MARRY: 'marry', AUTO: 'route', LABEL: 'label', PACK: 'pack' }[st.mes];
      if (st.mes === 'PACK') { setCodes(next); return; }   // carton (optional) then Pack
      send({ do: act, codes: next });
    } else setCodes(next);
  };

  const stations = useMemo(() => (setup?.setup?.stations || []).filter((s) => s.on && s.mes !== 'NONE'), [setup]);
  const lines = useMemo(() => [...new Set(stations.map((s) => s.line))].sort((a, b) => a - b), [stations]);
  const planRows = info?.plan || [];
  const made = info?.made || {};
  const today = info?.today || {};
  const enums = info?.enums || {};
  const tone = !res ? 'border-slate-200 bg-white text-slate-700' : res.ok && res.result !== 'NG' && res.route !== 'REWORK' ? 'border-emerald-500 bg-emerald-50 text-emerald-900' : 'border-red-500 bg-red-50 text-red-900';

  if (choose || !pick.code) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-4" role="region" aria-label="Choose the station">
        <h1 className="text-fs-22 font-extrabold text-dixon-navy">Station scan · choose this PC's station</h1>
        {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-800">{err}</p>}
        {!setup ? <p className="text-slate-600">Reading the stations…</p> : (
          <>
            <label className="flex flex-col gap-1 text-fs-14 font-bold text-slate-700">Operator name (optional)
              <input className="h-12 rounded-lg border border-slate-300 px-3 text-fs-16" value={pick.operator || ''} onChange={(e) => setPick({ ...pick, operator: e.target.value.slice(0, 30) })} placeholder="e.g. Ravi" />
            </label>
            <label className="flex items-center gap-2 text-fs-14 font-semibold text-slate-700"><input type="checkbox" className="h-5 w-5" checked={pick.autoPrint !== false} onChange={(e) => setPick({ ...pick, autoPrint: e.target.checked })} /> Print labels at once (printer of this PC)</label>
            {lines.map((l) => (
              <section key={l} className="rounded-xl border border-slate-200 bg-white p-3">
                <h2 className="mb-2 text-fs-16 font-extrabold text-slate-800">Line {l}</h2>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {stations.filter((s) => s.line === l).map((s) => (
                    <button key={s.code} type="button" onClick={() => { const v = { ...pick, line: l, code: s.code }; setPick(v); keep(v); setChoose(false); setInfo(null); reset(); setRes(null); }}
                      className={`rounded-lg border px-3 py-2 text-left hover:bg-blue-50 ${pick.code === s.code && line === l ? 'border-blue-600 bg-blue-50' : 'border-slate-300'}`}>
                      <span className="block font-extrabold text-dixon-navy">{s.code}</span>
                      <span className="block text-fs-12 text-slate-600">{MES_LABEL[s.mes]}{s.test ? ` · ${TEST_LABEL[s.test] || s.test}` : ''}{s.part ? ` · ${PART_LABEL[s.part] || s.part}` : ''}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
            {!lines.length && <p className="text-slate-600">No MES station is set up for the lines of this login (Traceability setup).</p>}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3" role="region" aria-label="Station scan">
      <header className="flex flex-wrap items-center gap-3 rounded-xl bg-dixon-navy px-4 py-3 text-white">
        <ScanLine size={26} aria-hidden />
        <div className="min-w-0">
          <div className="text-fs-22 font-extrabold">Line {line} · {pick.code}</div>
          <div className="text-fs-13 text-white/80">{st ? `${st.stage} · ${st.task}` : 'Reading the station…'}</div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-fs-13">
          {st && <span className="rounded-full bg-white/15 px-3 py-1 font-bold">{MES_LABEL[st.mes]}{st.test ? ` · ${TEST_LABEL[st.test]}` : ''}</span>}
          <span className="rounded-full bg-emerald-500/30 px-3 py-1 font-bold">OK {(today.OK || 0) + (today.REWORK || 0)}</span>
          <span className="rounded-full bg-red-500/40 px-3 py-1 font-bold">NG {today.NG || 0}</span>
          <span className="rounded-full bg-amber-500/40 px-3 py-1 font-bold">Refused {today.REFUSED || 0}</span>
          {pick.operator && <span className="font-semibold">{pick.operator}</span>}
          {!fixed && <button type="button" onClick={() => setChoose(true)} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 font-bold hover:bg-white/25"><Settings2 size={15} aria-hidden /> Station</button>}
        </div>
      </header>
      {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-800">{err}</p>}
      <HealthBar tick={tick} online={online} lastOk={lastOk} db={info?.health?.db} scanAt={scanAt} focused={focused} onFocus={() => inp.current?.focus()} />

      {st && (
        <div className="grid gap-3 lg:grid-cols-3">
          <section className="flex min-w-0 flex-col gap-3 lg:col-span-2">
            <div className={`lp-tr-status rounded-2xl border-4 px-5 py-5 ${tone}`} role="status" aria-live="assertive">
              <div className="flex items-center gap-3">
                {res && (res.ok && res.result !== 'NG' && res.route !== 'REWORK' ? <CheckCircle2 size={44} aria-hidden /> : <XCircle size={44} aria-hidden />)}
                <div className="min-w-0">
                  <div className="text-fs-22 font-extrabold">{res ? (res.ok ? (res.route === 'REWORK' ? 'TO REWORK' : res.result === 'NG' ? 'NG' : 'OK') : 'REFUSED') : scanPrompt(st, codes)}</div>
                  {res && <div className="text-fs-16 font-semibold">{res.msg}</div>}
                  {res?.warn?.length > 0 && <div className="text-fs-14 font-semibold text-amber-800">Note: {res.warn.join(', ')}</div>}
                </div>
              </div>
            </div>
            {res?.path?.length > 0 && (
              <div className="flex flex-wrap items-center gap-1" aria-label="Route of the unit">
                <span className="mr-1 text-fs-12 font-bold text-slate-600">{res.serial}:</span>
                {res.path.map((x) => <span key={x.code} title={`${x.code} ${x.result || 'not yet'}`} className={`rounded px-1.5 py-0.5 text-fs-11 font-bold ${x.result === 'OK' ? 'bg-emerald-600 text-white' : x.result === 'NG' ? 'bg-red-600 text-white' : x.result ? 'bg-amber-400 text-slate-900' : 'bg-slate-200 text-slate-500'} ${x.code === st.code ? 'ring-2 ring-blue-600' : ''}`}>{x.mp}</span>)}
              </div>
            )}
            <label className="flex min-w-0 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2 text-fs-14 font-bold text-slate-700">{scanPrompt(st, codes)}
                <button type="button" aria-pressed={typing} onClick={() => { setTyping((v) => !v); setTimeout(() => inp.current?.focus(), 30); }} className={`ml-auto inline-flex h-10 items-center gap-1.5 rounded-lg border-2 px-3 text-fs-14 font-extrabold ${typing ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-slate-700'}`}><Keyboard size={17} aria-hidden /> {typing ? 'Keyboard on' : 'Type a code'}</button></span>
              <input ref={inp} autoFocus aria-label="Scan" inputMode={typing ? 'text' : 'none'} className="h-14 w-full min-w-0 rounded-xl border-2 border-blue-500 px-4 font-mono text-fs-20 font-bold uppercase" placeholder="scan here"
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const k = keys.current; const v = e.currentTarget.value;
                    // a scanner types a whole code in a few ms per character; a person is much slower
                    if (v.length >= 4 && k.length >= 4) { const gaps = k.slice(1).map((t, i) => t - k[i]); if (gaps.reduce((a, g) => a + g, 0) / gaps.length < 45) setScanAt(Date.now()); }
                    keys.current = [];
                    onScan(v); e.currentTarget.value = '';
                  } else if (e.key.length === 1) keys.current.push(performance.now());
                }} />
            </label>
            {codes.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {codes.map((c, i) => <span key={i} className="rounded-lg bg-slate-800 px-3 py-1.5 font-mono text-fs-15 font-bold text-white">{c}</span>)}
                <button type="button" onClick={() => { reset(); setRes(null); }} className="inline-flex h-12 items-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-4 text-fs-16 font-extrabold text-slate-700"><RotateCcw size={15} aria-hidden /> Clear</button>
              </div>
            )}

            {st.mes === 'QR_GEN' && (
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <h2 className="mb-2 text-fs-15 font-extrabold text-slate-800">{info?.planSrc === 'sub' ? `Today's ${st.gen} sub-assembly plan` : `Today's plan of Line ${line}`} — choose the model</h2>
                <div role="radiogroup" aria-label="Model" className="grid gap-3 sm:grid-cols-2">
                  {planRows.map((p, i) => (
                    <button key={`${p.model}${i}`} type="button" role="radio" aria-checked={model === p.model} onClick={() => setModel(p.model)} className={`lp-touch relative min-h-[72px] rounded-xl border-2 px-4 py-2.5 text-left shadow-sm active:scale-[0.99] ${model === p.model ? 'border-blue-700 bg-blue-50 ring-2 ring-blue-300' : 'border-slate-300 bg-white hover:border-blue-400'}`}>
                      {model === p.model && <CheckCircle2 size={24} aria-hidden className="absolute right-3 top-3 text-blue-700" />}
                      <span className="block pr-8 text-fs-18 font-extrabold text-slate-900">{p.model}</span>
                      {p.plan > 0 && <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-200"><span className={`block h-full ${(made[p.model] || 0) >= p.plan ? 'bg-emerald-600' : 'bg-blue-600'}`} style={{ width: `${Math.min(100, ((made[p.model] || 0) / p.plan) * 100)}%` }} /></span>}
                      <span className={`block text-fs-12 ${p.plan > 0 && (made[p.model] || 0) >= p.plan ? 'font-bold text-emerald-700' : 'text-slate-600'}`}>{[p.customer, p.code].filter(Boolean).join(' · ')}{p.customer || p.code ? ' · ' : ''}made {made[p.model] || 0} of {p.plan}{p.plan > 0 && (made[p.model] || 0) >= p.plan ? ' ✓ plan done' : ''}</span>
                    </button>
                  ))}
                  {!planRows.length && <p className="text-fs-14 text-amber-800">No plan for today on Line {line}. The supervisor enters it (Supervisor desk → Plans) or the Assembly plan (Entry → Assembly plan).</p>}
                </div>
                <button type="button" disabled={busy || !model || (st.gen === 'BASE' && !codes.length)} onClick={() => send({ do: 'generate', model, codes })} className={`${big} mt-3 h-14 w-full bg-blue-700 text-fs-20`}>
                  <Printer size={22} aria-hidden /> Generate {st.gen} {codeWord(st.gen)}{st.gen === 'BASE' ? ' (with the capacitor)' : ''}
                </button>
              </div>
            )}

            {st.mes === 'TEST' && codes.length > 0 && !ng && (
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3">
                {(VALUES[st.test] || []).length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-3">
                    {VALUES[st.test].map((k) => (
                      <label key={k} className="flex flex-col text-fs-13 font-bold text-slate-700">{k}
                        <input type="number" step="any" inputMode="decimal" className="h-14 rounded-xl border-2 border-slate-300 px-3 text-right font-mono text-fs-20" value={vals[k] ?? ''} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />
                      </label>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <button type="button" disabled={busy} onClick={() => send({ do: 'test', codes, result: 'OK', values: Object.fromEntries(Object.entries(vals).filter(([, v]) => v !== '')) })} className={`${big} h-24 bg-emerald-600 text-fs-32`}><CheckCircle2 size={36} aria-hidden /> OK</button>
                  <button type="button" disabled={busy} onClick={() => setNg({ dept: '', type: '', name: '', remark: '' })} className={`${big} h-24 bg-red-600 text-fs-32`}><XCircle size={36} aria-hidden /> NG</button>
                </div>
              </div>
            )}
            {st.mes === 'TEST' && ng && (
              <div className="flex flex-col gap-2 rounded-xl border-2 border-red-400 bg-red-50 p-3">
                <h2 className="text-fs-16 font-extrabold text-red-900">NG — {codes[0]}</h2>
                {(() => {
                  const seen = [...new Set((info?.last || []).map((e) => e.info?.defect?.name).filter(Boolean))];
                  const tiles = [...new Set([...seen, ...(COMMON_DEFECTS[st.test] || DEFAULT_DEFECTS)])].slice(0, 10);
                  return <TouchChoice label="Defect — tap one, or type below" value={tiles.includes(ng.name) ? ng.name : null} onChange={(v) => setNg({ ...ng, name: v })} options={tiles} cols={5} tone="red" />;
                })()}
                <label className="flex flex-col text-fs-14 font-extrabold text-slate-800">Defect (type when it is not above)
                  <input className="h-14 rounded-xl border-2 border-slate-300 bg-white px-3 text-fs-18" value={ng.name} onChange={(e) => setNg({ ...ng, name: e.target.value.slice(0, 60) })} placeholder="e.g. Spin not working" />
                </label>
                <TouchChoice label="Department" value={ng.dept} onChange={(v) => setNg({ ...ng, dept: v })} options={enums.depts || []} cols={3} tone="red" />
                <TouchChoice label="Defect type" value={ng.type} onChange={(v) => setNg({ ...ng, type: v })} options={enums.dtypes || []} cols={5} tone="red" />
                <label className="flex flex-col text-fs-14 font-extrabold text-slate-800">Remark (optional)
                  <input className="h-14 rounded-xl border-2 border-slate-300 bg-white px-3 text-fs-16" value={ng.remark} onChange={(e) => setNg({ ...ng, remark: e.target.value.slice(0, 120) })} />
                </label>
                <div className="flex gap-2">
                  <button type="button" disabled={busy || !ng.name.trim()} onClick={() => send({ do: 'test', codes, result: 'NG', defect: { dept: ng.dept, type: ng.type, name: ng.name }, remark: ng.remark, values: vals })} className={`${big} h-16 flex-1 bg-red-700 text-fs-20`}>Save NG</button>
                  <button type="button" onClick={() => setNg(null)} className="h-16 rounded-xl border-2 border-slate-300 bg-white px-6 text-fs-16 font-extrabold text-slate-700">Back</button>
                </div>
              </div>
            )}

            {st.mes === 'PACK' && codes.length === 2 && (
              <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3">
                <label className="flex flex-1 flex-col text-fs-13 font-bold text-slate-700">Carton no. (scan or type, optional)
                  <input className="h-11 rounded-lg border border-slate-300 px-2 font-mono text-fs-15 uppercase" value={carton} onChange={(e) => setCarton(e.target.value.toUpperCase().slice(0, 40))} />
                </label>
                <button type="button" disabled={busy} onClick={() => send({ do: 'pack', codes, carton })} className={`${big} h-12 bg-blue-700 text-fs-16`}><Printer size={18} aria-hidden /> Pack &amp; print MRP</button>
              </div>
            )}

            {st.mes === 'REWORK' && rw && (
              <div className="flex flex-col gap-2 rounded-xl border-2 border-amber-400 bg-amber-50 p-3">
                <h2 className="text-fs-16 font-extrabold text-amber-900">Rework · {rw.serial} · {rw.model}</h2>
                {rw.open?.length ? (
                  <ul className="list-disc pl-5 text-fs-14">{rw.open.map((n) => <li key={n.id}><b>{n.defect}</b> at {n.station} ({hm(n.at)}){n.dept ? ` · ${n.dept}` : ''}{n.dtype ? ` · ${n.dtype}` : ''}{n.remark ? ` — ${n.remark}` : ''}</li>)}</ul>
                ) : <p className="text-fs-14 text-slate-700">No open NG on this machine.</p>}
                <p className="text-fs-12 text-slate-600">Married: Tub {rw.children?.TUB || '—'} · Base {rw.children?.BASE || '—'} · CT {rw.children?.CT || '—'} · CP {rw.children?.CP || '—'}</p>
                <label className="flex flex-col text-fs-14 font-extrabold text-slate-800">What was done
                  <input className="h-14 rounded-xl border-2 border-slate-300 bg-white px-3 text-fs-18" value={rw.remark} onChange={(e) => setRw({ ...rw, remark: e.target.value.slice(0, 120) })} placeholder="e.g. spin timer changed" />
                </label>
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-3"><TouchChoice label="Sub-assembly changed?" value={rw.swapKind} onChange={(v) => setRw({ ...rw, swapKind: v, swapNew: '' })} options={(enums.kinds || []).map((k) => [k, k === 'BASE' ? 'Base' : k === 'TUB' ? 'Tub' : k])} allowNone noneLabel="No change" cols={5} tone="amber" /></div>
                  {rw.swapKind && <div className="flex flex-col text-fs-13 font-bold text-slate-700 sm:col-span-2">New {rw.swapKind} QR (scan it)<span className="h-11 rounded-lg border border-slate-300 bg-white px-2 py-2 font-mono text-fs-15">{rw.swapNew || '—'}</span></div>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy || !rw.remark.trim() || (rw.swapKind && !rw.swapNew)} onClick={() => send({ do: 'rework', step: 'close', codes: [rw.serial], remark: rw.remark, result: 'OK', swap: rw.swapKind ? { kind: rw.swapKind, new: rw.swapNew } : null })} className={`${big} h-14 flex-1 bg-emerald-600 text-fs-18`}>Reworked OK — back to line</button>
                  <button type="button" disabled={busy || !rw.remark.trim()} onClick={() => send({ do: 'rework', step: 'close', codes: [rw.serial], remark: rw.remark, result: 'SCRAP' })} className={`${big} h-14 bg-slate-700 px-5 text-fs-16`}>Scrap</button>
                  <button type="button" onClick={() => { setRw(null); reset(); }} className="h-14 rounded-xl border border-slate-300 bg-white px-5 font-bold text-slate-700">Cancel</button>
                </div>
              </div>
            )}
            {st.mes === 'LABEL' && res?.ok && res.xml && (
              <details className="rounded-xl border border-slate-200 bg-white p-3"><summary className="cursor-pointer font-bold text-slate-700">XML of {res.fg}</summary><pre className="mt-2 overflow-x-auto text-fs-12">{res.xml}</pre></details>
            )}
            {res?.ok && res.print && (
              <button type="button" onClick={() => printLabels(res.print)} className="inline-flex h-11 w-fit items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 font-bold text-slate-700"><Printer size={17} aria-hidden /> Print the label again</button>
            )}
          </section>

          <aside className="flex min-w-0 flex-col gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <h2 className="mb-2 flex items-center gap-1.5 text-fs-15 font-extrabold text-slate-800"><BellRing size={16} aria-hidden /> Call (andon)</h2>
              <div className="grid grid-cols-2 gap-2">
                {(enums.andon || []).map((t) => (
                  <button key={t} type="button" disabled={busy} onClick={() => send({ do: 'andon', step: 'open', type: t })} className="lp-touch h-16 rounded-xl bg-amber-500 text-fs-18 font-extrabold text-white shadow-sm hover:bg-amber-600 active:scale-[0.98]">{t}</button>
                ))}
              </div>
              {(info?.andon || []).map((a) => (
                <div key={a.id} className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-fs-13">
                  <div className="font-extrabold text-amber-900">{a.type}{a.auto ? ' (auto)' : ''} · {a.esc?.mins ?? 0} min · level {a.esc?.level ?? 0}</div>
                  <div className="text-slate-700">{(a.esc?.notify || []).map((n) => `${n.name}${n.phone ? ` ${n.phone}` : ''}`).join(' → ') || '—'}</div>
                  {a.esc?.next && <div className="text-fs-12 text-slate-600">Next: {a.esc.next.name} in {a.esc.next.inMin} min</div>}
                  <div className="mt-1 flex gap-2">
                    {!a.ack_at && <button type="button" onClick={() => send({ do: 'andon', step: 'ack', id: a.id })} className="h-12 flex-1 rounded-lg bg-slate-700 px-3 text-fs-16 font-extrabold text-white">Taken</button>}
                    <button type="button" onClick={() => send({ do: 'andon', step: 'close', id: a.id })} className="h-12 flex-1 rounded-lg bg-emerald-600 px-3 text-fs-16 font-extrabold text-white">Solved</button>
                  </div>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <h2 className="mb-2 text-fs-15 font-extrabold text-slate-800">Last scans here</h2>
              <ul className="flex flex-col gap-1 text-fs-13">
                {(info?.last || []).map((e, i) => (
                  <li key={i} className="flex gap-2"><span className="font-mono text-slate-500">{hm(e.at)}</span><span className={`font-bold ${e.result === 'OK' ? 'text-emerald-700' : e.result === 'REFUSED' || e.result === 'NG' ? 'text-red-700' : 'text-amber-700'}`}>{e.result}</span><span className="min-w-0 truncate font-mono">{e.serial || ''}</span></li>
                ))}
                {!(info?.last || []).length && <li className="text-slate-500">Nothing yet.</li>}
              </ul>
            </div>
            {me?.role === 'admin' && <p className="text-fs-12 text-slate-500">Admin: stations, part rules and the escalation matrix are in Traceability setup.</p>}
          </aside>
        </div>
      )}
    </div>
  );
}

/** network · MES database · scanner of this station PC (green / amber / red with a word) */
function HealthBar({ online, lastOk, db, scanAt, focused, onFocus }) {
  const now = Date.now();
  const fresh = lastOk && now - lastOk < 20_000;
  const net = !online ? ['red', 'Network: no connection'] : fresh ? ['green', 'Network OK'] : ['amber', 'Network: server not answering'];
  const dbs = !fresh ? ['amber', 'MES DB: waiting for the server'] : db === false ? ['red', 'MES DB: not connected'] : db ? ['green', 'MES DB connected'] : ['amber', 'MES DB: checking'];
  const sc = !focused ? ['red', 'Scanner: scan box not active — tap here'] : scanAt ? (now - scanAt > 15 * 60_000 ? ['amber', `Scanner: no scan for ${Math.round((now - scanAt) / 60000)} min`] : ['green', `Scanner OK · last scan ${new Date(scanAt).toTimeString().slice(0, 5)}`]) : ['amber', 'Scanner: do one test scan'];
  const tone = { green: 'border-emerald-300 bg-emerald-50 text-emerald-800', amber: 'border-amber-300 bg-amber-50 text-amber-900', red: 'border-red-400 bg-red-50 text-red-800' };
  const dot = { green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-600' };
  const item = ([c, t], Icon, click) => (
    <button type="button" onClick={click} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-fs-13 font-bold ${tone[c]}`} aria-label={t}>
      <span className={`h-2.5 w-2.5 rounded-full ${dot[c]}`} aria-hidden /><Icon size={14} aria-hidden /> {t}
    </button>
  );
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Station status">
      {item(net, online ? Wifi : WifiOff)}{item(dbs, Database)}{item(sc, Barcode, onFocus)}
    </div>
  );
}
