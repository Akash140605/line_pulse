import React, { Suspense, useState } from 'react';
import { lazy } from '../utils/lazyRetry';   // 26-12-2026: a page file that did not come is asked again
import { Gauge, UserCheck, GraduationCap, UserX, Clock, IndianRupee } from 'lucide-react';
import { PageLoader } from '../components/Loader';

/**
 * Manpower (15-12-2026, plant: "manpower ka ek main bana kar usme manpower se related daal do, OT % ka alag se manage
 * karna, 6 subtab hon usme"): the six manpower KPIs, one sub-tab each — every tab is the full page of that KPI.
 */
const MpKpiPage = lazy(() => import('./MpKpiPage'));
const ManStationPage = lazy(() => import('./ManStationPage'));
const SkillMatrixPage = lazy(() => import('./SkillMatrixPage'));
const AttendOtPage = lazy(() => import('./AttendOtPage'));
const LabourCostPage = lazy(() => import('./LabourCostPage'));

export const MP_TABS = [
  ['upmh', 'Units / Man-hour', Gauge, 'All six manpower KPIs against target, line by line and day by day'],
  ['station', 'Man / Station', UserCheck, 'People at every station against its standard, with operator and punch code'],
  ['skill', 'COE Skill Compliance', GraduationCap, 'Skill matrix: present against required skill level of every person'],
  ['absent', 'Absenteeism', UserX, 'Planned headcount and present, line by line'],
  ['ot', 'Overtime (OT)', Clock, 'Overtime: OT hours and OT ₹ (double rate after the OT time), OT % of the normal man-hours, line by line'],
  ['labour', 'Labour Cost / Unit', IndianRupee, 'Man-hours × wage rates ÷ qty'],
];
const KEY = 'lp.mpHubTab';
const readTab = () => { try { const t = localStorage.getItem(KEY); return MP_TABS.some(([k]) => k === t) ? t : 'upmh'; } catch { return 'upmh'; } };

export default function ManpowerHubPage() {
  const [tab, setTab0] = useState(readTab);
  const setTab = (t) => { setTab0(t); try { localStorage.setItem(KEY, t); } catch { /* private mode */ } };
  return (
    <div className="flex flex-col gap-3" data-testid="mphub">
      <div role="tablist" aria-label="Manpower" className="grid gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        {MP_TABS.map(([k, l, I, about]) => {
          const on = tab === k;
          return (
            <button key={k} type="button" role="tab" aria-selected={on} title={about} onClick={() => setTab(k)} data-testid={`mphub-tab-${k}`}
              className={`inline-flex h-11 items-center justify-center gap-2 rounded-lg px-3 text-fs-13 font-bold transition-colors ${on ? 'text-white shadow-sm' : 'text-slate-700 hover:bg-slate-100'}`}
              style={on ? { background: '#C2410C' } : undefined}>
              <I size={16} aria-hidden />{l}
            </button>);
        })}
      </div>
      <Suspense fallback={<PageLoader label="Opening…" />}>
        {tab === 'upmh' && <MpKpiPage />}
        {tab === 'station' && <ManStationPage />}
        {tab === 'skill' && <SkillMatrixPage />}
        {tab === 'absent' && <AttendOtPage mode="absent" key="absent" />}
        {tab === 'ot' && <AttendOtPage mode="ot" key="ot" />}
        {tab === 'labour' && <LabourCostPage />}
      </Suspense>
    </div>
  );
}
