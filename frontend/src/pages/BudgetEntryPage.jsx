import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { BUDGET_SEED } from '../utils/budget';
import BudgetHead from '../components/BudgetHead';
import DeptPeople from '../components/DeptPeople';
import DeptDaily from '../components/DeptDaily';

/**
 * Attendance & people (page id bdentry; "Manpower entry" until 26-12-2026 — plant: "yeh hata do, entry is ka kaam nahi hai; ek
 * jagah se complete attendance sheet, department apne users dekhega, transfer"). The admin / budget login: the attendance
 * register (the one place the sheet is uploaded), the people, transfers, which login looks after which department, OT & cost.
 * A department login: only its own people, day by day (components/DeptDaily). The server says which one (budget.php ?my=1).
 */
export default function BudgetEntryPage() {
  const [my, setMy] = useState(null); const [depts, setDepts] = useState(null); const [err, setErr] = useState('');
  const [people, setPeople] = useState({}); const [log, setLog] = useState([]);
  const readPeople = () => api.budgetPeople().then((j) => { setPeople(j?.people || {}); setLog(j?.log || []); }).catch((e) => setErr(`People not read: ${e.message}`));
  useEffect(() => {
    api.budgetMy().then((m) => {
      setMy(m); if (m.mgr) readPeople();
      if (m.mgr || m.depts?.length) api.budgetDepts(serverToday().slice(0, 7)).then((j) => setDepts(j?.depts?.length ? j.depts : BUDGET_SEED.depts.map((d) => ({ id: d.id, name: d.name, plant: d.plant, cats: d.cols.map((c) => c.label), qty: d.cols.map((c) => Number(c.qty) || 0) })))).catch((e) => setErr(`Departments not read: ${e.message}`));
    }).catch((e) => setErr(e.message));
  }, []);
  if (err && !(my && depts)) return <div className="m-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</div>;
  if (my && !my.mgr && !my.depts?.length) return <div className="m-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-fs-14 text-amber-900" data-testid="bde-none"><b>No department is given to this login yet.</b><div className="mt-1 text-fs-13">The admin gives it in Attendance & people → Users & departments.</div></div>;
  if (!my || !depts) return <div className="p-4 text-fs-13 text-slate-500">Loading…</div>;
  if (!my.mgr) return <DeptDaily mine={my.depts} depts={depts} />;
  return <div className="flex flex-col gap-3 p-2" data-testid="bdentry"><BudgetHead page="bdentry" />{err && <div className="mb-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</div>}
    <DeptPeople depts={depts} people={people} setPeople={setPeople} log={log} setLog={setLog} admin={!!my.admin} readPeople={readPeople} /></div>;
}
