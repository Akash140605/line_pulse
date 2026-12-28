import React from 'react';
import { BarChart3, Boxes, History, IndianRupee, LayoutDashboard, Upload, Users, Clock3, CalendarDays, ClipboardList, Wallet } from 'lucide-react';
import { monthLabel } from '../utils/budget';
import { dmy } from '../utils/fmt';
import { openPage, monthEnd } from './useBudgetAtt';
import { serverToday } from '../utils/serverTime';
import { addDays } from '../utils/mainFilter';
import { BD_ORDER } from '../utils/uiSettings';
import { useAuth } from './AuthGate';
import DateInput from './DateInput';

/**
 * The head of the budget pages (19-12-2026, plant: "tabs or bada do"): big tabs to move between the budget pages — Dashboard,
 * Budget vs actual, People & punches, Revision history — the month (the same on every budget page) and the sheet upload.
 */
const NAVY = '#1F3864';
/** the tabs = the pages of the menu folder Budget, the same names in the same order (utils/uiSettings BD_ORDER) */
const TAB = {
  bdentry: ['Attendance & people', CalendarDays], bddash: ['Budget dashboard', LayoutDashboard], bdlive: ['Budget vs actual', IndianRupee], bdmis: ['MIS', ClipboardList], bdpeople: ['People & punches', Users],
  bdrevs: ['Revision history', History], budget: ['Budget plan', Wallet], bdmodel: ['Model cost', Boxes], bdrules: ['Shift & wage rules', Clock3],
};
/** 26-12-2026: the standard look of the budget pages — every table head navy, a second head row one step lighter, Sundays darker grey-blue */
const PG = `.lp-main:is(${BD_ORDER.map((x) => `[data-page="${x}"]`).join(',')})`;
const CSS = `${PG} table thead th:not(:has(input:not([type=checkbox]))){background:#1F3864!important;color:#fff!important;font-size:12px;font-weight:700;border-color:rgba(255,255,255,.22)!important}
${PG} table thead tr:nth-child(2) th:not(:has(input)){background:#2F5597!important}
${PG} table thead th[data-off]{background:#64748B!important}
${PG} table tbody td{vertical-align:middle}`;

/** 26-12-2026: from – to inside the month, with the quick ones; setRange(null) = the whole month */
function RangePick({ month, range, setRange, last }) {
  const a = `${month}-01`, b = monthEnd(month), today = serverToday();
  const end = [last || b, b, today >= a ? today : b].sort()[0];   // the last day that can have figures
  const from = range?.from || a, to = range?.to || end;
  const put = (f, t) => f && t && setRange({ from: f, to: t });
  const back = (n) => { const f = addDays(end, 1 - n); return [f < a ? a : f, end]; };
  const quick = [['Full month', null], ['Last day', back(1)], ['Last 7 days', back(7)], ['1–15', [a, `${month}-15`]], [`16–${b.slice(8)}`, [`${month}-16`, b]]];
  return (
    <span className="flex flex-wrap items-center gap-1.5" data-testid="bd-range">
      {quick.map(([l, r]) => { const on = r ? range?.from === r[0] && range?.to === r[1] : !range; return <button key={l} type="button" aria-pressed={on} onClick={() => setRange(r ? { from: r[0], to: r[1] } : null)} className="h-9 rounded-md px-2.5 text-fs-12 font-bold" style={on ? { background: NAVY, color: '#fff', border: `1px solid ${NAVY}` } : { background: '#fff', color: '#334155', border: '1px solid #CBD5E1' }}>{l}</button>; })}
      <label className="inline-flex items-center gap-1 text-fs-12 font-bold text-slate-500">From <DateInput value={from} min={a} max={b} onChange={(v) => { if (v >= a && v <= b) put(v, v > to ? v : to); }} label="From" testid="bd-from" /></label>
      <label className="inline-flex items-center gap-1 text-fs-12 font-bold text-slate-500">To <DateInput value={to} min={a} max={b} onChange={(v) => { if (v >= a && v <= b) put(v < from ? v : from, v); }} label="To" testid="bd-to" /></label>
    </span>);
}

/** 28-12-2026: the days left out of the comparison because their sheet has no OUT punches yet */
export function PartialNote({ days, here = false }) {
  if (!days?.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 text-amber-900" data-testid="bd-partial">
      <span><b>{days.map((x) => dmy(x.date)).join(', ')} is not counted yet</b> — the sheet has no OUT punch for {days.map((x) => Math.round(x.mis)).join(' / ')} of the {days.map((x) => Math.round(x.p)).join(' / ')} people who came, so no OT. {here ? 'Upload the full sheet of that day.' : 'It comes in when the full sheet of that day is uploaded.'}</span>
      {!here && <button type="button" onClick={() => openPage('bdentry')} className="font-bold underline" style={{ color: NAVY }}>Upload it</button>}
    </div>);
}

export default function BudgetHead({ page, month, months, setMonth, extra = null, info = null, range = null, setRange = null, last = null }) {
  const me = useAuth() || {}; const mayPlan = me.role === 'admin' || (me.pages || []).includes('budget');
  const tabs = BD_ORDER.filter((id) => id !== 'budget' || mayPlan || page === 'budget').map((id) => [id, ...TAB[id]]);
  const bar = month || info || extra || setRange || setMonth;
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm" data-testid="budget-head">
      <style>{CSS}</style>
      {/* 26-12-2026 phones: six tabs in a 390 px row were one letter each ("D… B… P…") — a sideways row of whole names there (lp-bdtabs) */}
      <div className="lp-bdtabs grid gap-1.5" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }} role="tablist" aria-label="Budget pages">
        {tabs.map(([id, label, Icon]) => {
          const on = page === id;
          return (
            <button key={id} type="button" role="tab" aria-selected={on} onClick={() => !on && openPage(id)} data-testid={`bdtab-${id}`}
              className="flex h-12 items-center justify-center gap-1.5 rounded-lg px-1.5 text-fs-13 font-extrabold"
              style={on ? { background: 'linear-gradient(120deg,#0B2545,#1F4E8C)', color: '#fff', boxShadow: '0 2px 6px rgba(11,37,69,.25)' } : { background: '#F1F5FA', color: NAVY, border: '1px solid #DCE3EC' }}>
              <Icon size={17} aria-hidden style={{ flexShrink: 0 }} /> <span style={{ lineHeight: 1.1 }}>{label}</span>
            </button>);
        })}
      </div>
      {bar && <div className="flex flex-wrap items-center gap-2 px-1">
        <BarChart3 size={16} style={{ color: NAVY }} aria-hidden />
        {month && <b className="text-fs-14" style={{ color: NAVY }}>{monthLabel(month)}</b>}
        {info && <span className="text-fs-12 text-slate-600">{info}</span>}
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {extra}
          {setRange && month && <RangePick month={month} range={range} setRange={setRange} last={last} />}
          {setMonth && <button type="button" onClick={() => openPage('bdentry')} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold" style={{ color: NAVY }}><Upload size={14} /> Upload sheet</button>}
          {setMonth && <select value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13 font-bold" aria-label="Month">{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>}
        </span>
      </div>}
    </section>
  );
}
