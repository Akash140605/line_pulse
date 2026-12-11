import React, { useMemo, useState } from 'react';
import { History, Search, Printer, Bug, Sparkles, Wrench } from 'lucide-react';
import data from '../data/workRecord.json';
import { KINDS, flatten, filterRows, summary, byDay } from '../utils/workRecord';

/*
 * Work record (11-12-2026, plant: "aaj tak jitne bugs aur functionality add / change hui hai uska record bana do,
 * proper admin par, ki maine kya kaam kiya hai"). Every release of Dixon MES since 25-11-2026 (r130): the day, the
 * release number and each change marked Bug fix / New feature / Improvement and its area. Admin only; Print / Save as PDF.
 */
const card = 'rounded-xl border border-slate-200 bg-white shadow-sm';
const TONE = {
  fix: { bg: '#FEE2E2', ink: '#991B1B', Icon: Bug },
  new: { bg: '#DCFCE7', ink: '#166534', Icon: Sparkles },
  change: { bg: '#DBEAFE', ink: '#1E3A8A', Icon: Wrench },
};
const CSS = `
@media print { .wr-noprint { display: none !important; } .wr-day { break-inside: avoid; } }
`;
const fmtDay = (d) => { const [y, m, dd] = String(d).split('-'); return `${dd}-${m}-${y}`; };
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dow = (d) => { const t = new Date(`${d}T12:00:00`); return Number.isNaN(t.getTime()) ? '' : DOW[t.getDay()]; };

export default function WorkRecordPage() {
  const all = useMemo(() => flatten(data), []);
  const areas = useMemo(() => [...new Set(all.map((r) => r.a).filter(Boolean))].sort(), [all]);
  const [kind, setKind] = useState('all');
  const [area, setArea] = useState('all');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const rows = useMemo(() => filterRows(all, { kind, area, q, from, to }), [all, kind, area, q, from, to]);
  const tot = useMemo(() => summary(all), [all]);
  const shown = useMemo(() => summary(rows), [rows]);
  const days = useMemo(() => byDay(rows), [rows]);
  const chip = (on) => `h-8 rounded-full border px-3 text-fs-12 font-bold ${on ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`;
  const tile = (label, v, sub, tone) => (
    <div className={`${card} min-w-[130px] flex-1 p-3`}>
      <div className="text-fs-12 font-bold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-fs-24 font-extrabold" style={{ color: tone || '#1F3864' }}>{v}</div>
      {sub && <div className="text-fs-12 text-slate-500">{sub}</div>}
    </div>
  );

  return (
    <div className="flex flex-col gap-3 p-3" data-testid="work-record">
      <style>{CSS}</style>
      <div className={`${card} flex flex-wrap items-center gap-3 p-3`}>
        <History size={22} className="text-[#1F3864]" />
        <div className="min-w-0">
          <h2 className="text-fs-18 font-extrabold text-[#1F3864]">Work record — what was built and fixed</h2>
          <p className="text-fs-12 text-slate-600">Every release of Dixon MES from {fmtDay(tot.first)} to {fmtDay(tot.last)}: each bug fix, new feature and improvement, day by day. Only the admin sees this page.</p>
        </div>
        <button type="button" className="wr-noprint ml-auto inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700 hover:bg-slate-50" onClick={() => window.print()} title="Print or save as PDF"><Printer size={15} />Print / PDF</button>
      </div>

      <div className="flex flex-wrap gap-2">
        {tile('Changes', tot.changes, `${tot.releases} releases`)}
        {tile('Bug fixes', tot.fix, 'something was wrong and was put right', TONE.fix.ink)}
        {tile('New features', tot.new, 'pages, reports, tools, options', TONE.new.ink)}
        {tile('Improvements', tot.change, 'changes to how things work or look', TONE.change.ink)}
        {tile('Days worked', tot.days, `${fmtDay(tot.first)} → ${fmtDay(tot.last)}`)}
      </div>

      <div className={`wr-noprint ${card} flex flex-wrap items-center gap-2 p-2`}>
        <button type="button" className={chip(kind === 'all')} onClick={() => setKind('all')}>All</button>
        {Object.entries(KINDS).map(([k, l]) => <button key={k} type="button" className={chip(kind === k)} onClick={() => setKind(k)} data-testid={`wr-kind-${k}`}>{l} · {tot[k]}</button>)}
        <select className="h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-semibold" value={area} onChange={(e) => setArea(e.target.value)} aria-label="Area">
          <option value="all">All areas</option>
          {areas.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <input type="date" className="h-8 rounded-md border border-slate-300 px-2 text-fs-13" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
        <span className="text-slate-400">→</span>
        <input type="date" className="h-8 rounded-md border border-slate-300 px-2 text-fs-13" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        <label className="relative ml-auto"><Search size={14} className="absolute left-2 top-2 text-slate-400" />
          <input className="h-8 w-64 rounded-md border border-slate-300 pl-7 pr-2 text-fs-13" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search (e.g. HVIR, target, r380)" aria-label="Search the record" data-testid="wr-search" />
        </label>
        {(kind !== 'all' || area !== 'all' || q || from || to) && <button type="button" className="h-8 rounded-md px-2 text-fs-12 font-bold text-blue-700 hover:underline" onClick={() => { setKind('all'); setArea('all'); setQ(''); setFrom(''); setTo(''); }}>Clear</button>}
        <span className="w-full text-fs-12 text-slate-500">{shown.changes} shown · {shown.fix} fixes · {shown.new} new · {shown.change} improvements · {shown.days} days</span>
      </div>

      {!rows.length && <p className={`${card} p-4 text-fs-13 text-slate-600`}>Nothing matches.</p>}
      {days.map(([day, list]) => (
        <section key={day} className={`wr-day ${card} p-3`}>
          <h3 className="mb-2 flex flex-wrap items-baseline gap-2 border-b border-slate-100 pb-1">
            <span className="text-fs-15 font-extrabold text-[#1F3864]">{fmtDay(day)}</span>
            <span className="text-fs-12 font-semibold text-slate-500">{dow(day)} · {list.length} change{list.length === 1 ? '' : 's'}</span>
          </h3>
          <ul className="flex flex-col gap-1">
            {list.map((r) => {
              const T = TONE[r.k] || TONE.change;
              return (
                <li key={r.id} className="flex items-start gap-2 text-fs-13 leading-snug">
                  <span className="mt-0.5 inline-flex w-[104px] shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-fs-11 font-bold" style={{ background: T.bg, color: T.ink }}><T.Icon size={12} aria-hidden />{KINDS[r.k]}</span>
                  <span className="min-w-0 flex-1 text-slate-800">{r.t}</span>
                  <span className="hidden shrink-0 text-fs-11 font-semibold text-slate-500 sm:inline">{r.a}</span>
                  <span className="w-[88px] shrink-0 text-right font-mono text-fs-11 text-slate-500">{r.rel || ''} {String(r.at).slice(11, 16)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="text-fs-11 text-slate-500">The record starts on {fmtDay(tot.first)} (release r130), when the project's change history began; work before that day is not listed. Times are plant time (IST).</p>
    </div>
  );
}
