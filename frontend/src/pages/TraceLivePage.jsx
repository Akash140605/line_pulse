import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, BellRing, Phone } from 'lucide-react';
import { api, LINE_IDS } from '../api';
import { useAuth } from '../components/AuthGate';
import { MES_LABEL, TEST_LABEL, PART_LABEL } from '../utils/traceUi';

/**
 * Live line (08-12-2026) — one line on one screen, every 5 s: each MES station in the order of the line with today's OK,
 * NG and refused scans, first-pass yield, the units waiting after it and its average time against the CT; the open
 * andon calls with how long they are open, the escalation level reached and who is called next; NG top and last scans.
 */
const pct = (ok, n) => (n ? Math.round((ok * 1000) / n) / 10 : null);
const hm = (t) => String(t || '').slice(11, 16);
const LV_TONE = ['bg-slate-200 text-slate-700', 'bg-amber-200 text-amber-900', 'bg-orange-300 text-orange-950', 'bg-red-600 text-white', 'bg-red-800 text-white'];

export default function TraceLivePage() {
  const me = useAuth();
  const [line, setLine] = useState(() => { try { return Number(localStorage.getItem('ems.trlive') || 2); } catch { return 2; } });
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const read = useCallback(async () => {
    // 08-12-2026 (review): an answer without one of the lists (older server, partial reply) must not blank the page
    try { const r = (await api.traceLive(line)) || {}; setD({ ...r, made: r.made || {}, andon: r.andon || [], ngTop: r.ngTop || [], last: r.last || [], stations: r.stations || [], plan: r.plan || [] }); setErr(''); } catch (x) { setErr(x.message); }
  }, [line]);
  useEffect(() => { setD(null); read(); const t = setInterval(read, 5000); return () => clearInterval(t); }, [read]);
  const stages = useMemo(() => {
    const o = []; for (const s of d?.stations || []) { const k = `${s.zone}|${s.stage}`; let g = o.find((x) => x.k === k); if (!g) { g = { k, zone: s.zone, stage: s.stage, st: [] }; o.push(g); } g.st.push(s); }
    return o;
  }, [d]);
  const act = async (a, step) => { try { await api.traceDo({ line, station: a.station, do: 'andon', step, id: a.id }); read(); } catch (x) { setErr(x.message); } };
  const planTot = (d?.plan || []).reduce((s, p) => s + (p.plan || 0), 0);

  return (
    <div className="flex flex-col gap-3" role="region" aria-label="Live line">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 flex items-center gap-2 text-fs-20 font-extrabold text-dixon-navy"><Activity size={20} aria-hidden /> Live line · traceability</h1>
        {LINE_IDS.map((l) => <button key={l} type="button" onClick={() => { setLine(Number(l)); try { localStorage.setItem('ems.trlive', l); } catch { /* ignore */ } }} className={`h-9 rounded-md border px-3 text-fs-13 font-bold ${Number(l) === line ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white'}`}>Line {l}</button>)}
        {d && <span className="ml-auto text-fs-13 font-semibold text-slate-600">updated {hm(d.now)}:{String(d.now).slice(17, 19)} · every 5 s</span>}
      </div>
      {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-800">{err}</p>}
      {!d ? <p className="text-slate-600">Reading Line {line}…</p> : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {[['Plan today', planTot || '—'], ['CP barcode', d.made.CP || 0], ['CT QR', d.made.CT || 0], ['Base QR', d.made.BASE || 0], ['Tub QR', d.made.TUB || 0], ['Machines born', d.made.MAIN || 0], ['FG packed', d.fg], ['In rework now', d.inRework]].map(([l, v]) => (
              <div key={l} className="rounded-lg border border-slate-200 bg-white px-3 py-2"><div className="text-fs-12 font-bold text-slate-500">{l}</div><div className="text-fs-22 font-extrabold text-slate-900">{v}</div></div>
            ))}
          </div>

          <section className={`rounded-xl border-2 p-3 ${d.andon.length ? 'border-red-400 bg-red-50' : 'border-slate-200 bg-white'}`}>
            <h2 className="mb-2 flex items-center gap-2 text-fs-16 font-extrabold text-slate-800"><BellRing size={17} aria-hidden /> Open calls ({d.andon.length}) · escalation</h2>
            {!d.andon.length && <p className="text-fs-14 text-slate-600">No open call on Line {line}.</p>}
            <div className="grid gap-2 lg:grid-cols-2">
              {d.andon.map((a) => (
                <div key={a.id} className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-fs-12 font-extrabold ${LV_TONE[Math.min(4, a.esc?.level || 0)]}`}>Level {a.esc?.level || 0}</span>
                    <b className="text-fs-15">{a.type}</b><span className="font-semibold text-slate-700">{a.station}</span>
                    <span className="text-fs-13 text-slate-600">open {a.esc?.mins ?? 0} min (since {hm(a.opened_at)}){a.auto ? ' · automatic' : ` · by ${a.opened_by || '—'}`}</span>
                    {a.ack_at && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-fs-12 font-bold text-emerald-800">taken {hm(a.ack_at)} {a.ack_by}</span>}
                  </div>
                  {a.note && <p className="mt-1 text-fs-13 text-slate-700">{a.note}</p>}
                  <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-fs-13">
                    {(a.esc?.notify || []).map((n) => <li key={n.level}><b>L{n.level}</b> {n.name}{n.role ? ` · ${n.role}` : ''}{n.phone ? <span className="ml-1 font-mono"><Phone size={12} className="inline" aria-hidden /> {n.phone}</span> : ''}</li>)}
                  </ul>
                  {a.esc?.next && <p className="text-fs-12 font-semibold text-red-700">Level {a.esc.next.level} ({a.esc.next.name}) in {a.esc.next.inMin} min</p>}
                  {(me?.role === 'admin' || (me?.pages || []).includes('trlive') || (me?.pages || []).includes('station')) && (
                    <div className="mt-2 flex gap-2">
                      {!a.ack_at && <button type="button" onClick={() => act(a, 'ack')} className="h-9 rounded-md bg-slate-700 px-3 text-fs-13 font-bold text-white">Taken</button>}
                      <button type="button" onClick={() => act(a, 'close')} className="h-9 rounded-md bg-emerald-600 px-3 text-fs-13 font-bold text-white">Solved</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="flex flex-col gap-2">
            {stages.map((g) => (
              <div key={g.k} className="rounded-xl border border-slate-200 bg-white p-2">
                <h3 className="px-1 text-fs-13 font-extrabold text-slate-600">{g.stage}</h3>
                <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  {g.st.map((s) => {
                    const fp = s.fpy ? pct(s.fpy.ok, s.fpy.n) : null; const slow = s.avgSec != null && s.ct > 0 && s.avgSec > s.ct * 1.1;
                    const idle = s.today.last ? (new Date(d.now.replace(' ', 'T')) - new Date(s.today.last.replace(' ', 'T'))) / 60000 : null;
                    return (
                      <div key={s.code} className={`rounded-lg border p-2 ${s.today.ng ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-slate-50'}`}>
                        <div className="flex items-baseline justify-between gap-1"><b className="text-fs-14 text-dixon-navy">{s.code}</b><span className="text-fs-11 text-slate-500">{MES_LABEL[s.mes]}</span></div>
                        <div className="truncate text-fs-12 text-slate-600" title={s.task}>{s.test ? TEST_LABEL[s.test] : s.part ? PART_LABEL[s.part] || s.part : s.gen ? `${s.gen} QR` : s.task}</div>
                        <div className="mt-1 flex flex-wrap gap-x-2 text-fs-13"><span className="font-bold text-emerald-700">OK {s.today.ok}</span><span className={`font-bold ${s.today.ng ? 'text-red-700' : 'text-slate-400'}`}>NG {s.today.ng}</span><span className={`font-bold ${s.today.refused ? 'text-amber-700' : 'text-slate-400'}`}>Ref {s.today.refused}</span></div>
                        <div className="flex flex-wrap gap-x-2 text-fs-12 text-slate-600">
                          {fp != null && <span>FPY {fp}%</span>}{s.wip > 0 && <span>WIP {s.wip}</span>}
                          {s.avgSec != null && <span className={slow ? 'font-bold text-red-700' : ''}>{s.avgSec}s / {s.ct}s</span>}
                          {idle != null && <span className={idle > 10 ? 'font-bold text-amber-700' : ''}>last {hm(s.today.last)}</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>

          <div className="grid gap-3 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-3">
              <h3 className="mb-2 text-fs-15 font-extrabold text-slate-800">Top NG today</h3>
              {!d.ngTop.length ? <p className="text-fs-14 text-slate-600">No NG today.</p> : (
                <table className="w-full text-fs-13"><thead><tr className="text-left text-slate-500"><th className="py-1">Defect</th><th>Station</th><th className="text-right">Qty</th></tr></thead>
                  <tbody>{d.ngTop.map((n, i) => <tr key={i} className="border-t border-slate-100"><td className="py-1 font-semibold">{n.defect}</td><td>{n.station}</td><td className="text-right font-bold">{n.n}</td></tr>)}</tbody></table>
              )}
            </section>
            <section className="rounded-xl border border-slate-200 bg-white p-3">
              <h3 className="mb-2 text-fs-15 font-extrabold text-slate-800">Last scans</h3>
              <ul className="flex flex-col gap-0.5 text-fs-13">
                {d.last.map((e, i) => <li key={i} className="flex gap-2"><span className="font-mono text-slate-500">{String(e.at).slice(11, 19)}</span><span className="w-24 shrink-0 font-semibold">{e.station}</span><span className={`w-16 shrink-0 font-bold ${e.result === 'OK' ? 'text-emerald-700' : 'text-red-700'}`}>{e.result}</span><span className="min-w-0 truncate font-mono">{e.serial}</span></li>)}
                {!d.last.length && <li className="text-slate-500">No scan yet on Line {line}.</li>}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
