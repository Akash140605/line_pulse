import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScanLine, Printer, BellRing, CheckCircle2, XCircle, RotateCcw, Settings2 } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../components/AuthGate';
import { printLabels, beep, scanPrompt, codesNeeded, MES_LABEL, TEST_LABEL, PART_LABEL } from '../utils/traceUi';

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

export default function StationPage() {
  const me = useAuth();
  const [pick, setPick] = useState(load);            // { line, code, operator, autoPrint }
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
  const [choose, setChoose] = useState(!load().code);
  const inp = useRef(null);
  const line = Number(pick.line || 0);
  const st = info?.station;

  useEffect(() => { api.traceSetup().then(setSetup).catch((x) => setErr(`Setup not read: ${x.message}`)); }, []);
  const refresh = useCallback(async () => {
    if (!pick.code || !line) return;
    try { setInfo(await api.traceStation(line, pick.code)); setErr(''); } catch (x) { setErr(x.message); }
  }, [pick.code, line]);
  useEffect(() => { refresh(); const t = setInterval(refresh, 15_000); return () => clearInterval(t); }, [refresh]);
  const focus = () => { const a = document.activeElement; if (!a || a === document.body || a === inp.current || a.tagName === 'BUTTON') inp.current?.focus(); };
  useEffect(() => { const t = setInterval(focus, 800); return () => clearInterval(t); }, []);
  const reset = () => { setCodes([]); setFirstAt(0); setNg(null); setVals({}); setRw(null); setCarton(''); };

  const send = async (body, after) => {
    setBusy(true);
    try {
      const held = firstAt ? Math.round((Date.now() - firstAt) / 1000) : 0;
      const r = await api.traceDo({ line, station: st.code, operator: pick.operator || '', held, ...body });
      setRes(r);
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
          <button type="button" onClick={() => setChoose(true)} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 font-bold hover:bg-white/25"><Settings2 size={15} aria-hidden /> Station</button>
        </div>
      </header>
      {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-800">{err}</p>}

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
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-fs-14 font-bold text-slate-700">{scanPrompt(st, codes)}</span>
              <input ref={inp} autoFocus aria-label="Scan" className="h-14 w-full min-w-0 rounded-xl border-2 border-blue-500 px-4 font-mono text-fs-20 font-bold uppercase" placeholder="scan here"
                onKeyDown={(e) => { if (e.key === 'Enter') { onScan(e.currentTarget.value); e.currentTarget.value = ''; } }} />
            </label>
            {codes.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {codes.map((c, i) => <span key={i} className="rounded-lg bg-slate-800 px-3 py-1.5 font-mono text-fs-15 font-bold text-white">{c}</span>)}
                <button type="button" onClick={() => { reset(); setRes(null); }} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 font-bold text-slate-700"><RotateCcw size={15} aria-hidden /> Clear</button>
              </div>
            )}

            {st.mes === 'QR_GEN' && (
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <h2 className="mb-2 text-fs-15 font-extrabold text-slate-800">Today's plan of Line {line} — choose the model</h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  {planRows.map((p, i) => (
                    <button key={`${p.model}${i}`} type="button" onClick={() => setModel(p.model)} className={`rounded-lg border px-3 py-2 text-left ${model === p.model ? 'border-blue-600 bg-blue-50' : 'border-slate-300'}`}>
                      <span className="block font-bold text-slate-900">{p.model}</span>
                      <span className="block text-fs-12 text-slate-600">{p.customer} · {p.code} · made {made[p.model] || 0} of {p.plan}</span>
                    </button>
                  ))}
                  {!planRows.length && <p className="text-fs-14 text-amber-800">No Assembly plan for today on Line {line}. Enter the plan first (Entry → Assembly plan).</p>}
                </div>
                <button type="button" disabled={busy || !model || (st.gen === 'BASE' && !codes.length)} onClick={() => send({ do: 'generate', model, codes })} className={`${big} mt-3 h-14 w-full bg-blue-700 text-fs-20`}>
                  <Printer size={22} aria-hidden /> Generate {st.gen} QR{st.gen === 'BASE' ? ' (with the capacitor)' : ''}
                </button>
              </div>
            )}

            {st.mes === 'TEST' && codes.length > 0 && !ng && (
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3">
                {(VALUES[st.test] || []).length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-3">
                    {VALUES[st.test].map((k) => (
                      <label key={k} className="flex flex-col text-fs-13 font-bold text-slate-700">{k}
                        <input type="number" step="any" inputMode="decimal" className="h-11 rounded-lg border border-slate-300 px-2 text-right font-mono text-fs-16" value={vals[k] ?? ''} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />
                      </label>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <button type="button" disabled={busy} onClick={() => send({ do: 'test', codes, result: 'OK', values: Object.fromEntries(Object.entries(vals).filter(([, v]) => v !== '')) })} className={`${big} h-20 bg-emerald-600 text-fs-28`}><CheckCircle2 size={30} aria-hidden /> OK</button>
                  <button type="button" disabled={busy} onClick={() => setNg({ dept: '', type: '', name: '', remark: '' })} className={`${big} h-20 bg-red-600 text-fs-28`}><XCircle size={30} aria-hidden /> NG</button>
                </div>
              </div>
            )}
            {st.mes === 'TEST' && ng && (
              <div className="flex flex-col gap-2 rounded-xl border-2 border-red-400 bg-red-50 p-3">
                <h2 className="text-fs-16 font-extrabold text-red-900">NG — {codes[0]}</h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="flex flex-col text-fs-13 font-bold text-slate-700">Department
                    <select className="h-11 rounded-lg border border-slate-300 bg-white px-2 text-fs-15" value={ng.dept} onChange={(e) => setNg({ ...ng, dept: e.target.value })}><option value="">—</option>{(enums.depts || []).map((d) => <option key={d}>{d}</option>)}</select>
                  </label>
                  <label className="flex flex-col text-fs-13 font-bold text-slate-700">Defect type
                    <select className="h-11 rounded-lg border border-slate-300 bg-white px-2 text-fs-15" value={ng.type} onChange={(e) => setNg({ ...ng, type: e.target.value })}><option value="">—</option>{(enums.dtypes || []).map((d) => <option key={d}>{d}</option>)}</select>
                  </label>
                </div>
                <label className="flex flex-col text-fs-13 font-bold text-slate-700">Defect
                  <input list="tr-defects" className="h-11 rounded-lg border border-slate-300 px-2 text-fs-15" value={ng.name} onChange={(e) => setNg({ ...ng, name: e.target.value.slice(0, 60) })} placeholder="e.g. Spin not working" />
                  <datalist id="tr-defects">{[...new Set((info?.last || []).map((e) => e.info?.defect?.name).filter(Boolean))].map((d) => <option key={d} value={d} />)}</datalist>
                </label>
                <label className="flex flex-col text-fs-13 font-bold text-slate-700">Remark
                  <input className="h-11 rounded-lg border border-slate-300 px-2 text-fs-15" value={ng.remark} onChange={(e) => setNg({ ...ng, remark: e.target.value.slice(0, 120) })} />
                </label>
                <div className="flex gap-2">
                  <button type="button" disabled={busy || !ng.name.trim()} onClick={() => send({ do: 'test', codes, result: 'NG', defect: { dept: ng.dept, type: ng.type, name: ng.name }, remark: ng.remark, values: vals })} className={`${big} h-14 flex-1 bg-red-700 text-fs-18`}>Save NG</button>
                  <button type="button" onClick={() => setNg(null)} className="h-14 rounded-xl border border-slate-300 bg-white px-5 font-bold text-slate-700">Back</button>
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
                <label className="flex flex-col text-fs-13 font-bold text-slate-700">What was done
                  <input className="h-11 rounded-lg border border-slate-300 px-2 text-fs-15" value={rw.remark} onChange={(e) => setRw({ ...rw, remark: e.target.value.slice(0, 120) })} placeholder="e.g. spin timer changed" />
                </label>
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="flex flex-col text-fs-13 font-bold text-slate-700">Sub-assembly changed?
                    <select className="h-11 rounded-lg border border-slate-300 bg-white px-2 text-fs-15" value={rw.swapKind} onChange={(e) => setRw({ ...rw, swapKind: e.target.value, swapNew: '' })}><option value="">No change</option>{(enums.kinds || []).map((k) => <option key={k}>{k}</option>)}</select>
                  </label>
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
                  <button key={t} type="button" disabled={busy} onClick={() => send({ do: 'andon', step: 'open', type: t })} className="h-12 rounded-lg bg-amber-500 font-extrabold text-white hover:bg-amber-600">{t}</button>
                ))}
              </div>
              {(info?.andon || []).map((a) => (
                <div key={a.id} className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-fs-13">
                  <div className="font-extrabold text-amber-900">{a.type}{a.auto ? ' (auto)' : ''} · {a.esc?.mins ?? 0} min · level {a.esc?.level ?? 0}</div>
                  <div className="text-slate-700">{(a.esc?.notify || []).map((n) => `${n.name}${n.phone ? ` ${n.phone}` : ''}`).join(' → ') || '—'}</div>
                  {a.esc?.next && <div className="text-fs-12 text-slate-600">Next: {a.esc.next.name} in {a.esc.next.inMin} min</div>}
                  <div className="mt-1 flex gap-2">
                    {!a.ack_at && <button type="button" onClick={() => send({ do: 'andon', step: 'ack', id: a.id })} className="rounded-md bg-slate-700 px-2 py-1 font-bold text-white">Taken</button>}
                    <button type="button" onClick={() => send({ do: 'andon', step: 'close', id: a.id })} className="rounded-md bg-emerald-600 px-2 py-1 font-bold text-white">Solved</button>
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
