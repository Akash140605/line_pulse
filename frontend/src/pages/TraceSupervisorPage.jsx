import { ddt } from '../utils/fmt';
import DateField from '../components/DateField';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazy } from '../utils/lazyRetry';   // 26-12-2026: a page file that did not come is asked again
import { UserCog, ScanLine, ClipboardList, BookOpen, Plus, Trash2, Save, Copy, RotateCcw, CheckCircle2, AlertTriangle, Printer } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../components/AuthGate';
import { serverToday } from '../utils/serverTime';
import { MES_LABEL, TEST_LABEL, PART_LABEL, codeWord } from '../utils/traceUi';
import StationPage from './StationPage';
import TraceGuide from '../components/TraceGuide';

const AssemblyPlanPage = lazy(() => import('./AssemblyPlanPage'));

/**
 * Supervisor desk (08-12-2026, plant: "ek supervisor do jo sab dalega — ek screen, saare stations; sub assy ka alag plan,
 * plan update kare, uske according chale; concept ache se do").
 *   Stations      every MES station of the line on the left; the chosen one runs on the right as on its own PC (the
 *                 supervisor scans for a station that has no PC, or whose PC is down). His name goes with every scan.
 *   Plans         the sub-assembly plan of CP / CT / Base / Tub (a kind without its own plan follows the Assembly plan of
 *                 the line) and the Assembly plan itself — the QR / barcode stations offer the models of these plans.
 *   How it works  the traceability concept (TraceGuide), also as a printable guide.
 * Rights: the admin, or a management login with this page ("Traceability supervisor" in Setup → Users).
 */
const KEY = 'ems.trsup';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch { return {}; } };
const keep = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } };
const ZONE = { CP: 'Control panel (CP)', CT: 'Control table (CT)', BASE: 'Base', TUB: 'Tub', MAIN: 'Main line', RW: 'Rework' };
const KIND = { CP: 'Control panel (CP)', CT: 'Control table (CT)', BASE: 'Base', TUB: 'Tub' };
const btn = 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-fs-13 font-bold disabled:opacity-40';
const inp = 'h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500';
const nf = (v) => Number(v || 0).toLocaleString('en-IN');
const dmy = (s) => (s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : '');

export default function TraceSupervisorPage() {
  const me = useAuth();
  const [pref, setPref] = useState(load);   // { line, code, name, tab }
  const set = (v) => { const n = { ...pref, ...v }; setPref(n); keep(n); };
  const [setup, setSetup] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.traceSetup().then(setSetup).catch((x) => setErr(`Setup not read: ${x.message}`)); }, []);
  const stations = useMemo(() => (setup?.setup?.stations || []).filter((s) => s.on && s.mes !== 'NONE'), [setup]);
  const lines = useMemo(() => [...new Set(stations.map((s) => s.line))].sort((a, b) => a - b), [stations]);
  const line = lines.includes(Number(pref.line)) ? Number(pref.line) : lines[0];
  const mine = stations.filter((s) => s.line === line);
  const code = mine.some((s) => s.code === pref.code) ? pref.code : mine[0]?.code;
  const tab = pref.tab || 'stations';
  const name = pref.name ?? (me?.display || '');

  return (
    <div className="flex flex-col gap-3" role="region" aria-label="Supervisor desk">
      <header className="flex flex-wrap items-center gap-3 rounded-xl bg-dixon-navy px-4 py-3 text-white">
        <UserCog size={26} aria-hidden />
        <div className="min-w-0">
          <div className="text-fs-22 font-extrabold">Supervisor desk</div>
          <div className="text-fs-13 text-white/80">All stations of the line from one PC · the day&apos;s plans · how traceability works</div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Line" className="flex gap-1">
            {lines.map((l) => <button key={l} type="button" aria-pressed={l === line} onClick={() => set({ line: l })} className={`h-9 rounded-md px-3 text-fs-13 font-bold ${l === line ? 'bg-white text-dixon-navy' : 'bg-white/15 hover:bg-white/25'}`}>Line {l}</button>)}
          </div>
          <label className="flex items-center gap-2 text-fs-13 font-semibold">Supervisor
            <input value={name} onChange={(e) => set({ name: e.target.value.slice(0, 30) })} aria-label="Supervisor name" placeholder="your name" className="h-9 w-40 rounded-md border-0 bg-white px-2 text-fs-13 font-semibold text-slate-900" />
          </label>
        </div>
      </header>
      <div role="tablist" aria-label="Supervisor desk parts" className="flex flex-wrap gap-1 border-b border-slate-200">
        {[['stations', 'Stations', ScanLine], ['plans', 'Plans', ClipboardList], ['guide', 'How it works', BookOpen]].map(([k, l, I]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => set({ tab: k })}
            className={`inline-flex items-center gap-1.5 rounded-t-lg border-b-2 px-4 py-2 text-fs-14 font-bold ${tab === k ? 'border-blue-700 text-blue-800' : 'border-transparent text-slate-600 hover:text-slate-900'}`}><I size={16} aria-hidden />{l}</button>
        ))}
      </div>
      {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-800">{err}</p>}
      {!setup && !err && <p className="text-slate-600">Reading the stations…</p>}
      {setup && !lines.length && <p className="text-slate-600">No MES station is set up for the lines of this login (Traceability → Setup).</p>}

      {setup && line && tab === 'stations' && (
        <div className="grid gap-3 lg:grid-cols-[260px_minmax(0,1fr)]">
          <nav aria-label={`Stations of Line ${line}`} className="flex max-h-[78vh] flex-col gap-2 overflow-auto rounded-xl border border-slate-200 bg-white p-2">
            {Object.keys(ZONE).filter((z) => mine.some((s) => s.zone === z)).map((z) => (
              <div key={z}>
                <div className="px-1 pb-1 pt-1.5 text-fs-11 font-extrabold uppercase tracking-wide text-slate-500">{ZONE[z]}</div>
                {mine.filter((s) => s.zone === z).map((s) => (
                  <button key={s.code} type="button" aria-current={s.code === code ? 'true' : undefined} onClick={() => set({ line, code: s.code })}
                    className={`mb-1 block w-full rounded-lg border px-2.5 py-1.5 text-left ${s.code === code ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                    <span className="block font-extrabold text-dixon-navy">{s.code}</span>
                    <span className="block truncate text-fs-12 text-slate-600">{s.mes === 'QR_GEN' ? `Generate ${s.gen} ${codeWord(s.gen)}` : MES_LABEL[s.mes]}{s.test ? ` · ${TEST_LABEL[s.test] || s.test}` : ''}{s.part ? ` · ${PART_LABEL[s.part] || s.part}` : ''}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <div className="min-w-0">{code ? <StationPage fixed={{ line, code, operator: name }} /> : <p className="text-slate-600">Choose a station.</p>}</div>
        </div>
      )}
      {setup && line && tab === 'plans' && <Plans line={line} />}
      {tab === 'guide' && <Guide />}
    </div>
  );
}

/** the guide with a Print button (the page's own styles go with it into a hidden frame) */
function Guide() {
  const ref = useRef(null);
  const print = () => {
    try {
      const css = [...document.querySelectorAll('link[rel="stylesheet"], style')].map((n) => n.outerHTML).join('');
      const f = document.createElement('iframe');
      Object.assign(f.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
      document.body.appendChild(f);
      const d = f.contentWindow.document;
      d.open(); d.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Traceability guide</title><base href="${document.baseURI}">${css}<style>@page{size:A4 landscape;margin:10mm}body{background:#fff}</style></head><body><h1 style="font:800 20px sans-serif;color:#0B3A74;margin:0 0 8px">Traceability — how it works</h1>${ref.current?.innerHTML || ''}</body></html>`); d.close();
      setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { /* no printer */ } setTimeout(() => f.remove(), 60_000); }, 600);
    } catch { /* old browser */ }
  };
  return (
    <>
      <div className="flex items-center gap-2"><button type="button" onClick={print} className={`${btn} border border-slate-300 bg-white text-slate-700`}><Printer size={15} aria-hidden /> Print this guide</button></div>
      <div ref={ref}><TraceGuide /></div>
    </>
  );
}

/** the sub-assembly plans of a line-day (and the Assembly plan they fall back to) */
function Plans({ line }) {
  const [day, setDay] = useState(serverToday());
  const [d, setD] = useState(null);
  const [draft, setDraft] = useState({});   // kind → rows
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [asm, setAsm] = useState(false);
  const read = useCallback(async () => {
    setMsg(null);
    try {
      const r = await api.traceSubplan(line, day); setD(r);
      setDraft(Object.fromEntries(Object.keys(KIND).map((k) => [k, (r.sub?.kinds?.[k] || []).map((x) => ({ ...x }))]))); setDirty(false);
    } catch (x) { setMsg({ ok: false, text: x.message }); }
  }, [line, day]);
  useEffect(() => { read(); }, [read]);
  const can = !!d?.can;
  const edit = (k, rows) => { setDraft((x) => ({ ...x, [k]: rows })); setDirty(true); setMsg(null); };
  const fromAsm = () => (d?.assembly || []).map((r) => ({ model: r.model, code: r.code, plan: r.plan }));
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const kinds = Object.fromEntries(Object.keys(KIND).map((k) => [k, (draft[k] || []).filter((r) => String(r.model || '').trim()).map((r) => ({ model: r.model.trim(), code: (r.code || '').trim(), plan: Number(r.plan) || 0 }))]));
      await api.saveTraceSubplan(line, day, kinds);
      await read();
      setMsg({ ok: true, text: `Saved — the Line ${line} stations follow these plans from their next scan.` });
    } catch (x) { setMsg({ ok: false, text: `Not saved: ${x.message}` }); }
    setBusy(false);
  };
  const models = (d?.assembly || []).map((r) => r.model);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <label className="flex items-center gap-2 text-fs-13 font-bold text-slate-700">Day<DateField value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="h-9 rounded-md border border-slate-300 px-2" /></label>
        <span className="text-fs-12 text-slate-500">{d?.sub?.by ? `sub-assembly plans saved by ${d.sub.by} · ${ddt(String(d.sub.at).slice(0, 16))}` : 'no sub-assembly plan saved for this day — every sub-assembly follows the Assembly plan'}</span>
        {can && <button type="button" disabled={!dirty || busy} onClick={save} className={`${btn} ml-auto bg-blue-700 text-white hover:bg-blue-800`}><Save size={15} aria-hidden /> Save plans</button>}
        {dirty && <button type="button" onClick={read} className={`${btn} border border-slate-300 bg-white text-slate-700`}><RotateCcw size={15} aria-hidden /> Undo</button>}
      </div>
      {!can && d && <p className="rounded-lg bg-amber-50 px-3 py-2 text-fs-13 font-semibold text-amber-900">Read only — the supervisor (page Supervisor desk) or the admin changes the plans.</p>}
      {msg && <div role="status" className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-fs-13 font-semibold ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`}>{msg.ok ? <CheckCircle2 size={16} aria-hidden /> : <AlertTriangle size={16} aria-hidden />}{msg.text}</div>}
      <datalist id="trsup-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
      <div className="grid gap-3 xl:grid-cols-2">
        {Object.keys(KIND).map((k) => {
          const rows = draft[k] || [];
          const made = d?.made?.[k] || {};
          const own = rows.length > 0;
          return (
            <section key={k} aria-label={`${KIND[k]} plan`} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h2 className="text-fs-16 font-extrabold text-dixon-navy">{KIND[k]}</h2>
                <span className={`rounded-full px-2 py-0.5 text-fs-12 font-bold ${own ? 'bg-blue-100 text-blue-900' : 'bg-slate-100 text-slate-700'}`}>{own ? 'own plan' : 'follows the Assembly plan'}</span>
                {can && (
                  <span className="ml-auto flex gap-1">
                    {!own && <button type="button" onClick={() => edit(k, fromAsm())} disabled={!d?.assembly?.length} className={`${btn} border border-slate-300 bg-white text-slate-700`} title="Start from the Assembly plan of the line, then change it"><Copy size={14} aria-hidden /> Own plan</button>}
                    {own && <button type="button" onClick={() => edit(k, [...rows, { model: '', code: '', plan: '' }])} className={`${btn} border border-slate-300 bg-white text-slate-700`}><Plus size={14} aria-hidden /> Model</button>}
                    {own && <button type="button" onClick={() => edit(k, [])} className={`${btn} border border-slate-300 bg-white text-slate-700`} title="Remove the own plan — follow the Assembly plan again">Follow Assembly plan</button>}
                  </span>
                )}
              </div>
              <table className="w-full text-fs-13">
                <thead><tr className="text-left text-fs-12 text-slate-500"><th className="py-1">Model</th><th className="w-40">Code</th><th className="w-24 text-right">Plan</th><th className="w-20 text-right">Made</th>{own && can && <th className="w-8" />}</tr></thead>
                <tbody>
                  {(own ? rows : (d?.assembly || [])).map((r, i) => {
                    const m = made[r.model] || 0; const done = Number(r.plan) > 0 && m >= Number(r.plan);
                    return (
                      <tr key={i} className="border-t border-slate-100">
                        <td className="py-1 pr-2">{own && can ? <input list="trsup-models" aria-label={`${k} model ${i + 1}`} className={inp} value={r.model} onChange={(e) => edit(k, rows.map((x, j) => (j === i ? { ...x, model: e.target.value } : x)))} /> : <span className="font-semibold">{r.model}</span>}</td>
                        <td className="pr-2">{own && can ? <input aria-label={`${k} code ${i + 1}`} className={inp} value={r.code || ''} onChange={(e) => edit(k, rows.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)))} /> : <span className="font-mono text-fs-12 text-slate-600">{r.code || '—'}</span>}</td>
                        <td className="text-right">{own && can ? <input aria-label={`${k} plan ${i + 1}`} inputMode="numeric" className={`${inp} text-right`} value={r.plan} onChange={(e) => edit(k, rows.map((x, j) => (j === i ? { ...x, plan: e.target.value.replace(/\D/g, '').slice(0, 4) } : x)))} /> : nf(r.plan)}</td>
                        <td className={`text-right font-bold ${done ? 'text-emerald-700' : 'text-slate-800'}`}>{nf(m)}{done ? ' ✓' : ''}</td>
                        {own && can && <td className="text-right"><button type="button" aria-label={`Remove ${r.model || 'row'}`} onClick={() => edit(k, rows.filter((_, j) => j !== i))} className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-700"><Trash2 size={15} aria-hidden /></button></td>}
                      </tr>
                    );
                  })}
                  {!own && !(d?.assembly || []).length && <tr><td colSpan={4} className="py-2 text-amber-800">No Assembly plan for {dmy(day)} on Line {line}.</td></tr>}
                </tbody>
              </table>
            </section>
          );
        })}
      </div>
      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-fs-16 font-extrabold text-dixon-navy">Assembly plan (all lines)</h2>
          <button type="button" onClick={() => setAsm((v) => !v)} className={`${btn} ml-auto border border-slate-300 bg-white text-slate-700`}>{asm ? 'Close' : 'Open the Assembly plan'}</button>
        </div>
        {asm && <div className="mt-3"><Suspense fallback={<p className="text-slate-600">Opening…</p>}><AssemblyPlanPage /></Suspense></div>}
      </section>
    </div>
  );
}
