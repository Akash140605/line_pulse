import React, { useMemo, useState } from 'react';
import { Factory } from 'lucide-react';
import { serverToday } from '../utils/serverTime';
import { addDays } from '../utils/mainFilter';
import { useOleData, useOleLines } from './OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { oleRange } from '../utils/ole';
import { maintIdleRows } from '../utils/factorDash';

/**
 * 11-12-2026 (plant: "breakdown jo line pr fill kr rhy hain woh maintenance ke department me aane chahiye, line wise"):
 * the breakdowns / stops the LINES wrote in their Loss entry (idle time) against Maintenance — line-wise, newest first.
 * Read only here: the line keeps writing them in its Loss entry; a ticket for one can be raised above.
 */
const dmy = (s) => (s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : '');
const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')} min` : `${Math.round(m)} min`);
const p2 = (n) => String(n).padStart(2, '0');

export default function MaintLineIdle() {
  const today = serverToday();
  const ALL = useOleLines();
  const [per, setPer] = useState('today');
  const [line, setLine] = useState('all');
  const P = { today: [today, today, 'Today'], yday: [addDays(today, -1), addDays(today, -1), 'Yesterday'], week: [addDays(today, -6), today, 'Last 7 days'], month: [`${today.slice(0, 8)}01`, today, 'This month'] };
  const [start, end] = P[per];
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start, end, ids: ALL });
  const R = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start, end, today, nowMin: D.endMin, ids: ALL }) : null),
    [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, start, end, today, D.endMin, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => (R ? maintIdleRows(R, ALL) : null), [R, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const byLine = useMemo(() => {
    const m = new Map(ALL.map((l) => [String(l), { line: String(l), n: 0, min: 0, reasons: new Map() }]));
    for (const x of rows || []) { const o = m.get(x.line) || { line: x.line, n: 0, min: 0, reasons: new Map() }; o.n += 1; o.min += x.min; o.reasons.set(x.reason, (o.reasons.get(x.reason) || 0) + x.min); m.set(x.line, o); }
    return [...m.values()].map((o) => ({ ...o, top: [...o.reasons.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '' }));
  }, [rows, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = (rows || []).filter((x) => line === 'all' || x.line === line);
  const chip = (on) => `h-8 rounded-md border px-3 text-fs-13 font-bold ${on ? 'border-dixon-navy bg-dixon-navy text-white' : 'border-slate-300 bg-white text-slate-700'}`;
  const th = 'border-b border-slate-300 bg-[#EEF2F8] px-2 py-1.5 text-left text-fs-12 font-extrabold text-[#1F3864]';
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" aria-label="Breakdowns written by the lines" data-testid="mnt-line-idle">
      <div className="flex flex-wrap items-center gap-2">
        <b className="flex items-center gap-1.5 text-fs-16 text-dixon-navy"><Factory size={17} aria-hidden /> Breakdowns written by the lines</b>
        <span className="text-fs-12 text-slate-500">Loss entry / idle time of the lines with department Maintenance</span>
        <span className="ml-auto flex flex-wrap gap-1">{Object.entries(P).map(([k, [, , l]]) => <button key={k} type="button" className={chip(per === k)} aria-pressed={per === k} onClick={() => setPer(k)} data-testid={`mnt-li-${k}`}>{l}</button>)}</span>
      </div>
      {!rows ? <p className="mt-2 text-fs-13 text-slate-500">Reading the lines…</p> : (<>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {byLine.map((o) => (
            <button key={o.line} type="button" onClick={() => setLine(line === o.line ? 'all' : o.line)} aria-pressed={line === o.line} data-testid={`mnt-li-line-${o.line}`}
              className={`rounded-lg border p-2 text-left hover:bg-slate-50 ${line === o.line ? 'border-dixon-navy ring-2 ring-[#1F3864]/20' : 'border-slate-200'}`}>
              <div className="flex items-baseline justify-between"><b className="text-fs-15">Line {o.line}</b><span className={`font-mono text-fs-15 font-extrabold ${o.min ? 'text-red-700' : 'text-emerald-700'}`}>{o.min ? dur(o.min) : '0 min'}</span></div>
              <div className="text-fs-12 text-slate-600">{o.n ? `${o.n} ${o.n === 1 ? 'entry' : 'entries'} · top: ${o.top}` : 'no maintenance stop written'}</div>
            </button>))}
        </div>
        <div className="mt-2 overflow-auto rounded-lg border border-slate-200" style={{ maxHeight: 420 }}>
          <table className="w-full border-collapse text-fs-13" aria-label="Line breakdown entries">
            <thead><tr>{['Date', 'Line', 'Hour', 'Model', 'Breakdown / reason', 'Down', 'Note'].map((h) => <th key={h} className={th} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr></thead>
            <tbody>
              {shown.map((x, i) => (
                <tr key={i} className={`border-b border-slate-100 ${i % 2 ? 'bg-slate-50/60' : ''}`}>
                  <td className="whitespace-nowrap px-2 py-1 font-mono">{dmy(x.date)}</td><td className="px-2 py-1 font-bold">Line {x.line}</td>
                  <td className="whitespace-nowrap px-2 py-1 font-mono">{p2(x.hour)}:00–{p2((x.hour + 1) % 24)}:00</td><td className="px-2 py-1 font-mono text-fs-12">{x.model || '—'}</td>
                  <td className="px-2 py-1 font-semibold">{x.reason}</td><td className="whitespace-nowrap px-2 py-1 font-mono font-bold text-red-700">{dur(x.min)}</td><td className="px-2 py-1 text-slate-600">{x.note || '—'}</td>
                </tr>))}
              {!shown.length && <tr><td colSpan={7} className="px-3 py-3 text-slate-500">No maintenance stop written by {line === 'all' ? 'the lines' : `Line ${line}`} in this period.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-fs-11 text-slate-500">Taken from the lines' Loss entry: a stop counts here when its department is Maintenance (written by the line, or worked out from its reason). Click a line to see only its entries.</p>
      </>)}
    </section>
  );
}
