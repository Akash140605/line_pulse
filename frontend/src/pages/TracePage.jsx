import React, { useEffect, useRef, useState } from 'react';
import { Search, FileCode2, Printer } from 'lucide-react';
import { api } from '../api';
import { printLabels, STATUS_TONE, TEST_LABEL, PART_LABEL } from '../utils/traceUi';

/**
 * Traceability search (08-12-2026) — any QR (Tub, Base, CT, CP, machine, FG serial, BEE label or a child part QR) →
 * the machine and its four sub-assemblies, every part scanned, every test (first result and attempts), every NG and
 * its rework, and the full history station by station with the operator and the time.
 */
const KIND_ORDER = ['MAIN', 'TUB', 'BASE', 'CT', 'CP'];
const KIND_NAME = { MAIN: 'Machine', TUB: 'Tub', BASE: 'Base', CT: 'Control table', CP: 'Control panel' };
const dt = (t) => (t ? `${t.slice(8, 10)}-${t.slice(5, 7)}-${t.slice(0, 4)} ${t.slice(11, 19)}` : '—');
const evText = (e) => {
  const i = e.info || {};
  if (e.kind === 'PART') return `${PART_LABEL[i.part] || i.part} ${i.qr}${i.checked === false ? ' (no rule — not checked)' : ''}`;
  if (e.kind === 'TEST') return `${TEST_LABEL[i.test] || i.test}${i.defect ? ` · ${i.defect.name}${i.defect.dept ? ` · ${i.defect.dept}` : ''}` : ''}${i.values ? ` · ${Object.entries(i.values).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''}`;
  if (e.kind === 'MARRY') return Object.entries(i).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(' + ');
  if (e.kind === 'ROUTE') return i.why ? `to rework: ${i.why.join(', ')}` : 'goes on';
  if (e.kind === 'SWAP') return `${i.kind} changed: ${i.old || '—'} → ${i.new}`;
  if (e.kind === 'REWORK_OUT') return i.action || '';
  if (e.kind === 'LABEL') return `FG ${i.fg} · BEE ${i.bee}`;
  if (e.kind === 'PACK') return `MRP ${i.mrp ?? '—'}${i.carton ? ` · carton ${i.carton}` : ''}`;
  if (e.result === 'REFUSED') return i.msg || i.why || '';
  if (e.kind === 'GENERATE') return i.model || '';
  return '';
};

export default function TracePage() {
  const [q, setQ] = useState(() => { try { return new URLSearchParams(window.location.search).get('serial') || ''; } catch { return ''; } });
  const [r, setR] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [xml, setXml] = useState('');
  const inp = useRef(null);
  const find = async (code = q) => {
    const c = String(code || '').trim().toUpperCase();
    if (!c) return;
    setBusy(true); setErr(''); setXml('');
    try { const j = await api.traceSearch(c); setR(j.found ? j.r : false); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  useEffect(() => { if (q) find(q); inp.current?.focus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const m = r?.machine; const units = r ? [...r.units].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)) : [];
  const res = r ? Object.values(r.results.reduce((o, x) => ({ ...o, [`${x.serial}|${x.station}`]: x }), {})) : [];

  return (
    <div className="flex flex-col gap-3" role="region" aria-label="Traceability search">
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); find(); }}>
        <input ref={inp} value={q} onChange={(e) => setQ(e.target.value.toUpperCase())} aria-label="QR or serial" placeholder="Scan or type any QR: Tub, Base, CT, CP, machine, FG serial, BEE label, part QR"
          className="h-12 min-w-[280px] flex-1 rounded-lg border-2 border-blue-500 px-3 font-mono text-fs-16 font-bold" />
        <button type="submit" disabled={busy} className="inline-flex h-12 items-center gap-2 rounded-lg bg-dixon-navy px-5 font-bold text-white"><Search size={18} aria-hidden /> {busy ? 'Searching…' : 'Search'}</button>
      </form>
      {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-800">{err}</p>}
      {r === false && <p className="rounded-lg bg-amber-50 px-3 py-3 font-semibold text-amber-900">{q} is not known to traceability.</p>}
      {r && (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-fs-20 font-extrabold text-dixon-navy">{m ? `Machine ${m.serial}` : `${KIND_NAME[r.unit.kind]} ${r.unit.serial}`}</h2>
              <span className={`rounded-full px-2.5 py-0.5 text-fs-12 font-bold ${STATUS_TONE[(m || r.unit).status] || ''}`}>{(m || r.unit).status}</span>
              <span className="text-fs-14 font-semibold text-slate-700">{(m || r.unit).model} · Line {(m || r.unit).line}</span>
              {m?.fg_serial && <span className="text-fs-14 font-bold text-emerald-800">FG {m.fg_serial} · {m.bee}{m.carton ? ` · carton ${m.carton}` : ''}{m.mrp != null ? ` · MRP ₹${Number(m.mrp).toLocaleString('en-IN')}` : ''}</span>}
              {m?.fg_serial && (
                <span className="ml-auto flex gap-2">
                  <button type="button" onClick={async () => { try { setXml(await api.traceXml(m.serial)); } catch (x) { setErr(x.message); } }} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 px-3 text-fs-13 font-bold"><FileCode2 size={15} aria-hidden /> XML</button>
                  <button type="button" onClick={() => printLabels([{ type: 'SILVER', code: m.fg_serial, lines: [m.model, m.code || '', `Line ${m.line}`] }])} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 px-3 text-fs-13 font-bold"><Printer size={15} aria-hidden /> Reprint silver</button>
                </span>
              )}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {units.map((u) => (
                <button key={u.serial} type="button" onClick={() => { setQ(u.serial); find(u.serial); }} className={`rounded-lg border px-3 py-2 text-left ${u.serial === r.unit.serial ? 'border-blue-600 bg-blue-50' : 'border-slate-200 bg-slate-50 hover:bg-white'}`}>
                  <span className="block text-fs-12 font-bold text-slate-500">{KIND_NAME[u.kind]}</span>
                  <span className="block font-mono text-fs-14 font-bold text-slate-900">{u.serial}</span>
                  <span className="block text-fs-12 text-slate-600">born {dt(u.born_at)} at {u.born_station}{u.kind !== 'MAIN' ? ` · QC ${u.qc}` : ''}</span>
                </button>
              ))}
            </div>
            {xml && <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-fs-12 text-emerald-200">{xml}</pre>}
          </section>

          <div className="grid gap-3 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-3">
              <h3 className="mb-2 text-fs-15 font-extrabold text-slate-800">Child parts ({r.parts.length})</h3>
              <table className="w-full text-fs-13"><thead><tr className="text-left text-slate-500"><th className="py-1">Part</th><th>QR</th><th>Unit</th><th>Station</th><th>Time</th></tr></thead>
                <tbody>{r.parts.map((p) => <tr key={p.part_qr} className="border-t border-slate-100"><td className="py-1 font-semibold">{PART_LABEL[p.part] || p.part}{p.ruled ? '' : ' *'}</td><td className="font-mono">{p.part_qr}</td><td className="font-mono text-fs-12">{p.serial}</td><td>{p.station}</td><td>{dt(p.at)}</td></tr>)}</tbody></table>
              {r.parts.some((p) => !p.ruled) && <p className="mt-1 text-fs-12 text-slate-500">* no part rule for the model — accepted unchecked</p>}
            </section>
            <section className="rounded-xl border border-slate-200 bg-white p-3">
              <h3 className="mb-2 text-fs-15 font-extrabold text-slate-800">Station results</h3>
              <table className="w-full text-fs-13"><thead><tr className="text-left text-slate-500"><th className="py-1">Station</th><th>First</th><th>Now</th><th className="text-right">Attempts</th><th>Time</th></tr></thead>
                <tbody>{res.map((x) => <tr key={`${x.serial}${x.station}`} className="border-t border-slate-100"><td className="py-1 font-semibold">{x.station}</td><td className={x.first_result === 'OK' ? 'text-emerald-700' : 'font-bold text-red-700'}>{x.first_result}</td><td className={x.result === 'OK' ? 'text-emerald-700' : 'font-bold text-amber-700'}>{x.result}</td><td className="text-right">{x.attempts}</td><td>{dt(x.at)}</td></tr>)}</tbody></table>
            </section>
          </div>

          {r.ng.length > 0 && (
            <section className="rounded-xl border border-red-200 bg-white p-3">
              <h3 className="mb-2 text-fs-15 font-extrabold text-red-800">NG and rework ({r.ng.length})</h3>
              <table className="w-full text-fs-13"><thead><tr className="text-left text-slate-500"><th className="py-1">Time</th><th>Station</th><th>Defect</th><th>Dept · type</th><th>Rework</th><th>Closed</th></tr></thead>
                <tbody>{r.ng.map((n) => <tr key={n.id} className="border-t border-slate-100"><td className="py-1">{dt(n.at)}</td><td>{n.station}</td><td className="font-bold">{n.defect}{n.remark ? ` — ${n.remark}` : ''}</td><td>{[n.dept, n.dtype].filter(Boolean).join(' · ') || '—'}</td><td>{n.action || <span className="font-bold text-red-700">open</span>}</td><td>{n.closed_at ? `${dt(n.closed_at)} ${n.result || ''}` : '—'}</td></tr>)}</tbody></table>
            </section>
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-3">
            <h3 className="mb-2 text-fs-15 font-extrabold text-slate-800">History ({r.events.length})</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-fs-13"><thead><tr className="text-left text-slate-500"><th className="py-1">Time</th><th>Station</th><th>Step</th><th>Result</th><th>Unit</th><th>Detail</th><th>Operator</th><th className="text-right">Sec</th></tr></thead>
                <tbody>{r.events.map((e) => (
                  <tr key={e.id} className="border-t border-slate-100 align-top">
                    <td className="py-1 whitespace-nowrap">{dt(e.at)}</td><td className="font-semibold">{e.station}</td><td>{e.kind}</td>
                    <td className={e.result === 'OK' ? 'text-emerald-700' : e.result === 'NG' || e.result === 'REFUSED' ? 'font-bold text-red-700' : 'font-bold text-amber-700'}>{e.result}</td>
                    <td className="font-mono text-fs-12">{e.serial}</td><td>{evText(e)}</td><td>{e.operator}</td>
                    <td className="text-right">{e.in_at && e.in_at < e.at ? Math.round((new Date(e.at.replace(' ', 'T')) - new Date(e.in_at.replace(' ', 'T'))) / 1000) : ''}</td>
                  </tr>))}</tbody></table>
            </div>
          </section>
        </>
      )}
      {!r && r !== false && !err && <p className="text-fs-14 text-slate-600">The whole life of a unit from one scan: which sub-assemblies, which parts, every test, every NG and rework, the labels.</p>}
    </div>
  );
}
