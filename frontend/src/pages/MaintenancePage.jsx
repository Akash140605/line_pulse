import React, { Suspense, useEffect, useState } from 'react';
import { lazy } from '../utils/lazyRetry';   // 26-12-2026: a page file that did not come is asked again
import { Wrench, Gauge, CalendarCheck2, Package, Settings2 } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../components/AuthGate';
import useKpiSetup from '../hooks/useKpiSetup';
import { useOleLines } from '../components/OleParts';
import { PageLoader } from '../components/Loader';

/**
 * Maintenance (11-12-2026, plant: "maintenance ke liye naya tab — maintenance ki KPI cover ho, aur page do jo main
 * maintenance ko dun, woh sab manage karen"). One page for the maintenance team:
 *   KPI dashboard   Breakdown %, breakdown reasons, MTBF, MTTR, PM % / overdue, critical spares (KPI · Maintenance)
 *   Breakdowns      tickets: raise (or from a station's Maintenance andon call) → attend → close
 *   PM              due today / overdue from the PM plan, checklist, mark done
 *   Spare parts     stock, In / Out, below-minimum alert
 *   Masters         machines, PM plan, critical spares — the maintenance login keeps them itself
 * Give it to a management login (Users & logins: page "Maintenance" + fill entries): it then fills and manages all of it.
 */
const KpiGroupPage = lazy(() => import('./KpiGroupPage'));
const MaintenanceSysPage = lazy(() => import('./MaintenanceSysPage'));
const MaintLineIdle = lazy(() => import('../components/MaintLineIdle'));   // 11-12-2026: the lines' own breakdown entries
const SetupMasters = lazy(() => import('./KpiSetupPage').then((m) => ({ default: m.MasterTab })));
const MNT_MASTERS = ['machines', 'pmplan', 'spareparts'];
const TABS = [['kpi', 'KPI dashboard', Gauge], ['bd', 'Breakdowns', Wrench], ['pm', 'Preventive maintenance', CalendarCheck2], ['sp', 'Spare parts', Package], ['masters', 'Machines · PM plan · Spares', Settings2]];

export default function MaintenancePage() {
  const me = useAuth();
  const K = useKpiSetup();
  const lines = useOleLines();
  const [tab, setTab] = useState(() => { try { return sessionStorage.getItem('ems.mnt.tab') || 'kpi'; } catch { return 'kpi'; } });
  useEffect(() => { try { sessionStorage.setItem('ems.mnt.tab', tab); } catch { /* storage blocked */ } }, [tab]);
  const [models, setModels] = useState([]);
  useEffect(() => { if (tab === 'masters' && !models.length) api.modelMaster().then((j) => setModels([...new Set((j?.rows || []).map((r) => r.model).filter(Boolean))].sort())).catch(() => {}); }, [tab, models.length]);
  const canMasters = me?.role === 'admin' || !!K.can?.mntMasters;
  return (
    <div className="flex flex-col gap-3" role="region" aria-label="Maintenance" data-testid="maint">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <h1 className="mr-2 flex items-center gap-2 px-1 text-fs-20 font-extrabold text-dixon-navy"><Wrench size={20} aria-hidden /> Maintenance</h1>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Maintenance parts">
          {TABS.map(([k, l, I]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`mnt-tab-${k}`}
              className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-fs-13 font-bold ${tab === k ? 'border-dixon-navy bg-dixon-navy text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}><I size={14} aria-hidden /> {l}</button>))}
        </div>
      </div>
      <Suspense fallback={<PageLoader label="Opening…" />}>
        {tab === 'kpi' && <KpiGroupPage page="kpimnt" />}
        {(tab === 'bd' || tab === 'pm' || tab === 'sp') && <MaintenanceSysPage key={tab} tab={tab} />}
        {tab === 'bd' && <MaintLineIdle />}
        {tab === 'masters' && (!K.setup ? <PageLoader label="Reading the masters…" />
          : !canMasters ? <p className="rounded-lg border border-slate-200 bg-white p-4 text-fs-14 text-slate-600">This login may not change the masters. The admin allows it under Users &amp; logins (page “Maintenance” + fill entries).</p>
          : <>
            <p className="text-fs-13 text-slate-600">The machines, the PM plan (what, every how many days) and the critical spares (minimum stock). The Breakdown, PM and Spare parts parts use these lists.</p>
            <SetupMasters setup={K.setup} schema={K.schema} lines={lines} models={models} only={MNT_MASTERS} />
          </>)}
      </Suspense>
    </div>
  );
}
