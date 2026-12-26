import React from 'react';
import { BarChart3, Boxes, History, IndianRupee, LayoutDashboard, Upload, Users, Clock3, CalendarDays } from 'lucide-react';
import { monthLabel } from '../utils/budget';
import { openPage } from './useBudgetAtt';

/**
 * The head of the budget pages (19-12-2026, plant: "tabs or bada do"): big tabs to move between the budget pages — Dashboard,
 * Budget vs actual, People & punches, Revision history — the month (the same on every budget page) and the sheet upload.
 */
const NAVY = '#1F3864';
export const BUDGET_TABS = [
  ['bdentry', 'Attendance', CalendarDays],   // 26-12-2026: the flow starts here — upload the sheet, people, transfers
  ['bddash', 'Dashboard', LayoutDashboard],
  ['bdlive', 'Budget vs actual', IndianRupee],
  ['bdpeople', 'People & punches', Users],
  ['bdrevs', 'Revision history', History],
  ['bdmodel', 'Model cost', Boxes],
  ['bdrules', 'Shift & wage rules', Clock3],   // 21-12-2026: shift master (Zeustech), how punches become P-P / ½ / OT, HR wages   // 19-12-2026: model-wise cost by the line's ₹ an hour and the master cycle time
];

export default function BudgetHead({ page, month, months, setMonth, extra = null, info = null }) {
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm" data-testid="budget-head">
      {/* 26-12-2026 phones: six tabs in a 390 px row were one letter each ("D… B… P…") — a sideways row of whole names there (lp-bdtabs) */}
      <div className="lp-bdtabs grid gap-1.5" style={{ gridTemplateColumns: `repeat(${BUDGET_TABS.length}, minmax(0, 1fr))` }} role="tablist" aria-label="Budget pages">
        {BUDGET_TABS.map(([id, label, Icon]) => {
          const on = page === id;
          return (
            <button key={id} type="button" role="tab" aria-selected={on} onClick={() => !on && openPage(id)} data-testid={`bdtab-${id}`}
              className="flex h-12 items-center justify-center gap-2 rounded-lg px-2 text-fs-15 font-extrabold"
              style={on ? { background: 'linear-gradient(120deg,#0B2545,#1F4E8C)', color: '#fff', boxShadow: '0 2px 6px rgba(11,37,69,.25)' } : { background: '#F1F5FA', color: NAVY, border: '1px solid #DCE3EC' }}>
              <Icon size={18} aria-hidden /> <span className="truncate">{label}</span>
            </button>);
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 px-1">
        <BarChart3 size={16} style={{ color: NAVY }} aria-hidden />
        {month && <b className="text-fs-14" style={{ color: NAVY }}>{monthLabel(month)}</b>}
        {info && <span className="text-fs-12 text-slate-600">{info}</span>}
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {extra}
          {setMonth && <button type="button" onClick={() => openPage('bdentry')} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-fs-13 font-bold" style={{ color: NAVY }}><Upload size={14} /> Upload sheet</button>}
          {setMonth && <select value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13 font-bold" aria-label="Month">{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>}
        </span>
      </div>
    </section>
  );
}
