import React from 'react';
import useBudgetAtt from '../components/useBudgetAtt';
import BudgetHead from '../components/BudgetHead';
import { AttRevisions } from '../components/AttPeople';

/** Revision history (19-12-2026): the month's uploads of the attendance sheet and what each changed — its own page */
export default function BudgetRevsPage() {
  const D = useBudgetAtt();
  return (
    <div className="flex flex-col gap-3 p-2" data-testid="bdrevs">
      <BudgetHead page="bdrevs" month={D.month} months={D.months} setMonth={D.setMonth} info={D.att?.revs ? `${D.att.revs.length} upload${D.att.revs.length > 1 ? 's' : ''}` : null} />
      {D.loading ? <div className="p-4 text-fs-13 text-slate-500">Reading…</div> : <AttRevisions att={D.att} />}
    </div>
  );
}
