import { useEffect, useState } from 'react';
import { api } from '../api';

/** HR's MIS of a month (26-12-2026): undefined = reading, null = none uploaded yet, { master, month } — month null when only the BASICs are known */
export const misOf = (j) => (j?.master && Object.keys(j.master).length ? { master: j.master, month: j.month || null } : null);
export default function useMis(month) {
  const [mis, setMis] = useState(undefined);
  useEffect(() => { let on = true; setMis(undefined); Promise.all([api.budgetMis(month), api.budgetRules().catch(() => null)]).then(([j, r]) => { const x = misOf(j); if (on) setMis(x && r?.rules?.wages?.length ? { ...x, wages: r.rules.wages } : x); }).catch(() => on && setMis(null)); return () => { on = false; }; }, [month]);
  return [mis, setMis];
}
