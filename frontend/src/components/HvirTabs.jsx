import { ddt } from '../utils/fmt';
import { hvirFetch } from '../utils/hvirAll';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { api } from '../api';
import { serverNow, serverToday } from '../utils/serverTime';
import { HVIR_TESTS, hvirTiming, hvirFails, hvirLive, testsOf } from '../utils/hvirStats';

/**
 * HVIR page tabs (11-12-2026, plant: "timing, fail analysis, live TV screen — tab bna dena, sb admin me"):
 * Timing · Fail analysis · Live screen. All from the tests the read-only HVIR API sends.
 */
const card = 'rounded-xl border border-slate-200 bg-white shadow-sm';
const th = 'whitespace-nowrap border-b border-slate-300 bg-[#EEF2F8] px-2 py-1.5 text-left text-fs-12 font-extrabold text-[#1F3864]';
const td = 'whitespace-nowrap px-2 py-1';
const nf = (v, d = 0) => (v == null || Number.isNaN(v) ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }));
/** seconds as "1m 25s" / "42s" */
export const dur = (s) => { if (s == null) return '—'; const r = Math.round(s); return r >= 60 ? `${Math.floor(r / 60)}m ${String(r % 60).padStart(2, '0')}s` : `${r}s`; };
const hm = (at) => String(at || '').slice(11, 16);
const dm = (at) => { const s = String(at || ''); return s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)} ${s.slice(11, 16)}` : '—'; };
const nowSecOf = () => { const d = serverNow(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) / 1000; };

function Partial({ shown, total }) {
  if (!(total > shown)) return null;
  return <p className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-fs-12 text-amber-900">Worked out from the newest {nf(shown)} of {nf(total)} tests — narrow the dates for all of them.</p>;
}

/* ───────────────────────── Timing ───────────────────────── */
export function HvirTimingTab({ rows, ci, total }) {
  const [idleMin, setIdleMin] = useState(10);
  const T = useMemo(() => hvirTiming(testsOf(rows, ci), idleMin), [rows, ci, idleMin]);
  const maxH = Math.max(1, ...T.hours.flatMap((h) => Object.values(h.by)));
  const LC = ['#1F3864', '#0E7490', '#B45309', '#7C3AED', '#BE123C', '#15803D'];
  return (
    <div className="flex flex-col gap-3" data-testid="hvir-timing">
      <Partial shown={rows.length} total={total} />
      <div className={`${card} p-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <b className="text-fs-13 text-[#1F3864]">Test-to-test time by assy line</b>
          <span className="text-fs-12 text-slate-500">the gap from one test to the next on the same line and day</span>
          <label className="ml-auto inline-flex items-center gap-1 text-fs-12 text-slate-600">A gap of
            <select className="h-7 rounded border border-slate-300 px-1" value={idleMin} onChange={(e) => setIdleMin(Number(e.target.value))} aria-label="Stop after minutes">{[5, 10, 15, 30].map((m) => <option key={m} value={m}>{m} min</option>)}</select>
            or more is a stop</label>
        </div>
        <div className="mt-2 overflow-auto">
          <table className="w-full border-collapse text-fs-13" aria-label="Timing by line">
            <thead><tr>{['Line', 'Tests', 'First', 'Last', 'Average gap', 'Median', 'Fastest', 'Slowest', 'Tests / hour', 'Stops', 'Stopped'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
            <tbody>
              {T.lines.map((l) => (
                <tr key={l.line} className="border-b border-slate-100">
                  <td className={`${td} font-bold`}>Line {l.line}</td><td className={`${td} font-mono`}>{nf(l.tests)}</td>
                  <td className={`${td} font-mono`}>{dm(l.first)}</td><td className={`${td} font-mono`}>{dm(l.last)}</td>
                  <td className={`${td} font-mono font-bold text-[#1F3864]`}>{dur(l.avg)}</td><td className={`${td} font-mono`}>{dur(l.median)}</td>
                  <td className={`${td} font-mono text-emerald-700`}>{dur(l.min)}</td><td className={`${td} font-mono text-amber-700`}>{dur(l.max)}</td>
                  <td className={`${td} font-mono`}>{nf(l.perHour, 1)}</td><td className={`${td} font-mono`}>{nf(l.stops)}</td>
                  <td className={`${td} font-mono ${l.stopMin ? 'text-red-700' : ''}`}>{l.stopMin ? `${nf(l.stopMin)} min` : '—'}</td>
                </tr>))}
              {!T.lines.length && <tr><td colSpan={11} className="px-3 py-3 text-slate-500">No test in these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        <div className={`${card} p-3`}>
          <b className="text-fs-13 text-[#1F3864]">Test time by model</b>
          <span className="ml-2 text-fs-12 text-slate-500">two tests of the same model one after the other, stops left out</span>
          <div className="mt-2 overflow-auto" style={{ maxHeight: 360 }}>
            <table className="w-full border-collapse text-fs-13" aria-label="Timing by model">
              <thead><tr>{['Model', 'Line', 'Tests', 'Average', 'Median', 'Fastest', 'Slowest'].map((h) => <th key={h} className={th} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>
              <tbody>
                {T.models.map((m) => (
                  <tr key={`${m.model}|${m.line}`} className="border-b border-slate-100">
                    <td className={`${td} font-semibold`}>{m.model}</td><td className={td}>{m.line}</td><td className={`${td} font-mono`}>{nf(m.n)}</td>
                    <td className={`${td} font-mono font-bold text-[#1F3864]`}>{dur(m.avg)}</td><td className={`${td} font-mono`}>{dur(m.median)}</td>
                    <td className={`${td} font-mono text-emerald-700`}>{dur(m.min)}</td><td className={`${td} font-mono text-amber-700`}>{dur(m.max)}</td>
                  </tr>))}
                {!T.models.length && <tr><td colSpan={7} className="px-3 py-3 text-slate-500">Needs two tests of a model one after the other.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className={`${card} p-3`}>
          <b className="text-fs-13 text-[#1F3864]">Stops</b>
          <span className="ml-2 text-fs-12 text-slate-500">no test for {idleMin} min or more — longest first</span>
          <div className="mt-2 overflow-auto" style={{ maxHeight: 360 }}>
            <table className="w-full border-collapse text-fs-13" aria-label="Stops">
              <thead><tr>{['Line', 'From', 'To', 'Minutes', 'Model before → after'].map((h) => <th key={h} className={th} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>
              <tbody>
                {T.stops.slice(0, 200).map((s, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className={`${td} font-bold`}>{s.line}</td><td className={`${td} font-mono`}>{dm(s.from)}</td><td className={`${td} font-mono`}>{hm(s.to)}</td>
                    <td className={`${td} font-mono font-bold ${s.min >= 30 ? 'text-red-700' : 'text-amber-700'}`}>{nf(s.min)}</td>
                    <td className={td}>{s.before === s.after ? s.before : <>{s.before} → <b>{s.after}</b> <span className="text-fs-11 text-slate-500">(model change)</span></>}</td>
                  </tr>))}
                {!T.stops.length && <tr><td colSpan={5} className="px-3 py-3 text-slate-500">No stop.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className={`${card} p-3`}>
        <b className="text-fs-13 text-[#1F3864]">Tests by hour and line</b>
        <div className="mt-2 flex items-end gap-2 overflow-x-auto" style={{ height: 160 }} aria-label="Tests by hour and line">
          {T.hours.map((h) => (
            <div key={h.h} className="flex flex-col items-center" style={{ minWidth: 34 }}>
              <div className="flex items-end gap-0.5" style={{ height: 120 }}>
                {T.lineIds.map((l, i) => <div key={l} title={`${h.h}h · Line ${l}: ${h.by[l]} tests`} style={{ width: 8, height: `${(h.by[l] / maxH) * 120}px`, background: LC[i % LC.length], borderRadius: '2px 2px 0 0' }} />)}
              </div>
              <span className="mt-0.5 text-[10px] text-slate-500">{h.h}h</span>
            </div>))}
          {!T.hours.length && <span className="text-fs-12 text-slate-500">No test.</span>}
        </div>
        <div className="mt-1 flex flex-wrap gap-3 text-fs-11 text-slate-600">{T.lineIds.map((l, i) => <span key={l}><span className="mr-1 inline-block h-2 w-2" style={{ background: LC[i % LC.length] }} />Line {l}</span>)}</div>
      </div>
    </div>
  );
}

/* ───────────────────────── Fail analysis ───────────────────────── */
export function HvirFailTab({ rows, ci, total }) {
  const F = useMemo(() => hvirFails(testsOf(rows, ci)), [rows, ci]);
  const [open, setOpen] = useState('');
  const maxD = Math.max(1, ...F.days.map((d) => d.n));
  const withFail = F.byModel.filter((m) => m.fail > 0);
  return (
    <div className="flex flex-col gap-3" data-testid="hvir-fails">
      <Partial shown={rows.length} total={total} />
      <div className={`${card} p-3`}>
        <b className="text-fs-13 text-[#1F3864]">Fails by model and test</b>
        <span className="ml-2 text-fs-12 text-slate-500">models with a fail first · the darker the cell, the more fails of that test</span>
        <div className="mt-2 overflow-auto" style={{ maxHeight: 420 }}>
          <table className="w-full border-collapse text-fs-13" aria-label="Fails by model and test">
            <thead><tr>{['Model', 'Lines', 'Tests', 'Fail', 'Fail %', ...HVIR_TESTS.map(([, n]) => n), 'Last fail'].map((h) => <th key={h} className={th} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>
            <tbody>
              {F.byModel.map((m) => { const mx = Math.max(1, ...Object.values(m.by)); return (
                <tr key={m.model} className="border-b border-slate-100">
                  <td className={`${td} font-semibold`}>{m.model}</td><td className={td}>{m.lines.join(', ')}</td><td className={`${td} font-mono`}>{nf(m.n)}</td>
                  <td className={`${td} font-mono font-bold ${m.fail ? 'text-red-700' : 'text-slate-400'}`}>{nf(m.fail)}</td>
                  <td className={`${td} font-mono ${m.pct >= 5 ? 'font-bold text-red-700' : ''}`}>{nf(m.pct, 1)}%</td>
                  {HVIR_TESTS.map(([k]) => <td key={k} className={`${td} text-center font-mono`} style={m.by[k] ? { background: `rgba(220,38,38,${0.12 + 0.5 * (m.by[k] / mx)})`, color: '#7F1D1D', fontWeight: 700 } : { color: '#94A3B8' }}>{m.by[k] || '·'}</td>)}
                  <td className={`${td} font-mono`}>{m.lastFail ? dm(m.lastFail) : '—'}</td>
                </tr>); })}
              {!F.byModel.length && <tr><td colSpan={11} className="px-3 py-3 text-slate-500">No test in these filters.</td></tr>}
            </tbody>
          </table>
        </div>
        {withFail.length === 0 && F.byModel.length > 0 && <p className="mt-2 text-fs-12 font-bold text-emerald-700">No fail in these filters.</p>}
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        <div className={`${card} p-3`}>
          <b className="text-fs-13 text-[#1F3864]">Fail readings against the passes</b>
          <span className="ml-2 text-fs-12 text-slate-500">where a failing reading stands next to the range of the passing ones</span>
          <div className="mt-2 flex flex-col gap-2">
            {F.readings.map((r) => (
              <div key={r.k} className="rounded-lg border border-slate-200">
                <button type="button" className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-fs-13 hover:bg-slate-50" aria-expanded={open === r.k} onClick={() => setOpen(open === r.k ? '' : r.k)}>
                  <b className="w-36 shrink-0">{r.name}</b>
                  <span className="text-fs-12 text-slate-600">pass {r.passN ? <>range <b className="font-mono">{nf(r.passMin, 3)} – {nf(r.passMax, 3)}</b> · average <b className="font-mono">{nf(r.passAvg, 3)}</b></> : '—'}</span>
                  <span className={`ml-auto rounded px-2 py-0.5 text-fs-12 font-extrabold ${r.fails.length ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-500'}`}>{r.fails.length} fail</span>
                </button>
                {open === r.k && r.fails.length > 0 && (
                  <div className="overflow-auto border-t border-slate-100" style={{ maxHeight: 224 }}>
                    <table className="w-full text-fs-12"><thead><tr className="text-left text-slate-500"><th className="px-2">Time</th><th>Line</th><th>Model</th><th>Reading</th><th>vs pass</th></tr></thead>
                      <tbody>{r.fails.slice(0, 300).map((x, i) => { const side = x.v == null || r.passMin == null ? '' : x.v > r.passMax ? 'above' : x.v < r.passMin ? 'below' : 'inside'; return (
                        <tr key={i} className="border-t border-slate-100"><td className="px-2 font-mono">{dm(x.at)}</td><td>{x.line}</td><td className="font-semibold">{x.model}</td><td className="font-mono font-bold text-red-700">{x.raw || '—'}</td>
                          <td className={side === 'inside' ? 'text-slate-500' : 'font-bold text-red-700'}>{side ? `${side} the pass range` : '—'}</td></tr>); })}</tbody></table>
                  </div>)}
              </div>))}
          </div>
        </div>
        <div className={`${card} p-3`}>
          <b className="text-fs-13 text-[#1F3864]">Fail trend by day</b>
          <div className="mt-2 flex h-44 items-end gap-1 overflow-x-auto" aria-label="Fails by day">
            {F.days.map((d) => (
              <div key={d.day} className="flex flex-col items-center" style={{ minWidth: 26, flex: 1, maxWidth: 48 }} title={`${ddt(d.day)}: ${d.n} tests, ${d.fail} fail (${nf(d.n ? (d.fail / d.n) * 100 : 0, 1)}%)`}>
                <span className="text-[10px] font-bold text-red-700">{d.fail ? `${nf((d.fail / d.n) * 100, 1)}%` : ''}</span>
                <div className="flex w-full flex-col justify-end" style={{ height: 120 }}>
                  <div className="w-full rounded-t-sm bg-red-500" style={{ height: `${(d.fail / maxD) * 120}px` }} />
                  <div className="w-full bg-emerald-500" style={{ height: `${((d.n - d.fail) / maxD) * 120}px` }} />
                </div>
                <span className="mt-0.5 text-[10px] text-slate-500">{d.day.slice(8, 10)}-{d.day.slice(5, 7)}</span>
              </div>))}
            {!F.days.length && <span className="text-fs-12 text-slate-500">No test.</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Live screen (TV) ───────────────────────── */
export function HvirLiveScreen() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [full, setFull] = useState(false);
  const [tick, setTick] = useState(0);
  const box = useRef(null);
  const load = useCallback(async () => {
    try {
      const t = serverToday();
      const j = await hvirFetch(api, { from: t, to: t, limit: 5000 });
      if (j?.ok) { setD(j); setErr(''); } else setErr(j?.error || 'No answer');
    } catch (e) { setErr(String(e.message || e)); }
  }, []);
  useEffect(() => { load(); const t = setInterval(() => { load(); setTick((x) => x + 1); }, 15000); return () => clearInterval(t); }, [load]);
  useEffect(() => { const f = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  const ci = useMemo(() => Object.fromEntries((d?.cols || []).map((c, i) => [c, i])), [d]);
  const L = useMemo(() => hvirLive(testsOf(d?.rows || [], ci), nowSecOf()), [d, ci, tick]);   // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = () => { try { if (document.fullscreenElement) document.exitFullscreen(); else box.current?.requestFullscreen?.(); } catch { /* not allowed */ } };
  const now = serverNow();
  return (
    <div ref={box} className="flex flex-col gap-3 rounded-xl hvl-bg p-4 text-white" style={full ? { minHeight: '100vh', overflow: 'auto' } : undefined} data-testid="hvir-live">
      <style>{'.hvl-bg{background:#0B1730;color:#fff}.hvl-card{background:#12244A}.hvl-s1{color:#E0F2FE}.hvl-s2{color:#BAE6FD}.hvl-s3{color:#7DD3FC}.hvl-g{color:#6EE7B7}.hvl-r{color:#FCA5A5}'}</style>
      <div className="flex items-center gap-3">
        <b className="text-fs-24 tracking-wide">HVIR · LIVE</b>
        <span className="font-mono text-fs-17 hvl-s2">{`${String(now.getDate()).padStart(2, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${now.getFullYear()}`} {now.toLocaleTimeString('en-IN', { hour12: false })}</span>
        <span className="text-fs-12 hvl-s3">today · reads every 15 s</span>
        <button type="button" onClick={toggle} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-fs-13 font-bold hvl-s1" style={{ borderColor: 'rgba(125,211,252,.4)' }} data-testid="hvir-live-full">
          {full ? <Minimize2 size={15} aria-hidden /> : <Maximize2 size={15} aria-hidden />} {full ? 'Exit full screen' : 'Full screen (TV)'}</button>
      </div>
      {err && <div className="rounded-md px-3 py-2 text-fs-13" style={{ background: 'rgba(245,158,11,.2)', color: '#FEF3C7' }} role="alert">{err}</div>}
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.max(1, Math.min(4, L.length || 1))}, minmax(0, 1fr))` }}>
        {L.map((l) => (
          <div key={l.line} className={`flex flex-col gap-2 rounded-xl border-2 p-4 ${l.alert ? 'animate-pulse border-red-500' : 'hvl-card'}`} style={l.alert ? { background: 'rgba(127,29,29,.6)' } : { borderColor: '#075985' }} data-testid={`hvir-live-line-${l.line}`}>
            <div className="flex items-baseline gap-2"><b className="leading-none" style={{ fontSize: 32 }}>Line {l.line}</b>
              <span className={`ml-auto rounded px-2 py-0.5 text-fs-13 font-bold ${l.agoMin != null && l.agoMin >= 10 ? 'bg-amber-500 text-black' : 'bg-emerald-600'}`}>{l.agoMin == null ? '—' : l.agoMin === 0 ? 'now' : `${l.agoMin} min ago`}</span></div>
            <div className="truncate text-fs-17 hvl-s1" title={l.model}>Model <b className="font-mono text-white">{l.model}</b></div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[['Tests', l.n, 'text-white'], ['Pass', l.pass, 'hvl-g'], ['Fail', l.fail, l.fail ? 'hvl-r' : 'hvl-s3']].map(([k, v, c]) => (
                <div key={k} className="rounded-lg py-2" style={{ background: 'rgba(0,0,0,.25)' }}><div className="text-fs-11 uppercase tracking-wide hvl-s3">{k}</div><div className={`font-mono font-extrabold leading-tight ${c}`} style={{ fontSize: 40 }}>{nf(v)}</div></div>))}
            </div>
            <div className="text-fs-13 hvl-s2">First pass <b className="font-mono text-fs-17 text-white">{l.n ? nf((l.pass / l.n) * 100, 1) : '—'}%</b></div>
            <div className="flex gap-1" aria-label="Last 12 tests">{l.strip.map((s, i) => <span key={i} title={`${hm(s.at)} · ${s.model} · ${s.ok ? 'Pass' : 'FAIL'}`} className={`h-5 flex-1 rounded-sm ${s.ok ? 'bg-emerald-500' : 'bg-red-500'}`} />)}</div>
            <div className="text-fs-12 hvl-s3">Last test <b className="font-mono text-white">{hm(l.last?.at)}</b>{l.lastFail ? <> · last fail <b className="font-mono hvl-r">{hm(l.lastFail.at)}</b> {l.lastFail.fails.length ? `(${l.lastFail.fails.join(', ')})` : ''}</> : ' · no fail today'}</div>
            {l.alert && <div className="rounded-md bg-red-600 px-2 py-1 text-center text-fs-17 font-extrabold" role="alert">FAIL in the last 15 min</div>}
          </div>))}
        {d && !L.length && <div className="rounded-xl border p-6 text-center text-fs-17 hvl-s2" style={{ borderColor: '#075985' }}>No HVIR test today yet.</div>}
        {!d && !err && <div className="p-6 text-center hvl-s2">Reading the HVIR database…</div>}
      </div>
    </div>
  );
}
