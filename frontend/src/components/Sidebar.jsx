import React, { useEffect, useState } from 'react';
import { useAuth } from './AuthGate';
import { useDeptMaster } from '../utils/deptMaster';
import { useDept, setDept, dFull, dName, deptMenu, DEPT_SUBS, MASTER } from '../utils/deptDash';
import { useCcm, setCcmTab, ccmTabs } from '../utils/ccmTabs';
import { LiveBadge } from './LiveBanner';
import useMediaQuery from '../hooks/useMediaQuery';
import DixonLogo, { DixonMark } from './DixonLogo';
import CommandPalette from './CommandPalette';
import { KPI_INSIDE } from './KpiNav';
import { FOLDER_DEFAULT, RETIRED_PAGES, BD_ORDER, MNT_ORDER } from '../utils/uiSettings';
import { CalendarCheck2, Package, Pin, Check, BadgeIndianRupee, IndianRupee, UserCheck, GraduationCap, History, NotebookPen, Smartphone, UserCog, Radio, Box, Barcode, Building2, LayoutDashboard, Gauge, Clock, ShieldAlert, Boxes, BarChart3, ListOrdered, TrendingUp, Sigma, ChevronsLeft, ChevronsRight, ChevronDown, ChevronRight, Folder, FolderOpen, Search, LineChart, Timer, Filter, Sparkles, Target, ClipboardList, Settings2, ClipboardCheck, Crosshair, Wrench, LayoutGrid, ShieldCheck, CalendarDays, Database, FileSpreadsheet, Sunrise, PackageX, RotateCcw, CalendarRange, BadgeCheck, ListChecks, Layers , CalendarClock, GitCompare, Menu, X, Users, ScanLine, Activity, Siren, Scale, CalendarCheck, MapPinned, Zap, Map as MapIcon, UserX, Clock3 } from 'lucide-react';
import { notePage, forgetPage } from '../utils/backNav';
import { revealTabsSoon } from '../utils/appShell';
import { tabsFor, tabNames, toggleTab, pushRecent, loadTabs, saveTabs, loadRecent, saveRecent, TAB_MAX } from '../utils/phoneTabs';
import { InstallAppButton } from './InstallAppDialog';
import { kpiSubs, KPI_PAGE_IDS } from '../utils/kpiCatalog';

export const PAGES = [
  { id: 'overview', label: 'Plant overview', icon: LayoutDashboard, color: 'text-sky-300' },
  { id: 'live', label: 'Live lines [4]', icon: Radio, color: 'text-sky-300' },   // 24-12-2026 (plant: "admin ko sare pages dikhao … assembly lines wala"): all four lines live, as the management menu
  { id: 'live2', label: 'Live lines [2]', icon: Radio, color: 'text-sky-300' },
  { id: 'dash', label: 'Dashboard', icon: LayoutGrid, color: 'text-sky-300' },
  { id: 'oleview', label: 'Plant Efficiency', icon: Gauge, color: 'text-sky-300' },
  { id: 'oleformula', label: 'Efficiency formulas', icon: Sigma, color: 'text-sky-300' },
  { id: 'adash', label: 'Availability dashboard', icon: Timer, color: 'text-sky-300' },
  { id: 'lossrs', label: 'Profit & Loss in ₹', icon: TrendingUp, color: 'text-sky-300' },
  { id: 'mpdiff', label: 'Manpower: actual vs std', icon: Users, color: 'text-sky-300' },   // 09-12-2026
  { id: 'uphcov', label: 'UPH', icon: Gauge, color: 'text-sky-300' },
  { id: 'ctmodel', label: 'Master CT vs Actual CT', icon: Timer, color: 'text-sky-300' },   // 14-12-2026
  { id: 'schedadh', label: 'Schedule adherence', icon: CalendarCheck, color: 'text-sky-300' },
  { id: 'firsthour', label: 'First hour production', icon: Clock, color: 'text-sky-300' },
  // 05-12-2026: the KPI menu — the 38 KPIs of the plant's list, one page per area (each KPI a part of its page)
  { id: 'kpiall', label: 'KPI', icon: LayoutGrid, color: 'text-sky-300' },   // 14-12-2026: the one KPI tab (areas, systems, setup inside)
  { id: 'kpiprod', label: 'KPI · Production', icon: Boxes, color: 'text-sky-300' },
  { id: 'kpiline', label: 'KPI · Line performance', icon: Gauge, color: 'text-sky-300' },
  { id: 'kpiqual', label: 'KPI · Quality', icon: ShieldCheck, color: 'text-sky-300' },
  { id: 'kpitest', label: 'KPI · Testing & traceability', icon: Barcode, color: 'text-sky-300' },
  { id: 'kpiman', label: 'KPI · Manpower', icon: Users, color: 'text-sky-300' },
  { id: 'kpimnt', label: 'KPI · Maintenance', icon: Wrench, color: 'text-sky-300' },
  { id: 'kpisap', label: 'KPI · SAP / compliance', icon: Database, color: 'text-sky-300' },
  { id: 'kpisetup', label: 'KPI setup', icon: Settings2, color: 'text-amber-300' },
  { id: 'maint', label: 'Maintenance', icon: LayoutDashboard, color: 'text-amber-300' },   // 11-12-2026: KPIs + breakdowns, PM, spares, masters
  // 28-12-2026: folder Maintenance — the dashboard and its pages
  { id: 'mntent', label: 'Maintenance entry', icon: ClipboardList, color: 'text-sky-300' },
  { id: 'mntbd', label: 'Breakdown % & reasons', icon: Siren, color: 'text-sky-300' },
  { id: 'mntrep', label: 'Tickets · MTBF · MTTR', icon: Wrench, color: 'text-sky-300' },
  { id: 'mntpm', label: 'Preventive maintenance', icon: CalendarCheck2, color: 'text-sky-300' },
  { id: 'mntsp', label: 'Spare parts', icon: Package, color: 'text-sky-300' },
  { id: 'mntms', label: 'Machines & lists', icon: Settings2, color: 'text-sky-300' },
  { id: 'mntsys', label: 'Maintenance system', icon: Wrench, color: 'text-sky-300' },
  { id: 'escdash', label: 'Breakdown escalation', icon: Siren, color: 'text-sky-300' },   // 09-12-2026
  { id: 'escsetup', label: 'Escalation matrix', icon: Siren, color: 'text-amber-300' },
  { id: 'mpwsys', label: 'Manpower system', icon: Users, color: 'text-sky-300' },
  { id: 'mphub', label: 'Manpower', icon: Users, color: 'text-orange-300' },
  { id: 'otpage', label: 'Overtime (OT)', icon: Clock, color: 'text-orange-300' },   // 15-12-2026
  { id: 'abspage', label: 'Absenteeism', icon: UserX, color: 'text-orange-300' },   // 15-12-2026: 6 manpower sub-tabs
  { id: 'mpkpi', label: 'Manpower KPIs', icon: Users, color: 'text-sky-300' },   // 14-12-2026: all manpower KPIs
  { id: 'mpstation', label: 'Man / Station', icon: UserCheck, color: 'text-sky-300' },   // 14-12-2026: KPI 25
  { id: 'labourcost', label: 'Labour cost / unit', icon: IndianRupee, color: 'text-sky-300' },   // 14-12-2026: KPI 29
  { id: 'budget', label: 'Budget plan', icon: IndianRupee, color: 'text-sky-300' },   // 16-12-2026: monthly manpower budget
  { id: 'bddash', label: 'Budget dashboard', icon: LayoutDashboard, color: 'text-sky-300' },   // 19-12-2026: attendance vs budget, Pareto, department filter
  { id: 'bdlive', label: 'Budget vs actual', icon: IndianRupee, color: 'text-sky-300' },
  { id: 'bdpeople', label: 'People & punches', icon: Users, color: 'text-sky-300' },   // 19-12-2026
  { id: 'bdrevs', label: 'Revision history', icon: History, color: 'text-sky-300' },   // 19-12-2026
  { id: 'bdmodel', label: 'Model cost', icon: Boxes, color: 'text-sky-300' },
  { id: 'bdrules', label: 'Shift & wage rules', icon: Clock3, color: 'text-sky-300' },   // 21-12-2026   // 19-12-2026: model-wise cost by the line's ₹ an hour   // 16-12-2026: live, from the supervisors' entries
  { id: 'bdmis', label: 'MIS', icon: ClipboardList, color: 'text-sky-300' },   // 26-12-2026
  { id: 'bdentry', label: 'Attendance & people', icon: Users, color: 'text-sky-300' },   // 16-12-2026: supervisor of each department
  // 08-12-2026: unit traceability
  { id: 'trsup', label: 'Supervisor desk', icon: UserCog, color: 'text-sky-300' },   // 08-12-2026
  { id: 'trlive', label: 'Live line (traceability)', icon: Activity, color: 'text-sky-300' },
  { id: 'station', label: 'Station scan', icon: ScanLine, color: 'text-sky-300' },
  { id: 'scanst', label: 'Scan station (TEST)', icon: ScanLine, color: 'text-amber-300' },   // 10-12-2026: Dixon Scan Station in the browser
  { id: 'trace', label: 'Traceability search', icon: Search, color: 'text-sky-300' },
  { id: 'trsetup', label: 'Traceability setup', icon: ListChecks, color: 'text-amber-300' },
  { id: 'pdash', label: 'Performance dashboard', icon: TrendingUp, color: 'text-sky-300' },
  { id: 'olea', label: 'Availability', icon: Timer, color: 'text-sky-300' },
  { id: 'olep', label: 'Performance', icon: TrendingUp, color: 'text-sky-300' },
  { id: 'oleq', label: 'OLE quality', icon: ShieldCheck, color: 'text-sky-300' },
  { id: 'olecal', label: 'OLE calendar', icon: CalendarDays, color: 'text-sky-300' },
  { id: 'olemonth', label: 'Monthly OLE', icon: CalendarRange, color: 'text-sky-300' },
  { id: 'oledrill', label: 'OLE drill-down', icon: Layers, color: 'text-sky-300' },
  { id: 'ole', label: 'OLE dashboard', icon: Gauge, color: 'text-sky-300' },
  { id: 'daily', label: 'Morning entry', icon: Sunrise, color: 'text-sky-300' },
  { id: 'lqentry', label: 'Loss & quality', icon: ClipboardList, color: 'text-sky-300' },
  { id: 'kpidash', label: 'KPI dashboard', icon: LayoutGrid, color: 'text-sky-300' },
  { id: 'capadash', label: 'Daily CAPA dashboard', icon: ClipboardList, color: 'text-sky-300' },   // 17-12-2026
  { id: 'rcadash', label: 'RCA dashboard', icon: Wrench, color: 'text-sky-300' },
  { id: 'qdash', label: 'Quality IPQC dashboard', icon: ClipboardCheck, color: 'text-sky-300' },
  { id: 'rwkdash', label: 'Rework dashboard', icon: RotateCcw, color: 'text-sky-300' },
  { id: 'oleentry', label: 'Loss entry', icon: ClipboardList, color: 'text-sky-300' },
  { id: 'qentry', label: 'Quality entry', icon: ClipboardList, color: 'text-amber-300' },
  { id: 'qverify', label: 'Quality verification', icon: ClipboardList, color: 'text-emerald-300' },
  { id: 'rca', label: 'RCA Entry', icon: Wrench, color: 'text-sky-300' },
  { id: 'capaday', label: 'Daily CAPA — rework', icon: ClipboardList, color: 'text-amber-300' },
  { id: 'idleday', label: 'Daily CAPA — idle time', icon: ClipboardList, color: 'text-sky-300' },
  { id: 'perfday', label: 'Daily CAPA — performance loss', icon: ClipboardList, color: 'text-sky-300' },   // 22-12-2026
  { id: 'capatrack', label: 'CAPA loop & follow-up', icon: ListChecks, color: 'text-sky-300' },
  { id: 'capamonth', label: 'Monthly CAPA (PPT)', icon: ClipboardCheck, color: 'text-sky-300' },   // 14-12-2026: Top defect action deck
  { id: 'fpaaudit', label: 'FPA / LPA audit', icon: ClipboardList, color: 'text-sky-300' },   // 14-12-2026: Process audit check sheet
  { id: 'skillmx', label: 'COE Skill compliance', icon: GraduationCap, color: 'text-sky-300' },   // 14-12-2026: skill matrix
  { id: 'capaverify', label: 'CAPA verification', icon: BadgeCheck, color: 'text-sky-300' },
  { id: 'entrydash', label: 'Entry dashboard', icon: ListChecks, color: 'text-sky-300' },
  { id: 'lossan', label: 'Loss analysis', icon: BarChart3, color: 'text-sky-300' },
  { id: 'rejan', label: 'Rejection analysis', icon: PackageX, color: 'text-sky-300' },
  { id: 'rwkan', label: 'Rework analysis', icon: RotateCcw, color: 'text-sky-300' },
  { id: 'quality', label: 'FPY / RTY yield', icon: ShieldCheck, color: 'text-sky-300' },
  { id: 'master', label: 'Model master', icon: Database, color: 'text-sky-300' },
  { id: 'linetargets', label: 'Line target method', icon: Crosshair, color: 'text-sky-300' },
  { id: 'targetcheck', label: 'Target rule & check', icon: ClipboardCheck, color: 'text-sky-300' },
  { id: 'targets', label: 'Target methods', icon: Target, color: 'text-sky-300' },
  { id: 'methodplan', label: 'Method by date', icon: CalendarClock, color: 'text-sky-300' },
  { id: 'ai', label: 'Dixon AI', icon: Sparkles, color: 'text-sky-300' },
  { id: 'analysis', label: 'Actual vs Std CT (hourly)', icon: Gauge, color: 'text-sky-300' },
  { id: 'distribution', label: 'Cycle time spread', icon: BarChart3, color: 'text-sky-300' },
  { id: 'pareto', label: 'Pareto', icon: ListOrdered, color: 'text-sky-300' },
  { id: 'models', label: 'Model analysis', icon: Boxes, color: 'text-sky-300' },
  { id: 'explorer', label: 'Model explorer', icon: Filter, color: 'text-sky-300' },
  { id: 'universe', label: '3D model view', icon: Box, color: 'text-sky-300' },
  { id: 'capa', label: 'CAPA register', icon: ClipboardCheck, color: 'text-sky-300' },
  { id: 'trends', label: 'Daily trends & SPC', icon: TrendingUp, color: 'text-sky-300' },
  { id: 'control', label: 'Control charts', icon: LineChart, color: 'text-sky-300' },
  { id: 'stdcycle', label: 'Std cycle time', icon: Timer, color: 'text-sky-300' },
  { id: 'hourly', label: 'Hourly analysis', icon: Clock, color: 'text-sky-300' },
  { id: 'rejection', label: 'Rejections', icon: ShieldAlert, color: 'text-sky-300' },
  { id: 'asmplan', label: 'Assembly plan', icon: ClipboardCheck, color: 'text-sky-300' },
  { id: 'tunnel', label: 'Remote access', icon: ShieldAlert, color: 'text-sky-300' },
  { id: 'ipmap', label: 'PC & IP map', icon: MapPinned, color: 'text-sky-300' },   // 09-12-2026
  { id: 'livemaster', label: 'Live DB master', icon: Database, color: 'text-sky-300' },   // 10-12-2026
  { id: 'dept', label: 'Department dashboard', icon: Building2, color: 'text-sky-300' },   // 29-12-2026
  { id: 'mntsap', label: 'SAP entry', icon: Database, color: 'text-sky-300' },   // 26-12-2026
  { id: 'hvir', label: 'HVIR tests', icon: Zap, color: 'text-amber-300' },
  { id: 'mesroad', label: 'MES Roadmap', icon: MapIcon, color: 'text-emerald-300' },
  { id: 'adminnotes', label: 'Admin Notes', icon: NotebookPen, color: 'text-amber-300' },
  { id: 'ccm', label: 'CCM · Cost comparison', icon: BadgeIndianRupee, color: 'text-emerald-300' },
  { id: 'ccc', label: 'CCC · Customer cost', icon: Scale, color: 'text-emerald-300' },   // 02-01-2027
  { id: 'appleads', label: 'App Downloads', icon: Smartphone, color: 'text-sky-300' },   // 12-12-2026: who installed the phone app
  { id: 'worklog', label: 'Work Record', icon: History, color: 'text-emerald-300' },   // 11-12-2026: every fix / feature / change, day by day   // 11-12-2026: the admin's setup notes   // 11-12-2026: the MES Assembly slide with dates
  { id: 'versions', label: 'Versions', icon: GitCompare, color: 'text-violet-300' },   // 10-12-2026: publish to the host   // 10-12-2026: safety tester's own database
  { id: 'kpientry', label: 'KPI entry', icon: ClipboardCheck, color: 'text-sky-300' },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet, color: 'text-sky-300' },
  { id: 'custprod', label: 'Customer production', icon: Building2, color: 'text-sky-300' },
  { id: 'serials', label: 'Serial & carton', icon: Barcode, color: 'text-sky-300' },
  { id: 'repcmp', label: 'Report compare', icon: GitCompare, color: 'text-sky-300' },
  { id: 'formulas', label: 'Formulas', icon: Sigma, color: 'text-sky-300' },
];

/** Admin only: the screen setup (always the last entry, cannot be hidden). */
export const SETUP_PAGE = { id: 'setup', label: 'Setup', icon: Settings2, color: 'text-sky-300' };

/** Sidebar folders: the admin's (Setup → Menu folders), else the standard ones (as the C8 MES). */
let FOLDERS = FOLDER_DEFAULT;
const groupOf = (id) => FOLDERS.find((f) => f.ids.includes(id))?.name || 'More';
// 19-12-2026 (plant: "pehle 4 assembly line ka tab phir 2 ka"): the live pages first in their folder — all four lines, then Line 1 & 2
// 24-12-2026 (plant: "jese dashboard upar hain to download krne pr bhi dashboard ki row upar aaye"): after the live pages the
// dashboards lead their folder (side menu and the access Excel alike)
export const DASH_IDS = new Set(['dash', 'adash', 'pdash', 'qdash', 'capadash', 'rcadash', 'rwkdash', 'kpidash', 'bddash', 'escdash', 'entrydash', 'ole']);
const liveRank = (id) => BD_ORDER.includes(id) || MNT_ORDER.includes(id) ? 0 : (id === 'live' ? 0 : id === 'live2' ? 1 : DASH_IDS.has(id) ? 2 : 3);
const gi = (id) => { const k = FOLDERS.findIndex((f) => f.ids.includes(id)); return k < 0 ? FOLDERS.length : k; };
const fi = (id) => { const b = BD_ORDER.indexOf(id); if (b >= 0) return b; const f = FOLDERS.find((x) => x.ids.includes(id)); const k = f ? f.ids.indexOf(id) : -1; return k < 0 ? 999 : k; };   // place inside its folder

const SIDE_NAME = { adash: ['Availability dashboard', 'Dashboard'], pdash: ['Performance dashboard', 'Dashboard'], qdash: ['Quality IPQC dashboard', 'Dashboard'],
    targetcheck: ['Target rule & check', 'Target check'], custprod: ['Customer production', 'Customer output'], linetargets: ['Line target method', 'Target method'], rejan: ['Rejection analysis', 'Rejections'],
    capaday: ['Daily CAPA — rework', 'Daily CAPA'], idleday: ['Daily CAPA — idle time', 'Daily CAPA'], perfday: ['Daily CAPA — performance loss', 'Daily CAPA'],   // 27-11-2026: the folder already says which
    // 05-12-2026: in the KPI folder the area alone
    kpiprod: ['KPI · Production', 'Production'], kpiline: ['KPI · Line performance', 'Line performance'], kpiqual: ['KPI · Quality', 'Quality'], kpitest: ['KPI · Testing & traceability', 'Testing & traceability'],
    trsup: ['Supervisor desk', 'Supervisor desk'], trlive: ['Live line (traceability)', 'Live line'], trace: ['Traceability search', 'Search'], trsetup: ['Traceability setup', 'Setup'],
    dept: ['Department dashboard', 'All Departments'], maint: ['Maintenance', 'Dashboard'], mntent: ['Maintenance entry', 'Entry'], kpiman: ['KPI · Manpower', 'Manpower'], kpimnt: ['KPI · Maintenance', 'Maintenance'], kpisap: ['KPI · SAP / compliance', 'SAP / compliance'] };
const inFolderName = (id, label) => { const x = SIDE_NAME[id]; return x && String(label).toLowerCase() === x[0].toLowerCase() ? x[1] : label; };
/** the name a page carries in the side menu: short inside its folder, "Assembly Line 1, 2, 3 & 4 / 1 & 2" for the live pages */
export const sideName = (id, label) => (/^live lines\s*\[(\d+)\]$/i.test(String(label).trim()) ? `Assembly Line ${/\[2\]/.test(label) ? '1 & 2' : '1, 2, 3 & 4'}` : inFolderName(id, label));
/**
 * 24-12-2026 (plant: "tab me jo name likha hai usi name se usi sequence me"): pages in the side-menu order — folder by folder
 * (Setup → Menu folders), the live pages first in their folder, then the given order — with the folder and the menu name.
 */
export function menuOrder(list, folders) {
  const F = folders?.length ? folders : FOLDER_DEFAULT;
  const g = (id) => { const k = F.findIndex((f) => f.ids.includes(id)); return k < 0 ? F.length : k; };
  const lr = liveRank;
  const fx = (id) => { const b = BD_ORDER.indexOf(id); if (b >= 0) return b; const f = F.find((x) => x.ids.includes(id)); const k = f ? f.ids.indexOf(id) : -1; return k < 0 ? 999 : k; };
  return list.map((p, i) => [p, i]).sort((x, y) => g(x[0].id) - g(y[0].id) || lr(x[0].id) - lr(y[0].id) || fx(x[0].id) - fx(y[0].id) || x[1] - y[1])
    .map(([p]) => ({ ...p, folder: F.find((f) => f.ids.includes(p.id))?.name || 'More', side: sideName(p.id, p.label) }));
}
/** the sidebar folder of a page label (the header shows it in the page's path) */
export const pathOf = (label) => { const pg = [...PAGES, SETUP_PAGE].find((p) => p.label === label); return pg ? groupOf(pg.id) : ''; };
/** parts of a long page the tree jumps to (as the MES: Overview → Summary · Lines · Trend · Availability · Performance · Quality) */
const SUBS = { oleview: [['ov-summary', 'Summary'], ['ov-lines', 'Lines'], ['ov-trend', 'Trend'], ['ov-availability', 'Availability'], ['ov-performance', 'Performance'], ['ov-quality', 'Quality']],
  ...Object.fromEntries(KPI_PAGE_IDS.map((id) => [id, kpiSubs(id)])) };   // 05-12-2026: a KPI page — one part per KPI
// 20-11-2026: the section lands just under the bars that stay on top (title band + filter bar), not hidden behind them
export function stuckHeight(el) {
  const r = el.getBoundingClientRect(); let h = 0;
  for (const x of document.querySelectorAll('header, nav, div, section')) {
    if (x.contains(el)) continue;
    const st = getComputedStyle(x);
    if (st.position !== 'sticky' && st.position !== 'fixed') continue;
    const b = x.getBoundingClientRect();
    if (!b.height || b.height > window.innerHeight * 0.4 || b.right <= r.left || b.left >= r.right) continue;
    const top = st.position === 'fixed' ? b.top : parseFloat(st.top) || 0;
    if (top > 200) continue;
    h = Math.max(h, top + b.height);
  }
  return h;
}
const jump = (id) => {
  const el = document.getElementById(id);
  if (el) { el.style.scrollMarginTop = `${Math.round(stuckHeight(el)) + 10}px`; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  return !!el;
};
const DEPT_ICON = { Prod: Boxes, Moulding: Box, 'Moulding QA': BadgeCheck, 'Moulding Store': Package, 'Kitting Store': Package, 'Sub Assy': Layers, Quality: ShieldCheck, IQC: ClipboardCheck, IT: Database, PPC: CalendarCheck2, Maint: Wrench };
const OPEN_KEY = 'ems.side.closed';

export default function Sidebar({ page, onChange, focusDate, loading, pages: pagesIn = PAGES, brand = null, sections = false, folders = null }) {
  if (folders?.length) FOLDERS = folders;
  // every login: the pages folder by folder (the folder order of the admin), the saved order kept inside a folder
  // 14-12-2026 (plant: "KPI ke saare tab hata kar single tab"): the KPI pages live inside KPI Overview (KpiNav) — not in the menu
  const kpiTab = pagesIn.some((p) => p.id === 'kpiall');
  const oldMnt = pagesIn.some((p) => p.id === 'mntrep');   // 28-12-2026: “Maintenance system” = the pages Tickets, PM and Spare parts now
  // 24-12-2026 (plant: "admin or management dono ek jese hi sb me same trh se aaye"): inside a folder the order of Setup → Menu
  // folders — the same for every login (a page not in the folder list keeps its place after them)
  const pages = pagesIn.filter((p) => !RETIRED_PAGES.has(p.id) && !(oldMnt && p.id === 'mntsys') && !(kpiTab && KPI_INSIDE.has(p.id))).map((p, i) => [p, i]).sort((x, y) => gi(x[0].id) - gi(y[0].id) || liveRank(x[0].id) - liveRank(y[0].id) || fi(x[0].id) - fi(y[0].id) || x[1] - y[1]).map(([p]) => p);
  const runs = pages.map((p) => groupOf(p.id)).filter((g, i, a) => i === 0 || a[i - 1] !== g);
  const grouped = pages.length > 7 && new Set(runs).size === runs.length;
  const bg = { background: 'rgb(var(--sidebar))' };   // sidebar colour of Setup → Theme (phones' bottom bar)
  const tablet = useMediaQuery('(max-width: 1100px)'); // icons-only on tablets so content keeps its width
  const [collapsed, setCollapsed] = useState(tablet);
  useEffect(() => setCollapsed(tablet), [tablet]);
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState(false);   // 25-11-2026: phones — the full menu
  useEffect(() => { setSheet(false); }, [page]);
  // 26-12-2026 (plant: "mobile pr mobile app ke according puri design"): the phone's bottom bar is each person's own four
  // pages (Menu → Edit bar), Menu keeps the pages opened last, and Back shows the page before (utils/backNav.js)
  const [chosen, setChosen] = useState(loadTabs);     // null = the first four of the menu
  const [recent, setRecent] = useState(loadRecent);
  const [edit, setEdit] = useState(false);
  useEffect(() => { setRecent((r) => { const n = pushRecent(r, page); saveRecent(n); return n; }); revealTabsSoon(); }, [page]);
  useEffect(() => { if (!sheet) setEdit(false); }, [sheet]);
  // models made today without a cycle time (MissingCycleWatch): on a phone a badge on Menu and a line in the Menu, not a floating pill
  const [mc, setMc] = useState(() => (typeof window !== 'undefined' && Number(window.__lpMcCount)) || 0);
  useEffect(() => { const f = (e) => setMc(Number(e.detail) || 0); window.addEventListener('ems:mc-count', f); return () => window.removeEventListener('ems:mc-count', f); }, []);
  useEffect(() => { notePage(page, pagesIn.map((p) => p.id), onChange); });
  useEffect(() => () => forgetPage(), []);
  // groups the user folded (remembered in this browser); every group is open at first, the open page's group always
  const [closed, setClosed] = useState(() => { try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '[]'); } catch { return []; } });
  const toggle = (g) => setClosed((c) => { const n = c.includes(g) ? c.filter((x) => x !== g) : [...c, g]; try { localStorage.setItem(OPEN_KEY, JSON.stringify(n)); } catch { /* blocked */ } return n; });
  // the sections: the groups of a long list, else one "My Pages"
  const secs = [];
  for (const p of pages) { const g = groupOf(p.id);   // 19-11-2026: always the group's name (Overview, OLE & losses …), never "My Pages"
    const sec = secs.find((x) => x.g === g); if (sec) sec.items.push(p); else secs.push({ g, items: [p] }); }
  const needle = q.trim().toLowerCase();
  // 14-12-2026: the search finds the pages inside KPI Overview too (they are not in the menu)
  const hasDept = pagesIn.some((p) => p.id === 'dept'), foundDept = needle && hasDept ? 1 : 0;
  const found = needle ? pagesIn.filter((p) => !RETIRED_PAGES.has(p.id) && p.label.toLowerCase().includes(needle)) : null;

  const tree0 = true;
  // 26-11-2026: inside its folder a page needs no folder word — "Availability dashboard" in AVAILABILITY is "Dashboard"
  // (the whole name stays on hover, in search and in Ctrl+K). A name the admin gave is shown as given.
  const inFolder = inFolderName;
  const item = ({ id, label, icon: Icon }, tree = true, folder = false) => {
    if (id === 'dept' && !collapsed && ownD) return null;   // a department login has no "All departments"
    const active = (page === id && !(id === 'dept' && !collapsed && (dep.pick || ownD))) || (id === 'kpiall' && kpiTab && KPI_INSIDE.has(page));
    return (
      <button
        key={id}
        type="button"
        onClick={() => { if (id === 'dept' && !collapsed) setDept(''); onChange(id); }}
        title={label}
        aria-current={active ? 'page' : undefined}
        className={`lp-side-item ${tree ? 'lp-side-leaf' : ''} ${collapsed ? 'justify-center' : ''} relative flex w-full items-center gap-2.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2E75B6] ${active ? 'is-on' : ''}`}
      >
        <Icon size={15} strokeWidth={2} className="shrink-0" />
        {/* 26-11-2026: a long name on two lines, never cut */}
        {/* 18-12-2026 (plant: "yahan bhi Assembly Line 1 & 2 / 1, 2, 3 & 4 aur aage flicker wala LIVE") */}
        {!collapsed && (/^live lines\s*\[(\d+)\]$/i.test(String(label).trim())
          ? <span className="lp-nopill min-w-0 flex-1 leading-tight" style={{ display: 'block', paddingRight: 10 }}><span style={{ display: 'block', whiteSpace: 'nowrap' }}>Assembly Line</span><span style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, whiteSpace: 'nowrap' }}>{/\[2\]/.test(label) ? '1 & 2' : '1, 2, 3 & 4'}<LiveBadge size={7} /></span></span>
          : <span className="min-w-0 break-words leading-tight">{folder ? inFolder(id, label) : label}</span>)}
      </button>
    );
  };
  // the open page's parts, one level deeper on the tree (a click scrolls the page to that part)
  const ccm = useCcm();   // 28-12-2026 (plant: "iske side bar me bhi do tab"): the tabs of CCM in the menu
  const dep = useDept();   // 29-12-2026: the departments of the Department dashboard, one click each
  const side = (label, testid, list, cur, set) => <div className="lp-side-subs" role="group" aria-label={label} data-testid={testid}>{list.map(([k, l]) => { const on = cur === k; return <button key={k || 'all'} type="button" className="lp-side-sub" aria-current={on ? 'true' : undefined} onClick={() => set(k)} style={{ minHeight: 28, ...(on ? { background: '#DCE8F7', color: '#0F2554', fontWeight: 800, borderRadius: 8 } : null) }}>{l}</button>; })}</div>;
  // 30-12-2026 (plant: "baki department kahan aa rahe hain"): every department in the menu, always there; the open one shows its pages as Maintenance does
  const me = useAuth(), ownD = me?.role === 'management' && me?.dept ? dName(me.dept) : '';   // a department login: only its own, from the first screen
  const DM = useDeptMaster(pagesIn.some((p) => p.id === 'dept'));
  const deptItems = (only = null) => <div role="group" aria-label="Departments" data-testid="side-dept">{me?.role === 'admin' && !only && <button type="button" onClick={() => { setDept(MASTER); if (page !== 'dept') onChange('dept'); }} aria-current={page === 'dept' && dep.pick === MASTER ? 'page' : undefined} data-testid="side-d-master" className={`lp-side-item lp-side-leaf relative flex w-full items-center gap-2.5 text-left transition-colors ${page === 'dept' && dep.pick === MASTER ? 'is-on' : ''}`}><Settings2 size={15} strokeWidth={2} className="shrink-0" /><span className="min-w-0 break-words leading-tight">Department Master</span></button>}{(ownD ? [ownD] : deptMenu(dep.tabs, DM.depts).filter((d) => d !== 'Maint' || !pagesIn.some((p) => p.id === 'maint'))).filter((d) => !only || dFull(d).toLowerCase().includes(only)).map((d) => { const on = page === 'dept' && (ownD || dep.pick) === d, Ic = DEPT_ICON[d] || Building2; const open = (k) => { setDept(d, k); if (page !== 'dept') onChange('dept'); }; return (
    <React.Fragment key={d}><button type="button" onClick={() => open('dash')} title={dFull(d)} aria-expanded={on} aria-current={on ? 'page' : undefined} data-testid={`side-d-${d}`} className={`lp-side-item lp-side-leaf relative flex w-full items-center gap-2.5 text-left transition-colors ${on ? 'is-on' : ''}`}><Ic size={15} strokeWidth={2} className="shrink-0" /><span className="min-w-0 break-words leading-tight">{dFull(d)}</span></button>
      {on && side(`Pages of ${dFull(d)}`, 'side-dept-subs', DEPT_SUBS, dep.sub, open)}</React.Fragment>); })}</div>;
  const subs = (id) => (id === 'dept' && !collapsed ? deptItems() : id === 'ccm' && !collapsed && page === id ? (
    <div className="lp-side-subs" role="group" aria-label="Tabs of CCM" data-testid="side-ccm">
      {ccmTabs(ccm.cost).map(([k, l]) => { const on = ccm.tab === k; return <button key={k} type="button" className="lp-side-sub" aria-current={on ? 'true' : undefined} onClick={() => setCcmTab(k)} style={{ minHeight: 30, ...(on ? { background: '#DCE8F7', color: '#0F2554', fontWeight: 800, borderRadius: 8 } : null) }}>{l}</button>; })}
    </div>
  ) : !collapsed && tree0 && page === id && SUBS[id] ? (
    <div className="lp-side-subs" role="group" aria-label={`Parts of ${pages.find((p) => p.id === id)?.label || id}`}>
      {SUBS[id].map(([a, l]) => <button key={a} type="button" className="lp-side-sub" onClick={() => { try { window.dispatchEvent(new CustomEvent('ems:ov-part', { detail: a })); } catch { /* old browser */ } if (a === 'ov-trend') { if (page !== id) onChange(id); setTimeout(() => jump(a), 1200); setTimeout(() => jump(a), 3500); } else if (!jump(a)) { onChange(id); setTimeout(() => jump(a), 900); } }}>{l}</button>)}
    </div>
  ) : null);

  return (
    <>
      {/* Desktop / tablet sidebar — the C8 MES menu: logo, search, folder groups with a count, pages on a tree line */}
      <aside
        // 26-11-2026: 184 px open — short names in their folder keep every name whole on one line · 25-11-2026 (admin): slimmer — 180 px open, 56 px folded (a long name ends in … and shows whole on hover)
        style={{ width: collapsed ? 56 : 164 }}   // 30-11-2026: 168 px open (was 184)
        className="lp-side hidden md:flex shrink-0 flex-col sticky top-0 h-screen z-40 transition-all duration-200"
      >
        <div className={`lp-side-logo flex shrink-0 items-center ${collapsed ? 'justify-center px-2' : 'px-4'}`}>
          {collapsed ? <DixonMark /> : (
            <div className="min-w-0 w-full text-center leading-tight">
              {/* the plant's own name / tagline (Setup) under the wordmark; else the original logo, which carries the tagline itself */}
              {(() => { const own = [brand?.name && brand.name.trim().toUpperCase() !== 'DIXON' ? brand.name : '', brand?.tagline && !/^the brand behind brands$/i.test(brand.tagline.trim()) ? brand.tagline : ''].filter(Boolean).join(' · ');
                return own ? <><DixonLogo word className="mx-auto" style={{ height: 22 }} /><div className="lp-side-tag mt-1 truncate">{own}</div></> : <DixonLogo className="mx-auto block" style={{ height: 39, maxHeight: 39 }} />; })()}
            </div>
          )}
        </div>

        {!collapsed && (
          <div className="lp-side-search shrink-0 px-2 pt-2 pb-1.5">
            <label className="flex items-center gap-2 rounded-[3px] border border-[#BFBFBF] bg-white px-2.5 py-1.5 focus-within:border-[#2E75B6] focus-within:ring-2 focus-within:ring-[#BDD7EE]">
              <Search size={14} className="shrink-0 text-[#777]" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pages" aria-label="Search pages" className="min-w-0 flex-1 bg-transparent text-[13px] text-[#222] outline-none placeholder:text-[#888]" />
            </label>
          </div>
        )}

        {/* 18-12-2026 (plant: "yellow bindi hata do, sidebar polish karo"): no dot on the open page — a white edge instead; even spacing */}
        <style>{`
          .lp-mes:not(#lp-n1) .lp-side .lp-side-item[aria-current="page"]::after{display:none!important}
          .lp-mes:not(#lp-n1) .lp-side .lp-side-item{min-height:34px;padding:6px 10px;border-radius:10px;transition:background .15s,color .15s,transform .15s}
          .lp-mes:not(#lp-n1) .lp-side .lp-side-item:hover{transform:translateX(2px)}
          .lp-mes:not(#lp-n1) .lp-side .lp-side-item[aria-current="page"]{background:linear-gradient(90deg,#0B2545,#1F4E8C);box-shadow:0 6px 14px -8px rgba(11,37,69,.85),inset 3px 0 0 #fff}
          .lp-mes:not(#lp-n1) .lp-side .lp-side-item > span{line-height:1.25}
          .lp-mes:not(#lp-n1) .lp-side .lp-side-group{border-radius:10px}
        `}</style>
        <nav aria-label="Pages" className="lp-side-nav flex-1 min-h-0 overflow-y-auto px-2 py-1.5">
          {collapsed ? pages.map((p, i) => (
            <React.Fragment key={p.id}>
              {grouped && i > 0 && groupOf(pages[i - 1].id) !== groupOf(p.id) && <div className="mx-2 my-1 h-px bg-[#E2E7EE]" aria-hidden />}
              {item(p, false)}
            </React.Fragment>
          )) : found ? (
            <div className="lp-side-box">
              {foundDept ? deptItems(needle) : null}{found.length ? found.map((p) => item(p)) : foundDept && deptMenu(dep.tabs).some((d) => dFull(d).toLowerCase().includes(needle)) ? null : <p className="px-2 py-2 text-[12px] text-[#777]">No page called “{q}”.</p>}
            </div>
          ) : secs.map(({ g, items }) => {
            const hasOn = items.some((p) => p.id === page || (p.id === 'kpiall' && kpiTab && KPI_INSIDE.has(page)));
            const open = hasOn || !closed.includes(g);
            // 26-11-2026: a folder with one page (a management login) — no folder to open: its name as a small caption, the page under it
            if (items.length === 1 && (collapsed || items[0].id !== 'dept')) return (
              <section key={g} className="lp-side-sec lp-side-solo" aria-label={`Pages: ${g}`}>
                <div className="lp-side-cap" aria-hidden>{g}</div>
                {item(items[0], false, true)}{subs(items[0].id)}
              </section>
            );
            return (
              <section key={g} className="lp-side-sec" aria-label={`Pages: ${g}`}>
                <button type="button" onClick={() => !hasOn && toggle(g)} aria-expanded={open} className={`lp-side-group ${open ? 'is-open' : ''}`} aria-label={hasOn ? g : open ? `Fold ${g}` : `Open ${g}`}>
                  <span className="lp-side-folder" aria-hidden>{open ? <FolderOpen size={13} /> : <Folder size={13} />}</span>
                  <span className="lp-side-gname min-w-0 flex-1 text-left" title={g}>{g}</span>
                  {/* 16-12-2026 (plant: "menu ke aage jo number aa rha hai usko hta do"): no page count beside a folder */}
                  {open ? <ChevronDown size={13} className="shrink-0 text-[#777]" /> : <ChevronRight size={13} className="shrink-0 text-[#777]" />}
                </button>
                {open && <div className="lp-side-box">{items.map((p) => <React.Fragment key={p.id}>{item(p, true, true)}{subs(p.id)}</React.Fragment>)}</div>}
              </section>
            );
          })}
        </nav>

        <div className="lp-side-foot shrink-0">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="flex w-full items-center gap-2 px-4 py-2 text-[12.5px] font-semibold"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronsRight size={16} className="mx-auto" /> : <><ChevronsLeft size={16} /> Collapse menu</>}
          </button>
        </div>
      </aside>

      {/* 25-11-2026: Ctrl+K command palette — every page of this login, by name */}
      <CommandPalette pages={pages} page={page} onChange={onChange} folderOf={groupOf} />
      {/* 25-11-2026 phones: a short bottom bar — four pages and Menu, which opens every page folder by folder with a search
          26-12-2026: the four pages are the person's own (Menu → Edit bar), every tab has its own short name, the open
          tab carries a pill; a tap on the open tab goes back to the top of the page */}
      {(() => {
        const tabs = tabsFor(pages, chosen);
        const names = tabNames(tabs);
        const inTabs = tabs.some((p) => p.id === page || (p.id === 'kpiall' && kpiTab && KPI_INSIDE.has(page)));
        const buzz = () => { try { if (navigator.vibrate) navigator.vibrate(8); } catch { /* no motor */ } };
        const openTab = (id, active) => {
          setSheet(false);
          if (active) { try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { window.scrollTo(0, 0); } return; }
          buzz(); onChange(id);
        };
        const pick = (ids) => { setChosen(ids && ids.length ? ids : null); saveTabs(ids); };
        const startEdit = () => { setEdit(true); setQ(''); try { document.querySelector('.lp-msheet-list')?.scrollTo(0, 0); } catch { /* old browser */ } };
        const recentPages = recent.map((id) => pagesIn.find((p) => p.id === id)).filter((p) => p && p.id !== page && !RETIRED_PAGES.has(p.id)).slice(0, 6);
        const list = tabs.map((p) => p.id);   // the bar as it is now (the chosen pages this login has, else the first four)
        return (
          <>
            <nav className="lp-tabbar md:hidden fixed bottom-0 inset-x-0 z-40 flex bg-dixon-navy text-white" style={bg} aria-label="Pages (phone)" data-testid="phone-tabs">
              {tabs.map(({ id, label, icon: Icon, color }, i) => {
                const active = !sheet && (page === id || (id === 'kpiall' && kpiTab && KPI_INSIDE.has(page)));
                return (
                  <button key={id} type="button" title={label} aria-label={label} aria-current={active ? 'page' : undefined} onClick={() => openTab(id, active)} className="lp-tab">
                    <span className="lp-tab-ic" aria-hidden><Icon size={19} className={active ? color : ''} /></span>
                    <span className="lp-tab-t">{names[i]}</span>
                  </button>
                );
              })}
              <button type="button" aria-label="Menu — all pages" aria-expanded={sheet} data-testid="mobile-menu" onClick={() => { buzz(); setSheet((v) => !v); }}
                className={`lp-tab${sheet || !inTabs ? ' is-on' : ''}`}>
                <span className="lp-tab-ic" aria-hidden>{sheet ? <X size={19} /> : <Menu size={19} />}{mc > 0 && !sheet && <i className="lp-tab-badge" data-testid="menu-badge">{mc}</i>}</span>
                <span className="lp-tab-t">{sheet ? 'Close' : 'Menu'}</span>
              </button>
            </nav>
            {sheet && (
              <div className="lp-msheet md:hidden fixed inset-x-0 top-0 flex flex-col bg-white" style={{ bottom: 'calc(var(--lp-tabbar-h, 58px) + env(safe-area-inset-bottom))', zIndex: 2000 }} role="dialog" aria-label="All pages">
                <div className="lp-msheet-head flex shrink-0 items-center gap-2 border-b border-slate-200 px-3 py-2">
                  <label className="flex flex-1 items-center gap-2 rounded-full border border-slate-300 bg-slate-50 px-3 py-2 focus-within:border-[#2E75B6] focus-within:bg-white">
                    <Search size={16} className="shrink-0 text-slate-500" />
                    <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pages" aria-label="Search pages" className="min-w-0 flex-1 bg-transparent text-fs-16 outline-none" style={{ fontSize: 16 }} />
                  </label>
                  <button type="button" data-back-close onClick={() => setSheet(false)} aria-label="Close the menu" className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-slate-300 text-slate-700"><X size={18} /></button>
                </div>
                <div className="lp-msheet-list min-h-0 flex-1 overflow-y-auto px-3 pb-4" style={{ overscrollBehavior: 'contain' }}>
                  {edit && (
                    <div className="lp-msheet-edit" role="group" aria-label="Pages of the bottom bar" data-testid="tabs-edit">
                      <div className="flex items-center gap-2">
                        <b className="min-w-0 flex-1 text-fs-15 text-[#0F2554]">Bottom bar · {list.length} of {TAB_MAX} pages</b>
                        <button type="button" className="lp-msheet-btn" onClick={() => pick(null)} data-testid="tabs-reset">Reset</button>
                        <button type="button" className="lp-msheet-btn is-main" onClick={() => setEdit(false)} data-testid="tabs-done">Done</button>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {tabs.map((p, i) => (
                          <button key={p.id} type="button" className="lp-msheet-chip is-on" onClick={() => pick(list.filter((x) => x !== p.id))} aria-label={`Take ${p.label} off the bar`}>
                            <span className="lp-msheet-no">{i + 1}</span><span className="min-w-0 truncate">{names[i]}</span><X size={14} aria-hidden />
                          </button>
                        ))}
                      </div>
                      <p className="mt-1.5 text-fs-13 text-slate-600">{list.length >= TAB_MAX ? 'The bar is full. Tap a chosen page to take it off, then tap another page below.' : 'Tap a page below to put it on the bar.'}</p>
                    </div>
                  )}
                  {!edit && !found && mc > 0 && (
                    <button type="button" className="lp-msheet-note" data-testid="menu-mc" onClick={() => { setSheet(false); setTimeout(() => { try { document.querySelector('[data-testid="missing-cycle-pill"]')?.click(); } catch { /* gone */ } }, 60); }}>
                      <b>{mc} {mc === 1 ? 'model' : 'models'} made today without a cycle time</b><span>Add it ›</span>
                    </button>
                  )}
                  {!edit && !found && (
                    <section className="mt-3" aria-label="Pages opened last" data-testid="menu-recent">
                      <div className="mb-1.5 flex items-center gap-2">
                        <h3 className="lp-caps min-w-0 flex-1 text-fs-12 font-extrabold tracking-wide text-slate-500">{recentPages.length ? 'Recent' : 'Bottom bar'}</h3>
                        <button type="button" className="lp-msheet-link" onClick={startEdit} data-testid="tabs-edit-open"><Pin size={14} aria-hidden /> Edit bottom bar</button>
                      </div>
                      {recentPages.length > 0 && (
                        <div className="lp-msheet-row">
                          {recentPages.map(({ id, label, icon: Icon }) => (
                            <button key={id} type="button" className="lp-msheet-chip" onClick={() => { setSheet(false); setQ(''); onChange(id); }}>
                              <Icon size={15} className="shrink-0" aria-hidden /><span className="whitespace-nowrap">{label}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </section>
                  )}
                  {(found ? [{ g: found.length ? 'Found' : `No page called “${q}”`, items: found }] : secs).map(({ g, items }) => (
                    <section key={g} className="mt-3" aria-label={`Pages: ${g}`}>
                      <h3 className="lp-caps mb-1.5 text-fs-12 font-extrabold tracking-wide text-slate-500">{g}</h3>
                      <div className="grid grid-cols-2 gap-1.5">
                        {items.map(({ id, label, icon: Icon }) => {
                          const active = page === id;
                          const no = list.indexOf(id);
                          if (edit) return (
                            <button key={id} type="button" aria-pressed={no >= 0} disabled={no < 0 && list.length >= TAB_MAX} onClick={() => { const n = toggleTab(list, id); if (n) pick(n); }}
                              style={{ minHeight: 44 }} className={`lp-msheet-tile${no >= 0 ? ' is-picked' : ''}`}>
                              <Icon size={16} className="shrink-0" /><span className="min-w-0 flex-1 leading-tight">{label}</span>
                              {no >= 0 ? <span className="lp-msheet-no">{no + 1}</span> : <Pin size={14} className="shrink-0 opacity-40" aria-hidden />}
                            </button>
                          );
                          return (
                            <button key={id} type="button" aria-current={active ? 'page' : undefined} onClick={() => { setSheet(false); setQ(''); if (!active) onChange(id); }}
                              style={{ minHeight: 44 }} className={`lp-msheet-tile${active ? ' is-on' : ''}`}>
                              <Icon size={16} className="shrink-0" /><span className="min-w-0 flex-1 leading-tight">{label}</span>
                              {active && <Check size={15} className="shrink-0" aria-hidden />}
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                  {!edit && !found && (
                    <div className="lp-msheet-foot mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-3">
                      <InstallAppButton className="lp-msheet-btn" label="Install as an app" />
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        );
      })()}
    </>
  );
}
