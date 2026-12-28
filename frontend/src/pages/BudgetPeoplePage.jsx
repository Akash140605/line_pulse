import React from 'react';
import useBudgetAtt, { openPage } from '../components/useBudgetAtt';
import BudgetHead, { PartialNote } from '../components/BudgetHead';
import { AttPeople } from '../components/AttPeople';

/** People & punches (19-12-2026): every budget department with its people and their punches — its own page in the Budget menu */
export default function BudgetPeoplePage() {
  const D = useBudgetAtt({ ranged: true });
  return (
    <div className="flex flex-col gap-3 p-2" data-testid="bdpeople">
      <BudgetHead page="bdpeople" month={D.month} months={D.months} setMonth={D.setMonth} range={D.range} setRange={D.setRange} last={D.lastDay} info={D.att ? `${D.att.file || 'sheet'} · ${D.att.people} people` : null} />
      <PartialNote days={D.partial} />
      {D.loading ? <div className="p-4 text-fs-13 text-slate-500">Reading…</div>
        : !D.R ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-fs-14 text-amber-900">No attendance sheet for this month yet. <button type="button" onClick={() => openPage('bdentry')} className="ml-2 rounded-md px-3 py-1.5 font-bold text-white" style={{ background: '#1F3864' }}>Upload it</button></div>
          : !D.R.daily.length ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-fs-14 text-amber-900">No attendance in these days. <button type="button" onClick={() => D.setRange(null)} className="ml-2 rounded-md px-3 py-1.5 font-bold text-white" style={{ background: '#1F3864' }}>Full month</button></div>
          : <AttPeople month={D.month} draftPersons={D.persons} R={D.R} plan={D.plan} />}
    </div>
  );
}
