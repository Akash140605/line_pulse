import React from 'react';
import { ArrowLeft, IndianRupee, UserCheck, Boxes, Gauge, ShieldCheck, ScanLine, Users, Wrench, Database, Siren, Settings2, LayoutGrid } from 'lucide-react';

/**
 * 14-12-2026 (plant: "KPI ke saare tab hata kar bas single tab rakho, uske andar ghuste jayen; edit ke liye ek panel aur
 * setup bas; single screen view mein sab dikhe"): the KPI menu is ONE item (KPI Overview). Every KPI page opened from it
 * gets this bar on top: back to the overview, the 7 areas, the systems (maintenance, escalation, manpower) and Setup —
 * so the whole KPI part is used from inside one tab.
 */
export const KPI_AREAS = [
  ['kpiprod', 'Production', Boxes], ['kpiline', 'Line performance', Gauge], ['kpiqual', 'Quality', ShieldCheck], ['kpitest', 'Testing & traceability', ScanLine],
  ['kpiman', 'Manpower', Users], ['kpimnt', 'Maintenance', Wrench], ['kpisap', 'SAP / compliance', Database],
];
export const KPI_SYSTEMS = [
  ['maint', 'Maintenance dashboard', Wrench], ['mntsys', 'Maintenance system', Wrench], ['mpwsys', 'Manpower system', Users],
  ['mphub', 'Manpower', Users], ['mpstation', 'Man / Station', UserCheck], ['labourcost', 'Labour cost / unit', IndianRupee],   // 14-12-2026
];
export const KPI_SETUPS = [['kpisetup', 'KPI setup', Settings2]];   // 18-12-2026: the escalation pages are their own folder
/** the pages that live inside the KPI tab (not in the menu of their own) */
// 14-12-2026 (plant: "manpower ka kuch nhi aaya"): the manpower pages also stay in the menu (KPI folder) and its search
export const KPI_NAV = new Set([...KPI_AREAS, ...KPI_SYSTEMS, ...KPI_SETUPS].map(([id]) => id));   // pages that show the KPI bar
const IN_MENU = new Set(['mphub', 'mpkpi', 'mpstation', 'labourcost']);   // (mphub is its own page, not in the KPI bar)
export const KPI_INSIDE = new Set([...KPI_AREAS, ...KPI_SYSTEMS, ...KPI_SETUPS].map(([id]) => id).filter((id) => !IN_MENU.has(id)));

export const openPage = (page) => window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page } }));

export default function KpiNav({ page, can = () => true }) {
  // 15-12-2026 (plant: "isko kam jagah me karo"): the pages of the side menu (Man / Station, Manpower, Labour cost) without the KPI bar
  if (IN_MENU.has(page)) return null;
  const chip = (id, label, Icon, kind = 'area') => {
    if (!can(id)) return null;
    const on = page === id;
    return (
      <button key={id} type="button" onClick={() => openPage(id)} aria-current={on ? 'page' : undefined} data-testid={`kpinav-${id}`}
        className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-fs-12 font-bold transition ${on ? 'border-[#1F3864] bg-[#1F3864] text-white shadow' : kind === 'setup' ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100' : kind === 'sys' ? 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:text-[#1F3864]'}`}>
        <Icon size={13} aria-hidden />{label}
      </button>);
  };
  return (
    <nav aria-label="KPI" className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-white/95 px-2 py-1.5 shadow-sm backdrop-blur" data-testid="kpinav">
      <button type="button" onClick={() => openPage('kpiall')} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-fs-12 font-extrabold text-white" style={{ background: '#0B1F3F' }} data-testid="kpinav-back">
        <ArrowLeft size={14} aria-hidden /><LayoutGrid size={13} aria-hidden />KPI overview</button>
      <span className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" aria-hidden />
      {KPI_AREAS.map(([id, l, I]) => chip(id, l, I))}
      <span className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" aria-hidden />
      {KPI_SYSTEMS.map(([id, l, I]) => chip(id, l, I, 'sys'))}
      <span className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" aria-hidden />
      {chip('mntsap', 'Maintenance & SAP entry', Wrench, 'setup')}
      {KPI_SETUPS.map(([id, l, I]) => chip(id, l, I, 'setup'))}
    </nav>
  );
}
