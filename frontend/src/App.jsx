import { ddt } from './utils/fmt';
import HeaderBar, { segGroup, segBtn, HeaderActions, FilterShell } from './components/HeaderBar';
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { lazy } from './utils/lazyRetry';   // 26-12-2026: a page file that did not come is asked again
import MesDrawer from './components/MesDrawer';
import useMediaQuery from './hooks/useMediaQuery';
import { X, Maximize2 } from 'lucide-react';

import { getLine, setLine, LINE_IDS, api, scopeLabel } from './api';
import { KPI_PAGE_IDS } from './utils/kpiCatalog';
import { OLE_LINES } from './utils/ole';
import { QualityCtx } from './components/OleParts';
import { fmtDate } from './theme';
import LineSwitch from './components/LineSwitch';
import TvStage, { TvButton, tvFromUrl, TV_LOOKS } from './components/TvStage';
import BackupBanner from './components/BackupBanner';
import { getBackupState, subscribeBackup } from './utils/backup';
import LineOffline from './components/LineOffline';
import { describeLoadError } from './utils/offline';
import MainOverview from './components/MainOverview';
import { OPEN_PAGE_EVENT } from './components/NotificationBell';
import MainLive, { OfflineToday } from './components/MainLive';
import useDashboard from './hooks/useDashboard';
import { refreshSec } from './utils/refreshConfig';
import MissingCycleWatch from './components/MissingCycleWatch';
import { installDownloadLog } from './utils/downloadLog';

// 25-11-2026: every download (report, Excel, CSV, PDF …) goes to the activity log — who, which report, which days
installDownloadLog();
import Header from './components/Header';
import Sidebar, { PAGES, SETUP_PAGE } from './components/Sidebar';
import useUiSettings from './hooks/useUiSettings';
import { mgmtPages, msForLogin, withMs, adminPages, MGMT_CATALOG, RETIRED_PAGES, MNT_ORDER, withMnt } from './utils/uiSettings';
import FilterBar from './components/FilterBar';
import DailyTrendChart from './components/DailyTrendChart';
import HourlyChart from './components/HourlyChart';
import HourlyMatrix from './components/HourlyMatrix';
import HourlyMatrixOle from './components/HourlyMatrixOle';   // 16-12-2026
import ModelAnalysisTable from './components/ModelAnalysisTable';
import HourDrawer from './components/HourDrawer';
import RejectionAnalysis from './components/RejectionAnalysis';
import PanelShell from './components/PanelShell';
import LoadingBar from './components/LoadingBar';
import { PageLoader, GlobalBusyBar } from './components/Loader';
import LiveControl from './components/LiveControl';
import OutlierBar from './components/OutlierBar';
import ErrorBoundary from './components/ErrorBoundary';
import ExportBar from './components/ExportBar';
import { exportWorkbook } from './utils/exportExcel';
import useAnalytics from './hooks/useAnalytics';
import AuthGate, { UserMenu, useAuth } from './components/AuthGate';
import { useActivityPage, useActivityLogout } from './utils/activityTrack';
import { aiContext } from './utils/ai';
import { peView } from './utils/peCycle';
import { stdRef } from './utils/stdRef';
import { computeAnalysis, DEFAULT_SETTINGS } from './utils/analysis';
import LiveLine from './components/LiveLine';
import useLineSettings from './hooks/useLineSettings';
import useLosses from './hooks/useLosses';
import useRunningModel from './hooks/useRunningModel';
import TargetBoard from './components/TargetBoard';
import TargetsEditor from './components/TargetsEditor';
import { targetOf, pphOf, hourPlanOf } from './utils/targets';
import { withMasterFallback, masterTargetOf } from './utils/targetMethods';
import { settingsOn } from './utils/targetPeriods';
import { workSecInHour, hourSpanLabel, realCycleSec, runCycleOf, setupShift, shiftOfDay, normShift } from './utils/shift';
import { dayPlanOf } from './utils/assemblyPlan';   // 11-12-2026: the day's plan on the single-line live card / TV
import useDaySetups from './hooks/useDaySetups';
import { buildHourLoss } from './utils/loss';
import { serverNow, serverToday } from './utils/serverTime';

// Pages: each one is its own file chunk, loaded the first time it is opened (keeps the first screen fast)
const AnalysisView = lazy(() => import('./components/AnalysisView'));
const DistributionPage = lazy(() => import('./pages/DistributionPage'));
const ParetoPage = lazy(() => import('./pages/ParetoPage'));
const ModelsPage = lazy(() => import('./pages/ModelsPage'));
const ModelExplorerPage = lazy(() => import('./pages/ModelExplorerPage'));
const TrendsPage = lazy(() => import('./pages/TrendsPage'));
const FormulasPage = lazy(() => import('./pages/FormulasPage'));
const ControlChartsPage = lazy(() => import('./components/ControlChartsPage'));
const StdCyclePage = lazy(() => import('./components/StdCyclePage'));
const TaktCyclePage = lazy(() => import('./pages/TaktCyclePage'));
const MonthlyCapaPage = lazy(() => import('./pages/MonthlyCapaPage'));   // 14-12-2026
const FpaAuditPage = lazy(() => import('./pages/FpaAuditPage'));   // 14-12-2026
const SkillMatrixPage = lazy(() => import('./pages/SkillMatrixPage'));   // 14-12-2026
const ManStationPage = lazy(() => import('./pages/ManStationPage'));   // 14-12-2026
const MpKpiPage = lazy(() => import('./pages/MpKpiPage'));
const ManpowerHubPage = lazy(() => import('./pages/ManpowerHubPage'));
const OvertimePage = lazy(() => import('./pages/OvertimePage'));
const AbsentPage = lazy(() => import('./pages/AbsentPage'));   // 15-12-2026: Absenteeism in the menu   // 15-12-2026: Overtime in the menu   // 15-12-2026: Manpower, 6 sub-tabs   // 14-12-2026: all manpower KPIs on one page
const LabourCostPage = lazy(() => import('./pages/LabourCostPage'));   // 14-12-2026
const BudgetPage = lazy(() => import('./pages/BudgetPage'));   // 16-12-2026: Budget & Expenses
const BudgetLivePage = lazy(() => import('./pages/BudgetLivePage'));   // 16-12-2026: Budget vs actual
const BudgetEntryPage = lazy(() => import('./pages/BudgetEntryPage'));   // 16-12-2026: Manpower entry (supervisors)
const KpiOverviewPage = lazy(() => import('./pages/KpiOverviewPage'));
import KpiNav, { KPI_NAV } from './components/KpiNav';
import KpiTrail, { useKpiFrame, SIDE_W } from './components/KpiTrail';
import { sharedSet, useSharedState } from './utils/sharedFilter';
import { KPI_ONLY_FLAG, KPI_ONLY_PAGES, KPI_PAGE_IDS as KPI_AREA_IDS } from './utils/kpiCatalog';   // 15-12-2026: a KPI opened from the KPI page keeps the KPI frame   // 14-12-2026: the 7 KPI areas on one page   // 14-12-2026: Takt vs Cycle time, model wise
const AIAnalysisPage = lazy(() => import('./pages/AIAnalysisPage'));
const MainAIPage = lazy(() => import('./pages/MainAIPage'));
const DixonAiLines = lazy(() => import('./components/DixonAiLines'));
const PeCycleSource = lazy(() => import('./components/PeCycleSource'));   // 26-12-2026: the Plant Efficiency cycles for a one-line page (read only there)
const BudgetDashPage = lazy(() => import('./pages/BudgetDashPage'));   // 19-12-2026: the budget pages of the attendance sheet
const BudgetPeoplePage = lazy(() => import('./pages/BudgetPeoplePage'));
const BudgetRevsPage = lazy(() => import('./pages/BudgetRevsPage'));
const BudgetModelPage = lazy(() => import('./pages/BudgetModelPage'));   // 19-12-2026: model-wise cost
const BudgetRulesPage = lazy(() => import('./pages/BudgetRulesPage'));   // 19-12-2026: model-wise cost
const BudgetMisPage = lazy(() => import('./pages/BudgetMisPage'));   // 26-12-2026: HR's MIS workbook, made here
const TargetMethodsPage = lazy(() => import('./pages/TargetMethodsPage'));
const LossRecordPage = lazy(() => import('./pages/LossRecordPage'));
const CommandView = lazy(() => import('./components/CommandView'));
const SetupPage = lazy(() => import('./pages/SetupPage'));
const MainModelsPage = lazy(() => import('./pages/MainModelsPage'));
const TargetCheckPage = lazy(() => import('./pages/TargetCheckPage'));
const LineTargetsPage = lazy(() => import('./pages/LineTargetsPage'));
const MethodPlanPage = lazy(() => import('./pages/MethodPlanPage'));
const AssemblyPlanPage = lazy(() => import('./pages/AssemblyPlanPage'));
const CccPage = lazy(() => import('./pages/CccPage'));   // 02-01-2027: CCC · customer cost comparison (admin)
const CcmPage = lazy(() => import('./pages/CcmPage'));   // 25-12-2026: CCM · cost comparison (admin)
const DeptPage = lazy(() => import('./pages/DeptPage'));   // 29-12-2026
const CapaDashboardPage = lazy(() => import('./pages/CapaDashboardPage'));   // 17-12-2026
const OlePage = lazy(() => import('./pages/OlePage'));
const LossEntryPage = lazy(() => import('./pages/LossEntryPage'));
const QualityVerifyPage = lazy(() => import('./pages/QualityVerifyPage'));
const QualityEntryPage = lazy(() => import('./pages/LossEntryPage').then((m) => ({ default: m.QualityEntryPage })));
const KpiDashboardPage = lazy(() => import('./pages/KpiDashboardPage'));
const RcaDashboardPage = lazy(() => import('./pages/RcaDashboardPage'));
const ReworkDashboardPage = lazy(() => import('./pages/ReworkDashboardPage'));
const SerialsPage = lazy(() => import('./pages/SerialsPage'));
const CustomerProductionPage = lazy(() => import('./pages/CustomerProductionPage'));   // 23-11-2026: customer wise production   // 23-11-2026: carton & serial report
const LossQualityEntryPage = lazy(() => import('./pages/LossEntryPage').then((m) => ({ default: m.LossQualityEntryPage })));
const RcaPage = lazy(() => import('./pages/RcaPage'));
const DailyCapaPage = lazy(() => import('./pages/DailyCapaPage'));
const CapaTrackerPage = lazy(() => import('./pages/CapaTrackerPage'));
const CapaVerifyPage = lazy(() => import('./pages/CapaVerifyPage'));
const MorningEntryPage = lazy(() => import('./pages/MorningEntryPage'));
const KpiEntryPage = lazy(() => import('./pages/KpiEntryPage'));
const LossAnalysisPage = lazy(() => import('./pages/LossAnalysisPage'));
const QualityAnalysisPage = lazy(() => import('./pages/QualityAnalysisPage'));   // Rejection analysis / Rework analysis
// Dashboard = the clean management view
const DashboardPage = lazy(() => import('./pages/CleanDashboardPage'));
const OleOverviewPage = lazy(() => import('./pages/OleOverviewPage'));
const OleCalendarPage = lazy(() => import('./pages/OleCalendarPage'));
const AvailabilityFocusPage = lazy(() => import('./pages/OleFocusPage').then((m) => ({ default: m.AvailabilityFocusPage })));
const PerformanceFocusPage = lazy(() => import('./pages/OleFocusPage').then((m) => ({ default: m.PerformanceFocusPage })));
const QualityFocusPage = lazy(() => import('./pages/OleFocusPage').then((m) => ({ default: m.QualityFocusPage })));
const OleMonthlyPage = lazy(() => import('./pages/OleMonthlyPage'));
const EntryDashboardPage = lazy(() => import('./pages/EntryDashboardPage'));
const OleDrillPage = lazy(() => import('./pages/OleDrillPage'));
const ModelMasterPage = lazy(() => import('./pages/ModelMasterPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const ReportComparePage = lazy(() => import('./pages/ReportComparePage'));
const ModelUniversePage = lazy(() => import('./pages/ModelUniversePage'));
const CapaRegisterPage = lazy(() => import('./pages/CapaRegisterPage'));
const QualityPage = lazy(() => import('./pages/QualityPage'));
const QualityDashboardPage = lazy(() => import('./pages/QualityDashboardPage'));
const TunnelPage = lazy(() => import('./pages/TunnelPage'));   // 30-11-2026: remote access (Cloudflare tunnel), admin
const DeviceMapPage = lazy(() => import('./pages/DeviceMapPage'));   // 09-12-2026: PC & IP map, admin
const LiveMasterPage = lazy(() => import('./pages/LiveMasterPage'));   // 10-12-2026: Live DB model master (admin)
const MntSapPage = lazy(() => import('./pages/MntSapPage'));   // 26-12-2026: Maintenance & SAP entry (admin)
const HvirPage = lazy(() => import('./pages/HvirPage'));
const MesRoadmapPage = lazy(() => import('./pages/MesRoadmapPage'));
const AdminNotesPage = lazy(() => import('./pages/AdminNotesPage'));
const AppLeadsPage = lazy(() => import('./pages/AppLeadsPage'));   // 12-12-2026: App downloads
const WorkRecordPage = lazy(() => import('./pages/WorkRecordPage'));   // 11-12-2026: work record (admin)   // 11-12-2026: admin notes (admin)   // 11-12-2026: MES roadmap (admin)
const VersionsPage = lazy(() => import('./pages/VersionsPage'));   // 10-12-2026: versions, publish to the host (admin)   // 10-12-2026: HVIR safety tests (admin)
const LossCostPage = lazy(() => import('./pages/LossCostPage'));
const FirstHourPage = lazy(() => import('./pages/FirstHourPage'));
const KpiGroupPage = lazy(() => import('./pages/KpiGroupPage'));
const MaintKpiPage = lazy(() => import('./pages/MaintKpiPage'));   // 15-12-2026: KPI · Maintenance as a dashboard   // 05-12-2026: the KPI menu — one page per area of the plant's KPI list
const KpiSetupPage = lazy(() => import('./pages/KpiSetupPage'));
const ScanStationPage = lazy(() => import('./pages/ScanStationPage'));   // 10-12-2026: Dixon Scan Station (TEST mode)
const StationPage = lazy(() => import('./pages/StationPage'));   // 08-12-2026: traceability — station scan, search, live line, setup
const TracePage = lazy(() => import('./pages/TracePage'));
const TraceLivePage = lazy(() => import('./pages/TraceLivePage'));
const TraceSupervisorPage = lazy(() => import('./pages/TraceSupervisorPage'));   // 08-12-2026: Supervisor desk
const TraceSetupPage = lazy(() => import('./pages/TraceSetupPage'));
const MaintenanceSysPage = lazy(() => import('./pages/MaintenanceSysPage'));
const MaintenancePage = lazy(() => import('./pages/MaintenancePage'));   // 11-12-2026: Maintenance — KPIs + breakdowns, PM, spares, masters in one page
const EscalationDashPage = lazy(() => import('./pages/EscalationDashPage'));   // 09-12-2026: breakdown escalation tracing
const EscalationSetupPage = lazy(() => import('./pages/EscalationSetupPage'));   // 09-12-2026: escalation matrix (admin)   // 08-12-2026: maintenance + manpower work pages
const ManpowerSysPage = lazy(() => import('./pages/ManpowerSysPage'));   // 05-12-2026: KPI setup (admin): targets, masters, model mapping   // 02-12-2026: 08–09 and 09–10 production, line by line   // 30-11-2026: every loss in rupees
const FactorDashboardPage = lazy(() => import('./pages/FactorDashboardPage'));   // 26-11-2026: Availability / Performance dashboards   // 23-11-2026: quality dashboard
const PAGE_FALLBACK = <PageLoader label="Opening the page" />;

const ANALYTICS_PAGES = ['distribution', 'pareto', 'models', 'trends'];
// one-line pages that show the target, Std CT and Actual CT of Plant Efficiency (read only while one of them is open)
const PE_PAGES = new Set(['analysis', 'ai', 'distribution', 'pareto', 'models', 'trends']);
// OLE pages keep their own period (and line tabs), so the scan filters (company, model, outliers) are not shown above them
/** 25-11-2026: on a phone a filter card folds behind one line (tap to open); on a wider screen it is always open */
function PhoneFold({ summary, lead = null, children }) {
  const phone = useMediaQuery('(max-width: 767px)');
  if (!phone) return children;
  // 12-12-2026 (plant: "upar wala filter hatao, app jaisa clean look"): one slim button with what is chosen; the line,
  // dates, company and model open in a sheet from the bottom. The line chips above leave the phone strip (the sheet has them).
  return <FilterShell label="Filters" summary={summary} className="lp-fold-lines">{lead}{children}</FilterShell>;
}
const OWN_PERIOD_PAGES = ['dept', 'ccm', 'ccc', 'capadash', 'bddash', 'bdlive', 'bdpeople', 'bdrevs', 'bdmodel', 'bdrules', 'bdmis', 'bdentry', 'budget', 'abspage', 'otpage', 'mphub', 'mpkpi', 'mpstation', 'labourcost', 'skillmx', 'fpaaudit', 'capamonth', 'kpiall', 'ctmodel', 'appleads', 'worklog', 'adminnotes', 'maint', 'mntent', 'mntbd', 'mntrep', 'mntpm', 'mntsp', 'mntms', 'mesroad', 'versions', 'scanst', 'trsup', 'mntsys', 'escdash', 'escsetup', 'mpwsys', 'station', 'trace', 'trlive', 'trsetup', 'live', 'live2', 'firsthour', 'kpiprod', 'kpiline', 'kpiqual', 'kpitest', 'kpiman', 'kpimnt', 'kpisap', 'kpisetup', 'capaday', 'asmplan', 'tunnel', 'ipmap', 'livemaster', 'mntsap', 'hvir', 'idleday', 'perfday', 'capatrack', 'capaverify', 'capa', 'universe', 'qdash', 'adash', 'pdash', 'lossrs', 'mpdiff', 'uphcov', 'schedadh', 'custprod', 'serials', 'repcmp', 'methodplan', 'rwkdash', 'rcadash', 'kpidash', 'lqentry', 'kpientry', 'dash', 'oleview', 'oleformula', 'olea', 'olep', 'oleq', 'olecal', 'olemonth', 'entrydash', 'oledrill', 'master', 'reports', 'ole', 'oleentry', 'qentry', 'qverify', 'rca', 'quality', 'targetcheck', 'linetargets', 'daily', 'lossan', 'rejan', 'rwkan'];

// 02-12-2026: the lines of "Live lines [2]" (the big two-card live view)
const LIVE2_LINES = ['1', '2'];

const PANEL_TITLES = {
  trend: 'Daily production trend',
  hourly: 'Hourly production',
  rejection: 'Rejection analysis',
  matrix: 'Hourly matrix',
  models: 'Model analysis',
};

const fmtTime = (v) => {
  if (!v) return '';
  const t = new Date(v);
  return isNaN(t) ? String(v) : t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

const todayStr = () => serverToday();   // DB server ka din (is PC ki ghadi galat ho sakti hai)

/* ───────────── Main view: all four lines together ───────────── */
// pages that work for all lines together; the others (hourly, Actual vs Std CT, spread …) need one line, so Main does not list them
const MAIN_PAGE_IDS = ['dept', 'ccm', 'ccc', 'capadash', 'bddash', 'bdlive', 'bdpeople', 'bdrevs', 'bdmodel', 'bdrules', 'bdmis', 'bdentry', 'budget', 'abspage', 'otpage', 'mphub', 'mpkpi', 'mpstation', 'labourcost', 'skillmx', 'fpaaudit', 'capamonth', 'kpiall', 'ctmodel', 'appleads', 'worklog', 'adminnotes', 'maint', 'mntent', 'mntbd', 'mntrep', 'mntpm', 'mntsp', 'mntms', 'mesroad', 'versions', 'scanst', 'trsup', 'mntsys', 'escdash', 'escsetup', 'mpwsys', 'station', 'trace', 'trlive', 'trsetup', 'live', 'live2', 'firsthour', 'kpiprod', 'kpiline', 'kpiqual', 'kpitest', 'kpiman', 'kpimnt', 'kpisap', 'kpisetup', 'capaday', 'asmplan', 'tunnel', 'ipmap', 'livemaster', 'mntsap', 'hvir', 'idleday', 'perfday', 'capatrack', 'capaverify', 'capa', 'universe', 'qdash', 'adash', 'pdash', 'lossrs', 'mpdiff', 'uphcov', 'schedadh', 'custprod', 'serials', 'repcmp', 'methodplan', 'rwkdash', 'rcadash', 'kpidash', 'lqentry', 'kpientry', 'overview', 'dash', 'oleview', 'oleformula', 'olea', 'olep', 'oleq', 'olecal', 'olemonth', 'entrydash', 'oledrill', 'master', 'reports', 'ole', 'daily', 'oleentry', 'qentry', 'qverify', 'rca', 'lossan', 'rejan', 'rwkan', 'quality', 'linetargets', 'targetcheck', 'ai', 'targets', 'models', 'explorer', 'control', 'hourly', 'formulas', 'setup'];
// one-line pages the admin also opens from Main: the line's own page with Line 1–4 buttons above it (like management)
const MAIN_LINE_PAGES = ['hourly'];
// 15-12-2026 (plant: "top bar single row me rahe"): line pages whose filters stay in one row (no TV / live switch, Excel on the right)
const ONE_ROW_PAGES = new Set(['hourly', 'models']);
// Main pages without their own line buttons keep the Line 1–4 / Main switch in the header; the others pick lines on the page
const MAIN_SWITCH_PAGES = ['overview', 'ai'];
/** 23-11-2026: a notification (the bell) opens its page — only a page this view has */
function useOpenPageEvent(setPage, ids) {
  const ref = React.useRef({ setPage, ids });
  ref.current = { setPage, ids };
  useEffect(() => {
    const on = (e) => { const p = e?.detail?.page; if (p && ref.current.ids.includes(p)) ref.current.setPage(p); };
    window.addEventListener(OPEN_PAGE_EVENT, on);
    return () => window.removeEventListener(OPEN_PAGE_EVENT, on);
  }, []);
}

function MainView({ line, onLineChange, ui }) {
  const apages = adminPages(ui, PAGES, SETUP_PAGE).filter((p) => MAIN_PAGE_IDS.includes(p.id));
  const [page, setPage] = useState(() => apages[0].id);
  const kpiFrame = useKpiFrame(page);   // 15-12-2026: a KPI opened from the KPI page, its KPIs on the left
  useOpenPageEvent(setPage, apages.map((p) => p.id));
  useActivityPage(page, apages.find((p) => p.id === page)?.label || page, 'all');   // activity log: the page this login opened
  const today = useMemo(todayStr, []);
  const [tv, setTv] = useState(tvFromUrl);
  // Hourly analysis from Main: the api layer must know the line before the line page mounts, and 'all' again after it
  // (not remembered: a reload still opens Main)
  const [mline, setMline] = useState(LINE_IDS[0]);
  const wantLine = MAIN_LINE_PAGES.includes(page) ? mline : 'all';
  if (getLine() !== wantLine) setLine(wantLine, false);
  const changeLine = (l) => { if (!LINE_IDS.includes(String(l))) { setPage(apages[0].id); return; } setLine(String(l), false); setMline(String(l)); };
  return (
    <div className="min-h-screen flex bg-dixon-steel text-slate-950 antialiased font-sans">
      {tv && <TvStage base={1440} fill title={`Main — ${scopeLabel().toLowerCase() === 'all lines' ? 'all lines' : scopeLabel()}`} onClose={() => setTv(false)}><MainLive tv /></TvStage>}
      <Sidebar sections page={page} onChange={setPage} focusDate={today} loading={false} pages={apages} brand={ui.brand} folders={ui.folders} />
      <div className="flex-1 min-w-0 flex flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        <Header stripOptional={!MAIN_SWITCH_PAGES.includes(page)} title={!MAIN_SWITCH_PAGES.includes(page) ? (apages.find((p) => p.id === page)?.label || 'Main') : `${apages.find((p) => p.id === page)?.label || 'Main'} · ${scopeLabel()}`} onRefresh={() => window.location.reload()} loading={false}
          extra={<>{MAIN_SWITCH_PAGES.includes(page) && <LineSwitch line={line} onChange={onLineChange} />}<TvButton onClick={() => setTv(true)} /></>} />
        {/* Pages open with a short rise / fade (lp-anim); the live lines keep their own steady look */}
        <main className={`lp-main relative flex-1 w-full px-3 lg:px-5 py-3 flex flex-col gap-3${page === 'overview' || MAIN_LINE_PAGES.includes(page) ? '' : ' lp-anim'}`} data-page={page} style={kpiFrame.side ? { paddingLeft: SIDE_W } : undefined}>
          <BackupBanner line="all" />
          <KpiTrail page={page} />
          {page === 'overview' && (
            <ErrorBoundary key="overview">
              <div className="flex flex-col gap-3">
                <MainLive />
                <MainOverview latestDate={today} />
              </div>
            </ErrorBoundary>
          )}
          {page === 'live' && (<ErrorBoundary key="live"><MainLive key="live" /></ErrorBoundary>)}
          {page === 'live2' && (<ErrorBoundary key="live2"><MainLive key="live2" lines={LIVE2_LINES} /></ErrorBoundary>)}
          {page === 'control' && (
            <ErrorBoundary key="control">
              <Suspense fallback={<div className="bg-white border border-slate-200 rounded-xl shadow-sm py-16 text-center text-fs-14 font-semibold text-slate-600">Loading page…</div>}>
                {/* Main has no FilterBar, so the page keeps its own period / line / model controls (no range, company or model props). */}
                <ControlChartsPage line="all" companies={[]} latestDate={today} />
              </Suspense>
            </ErrorBoundary>
          )}
          {page === 'explorer' && (
            <ErrorBoundary key="explorer">
              <Suspense fallback={<div className="bg-white border border-slate-200 rounded-xl shadow-sm py-16 text-center text-fs-14 font-semibold text-slate-600">Loading page…</div>}>
                <ModelExplorerPage line="all" latestDate={today} />
              </Suspense>
            </ErrorBoundary>
          )}
          {page === 'ai' && (
            <ErrorBoundary key="ai">
              <Suspense fallback={<div className="bg-white border border-slate-200 rounded-xl shadow-sm py-16 text-center text-fs-14 font-semibold text-slate-600">Loading page…</div>}>
                <DixonAiLines />
              </Suspense>
            </ErrorBoundary>
          )}
          {page === 'targets' && (
            <ErrorBoundary key="targets">
              <Suspense fallback={<div className="bg-white border border-slate-200 rounded-xl shadow-sm py-16 text-center text-fs-14 font-semibold text-slate-600">Loading page…</div>}>
                <TargetMethodsPage latestDate={today} />
              </Suspense>
            </ErrorBoundary>
          )}
          {page === 'setup' && (
            <ErrorBoundary key="setup"><Suspense fallback={PAGE_FALLBACK}><SetupPage /></Suspense></ErrorBoundary>
          )}
          {page === 'models' && (
            <ErrorBoundary key="models"><Suspense fallback={PAGE_FALLBACK}><MainModelsPage latestDate={today} /></Suspense></ErrorBoundary>
          )}
          {page === 'targetcheck' && (
            <ErrorBoundary key="targetcheck"><Suspense fallback={PAGE_FALLBACK}><TargetCheckPage canEdit /></Suspense></ErrorBoundary>
          )}
          {page === 'linetargets' && (
            <ErrorBoundary key="linetargets"><Suspense fallback={PAGE_FALLBACK}><LineTargetsPage canEdit /></Suspense></ErrorBoundary>
          )}
          {page === 'methodplan' && (
            <ErrorBoundary key="methodplan"><Suspense fallback={PAGE_FALLBACK}><MethodPlanPage canEdit /></Suspense></ErrorBoundary>
          )}
          {page === 'tunnel' && (<ErrorBoundary key="tunnel"><Suspense fallback={PAGE_FALLBACK}><TunnelPage /></Suspense></ErrorBoundary>)}
          {page === 'ipmap' && (<ErrorBoundary key="ipmap"><Suspense fallback={PAGE_FALLBACK}><DeviceMapPage /></Suspense></ErrorBoundary>)}
          {page === 'dept' && (<ErrorBoundary key="dept"><Suspense fallback={PAGE_FALLBACK}><DeptPage /></Suspense></ErrorBoundary>)}
          {page === 'mntsap' && (<ErrorBoundary key="mntsap"><Suspense fallback={PAGE_FALLBACK}><MntSapPage part="sap" /></Suspense></ErrorBoundary>)}
          {page === 'livemaster' && (<ErrorBoundary key="livemaster"><Suspense fallback={PAGE_FALLBACK}><LiveMasterPage /></Suspense></ErrorBoundary>)}
          {page === 'hvir' && (<ErrorBoundary key="hvir"><Suspense fallback={PAGE_FALLBACK}><HvirPage /></Suspense></ErrorBoundary>)}
          {page === 'mesroad' && (<ErrorBoundary key="mesroad"><Suspense fallback={PAGE_FALLBACK}><MesRoadmapPage /></Suspense></ErrorBoundary>)}
          {page === 'ccm' && (<ErrorBoundary key="ccm"><Suspense fallback={PAGE_FALLBACK}><CcmPage /></Suspense></ErrorBoundary>)}
          {page === 'ccc' && (<ErrorBoundary key="ccc"><Suspense fallback={PAGE_FALLBACK}><CccPage /></Suspense></ErrorBoundary>)}
          {page === 'adminnotes' && (<ErrorBoundary key="adminnotes"><Suspense fallback={PAGE_FALLBACK}><AdminNotesPage /></Suspense></ErrorBoundary>)}
          {page === 'appleads' && (<ErrorBoundary key="appleads"><Suspense fallback={PAGE_FALLBACK}><AppLeadsPage /></Suspense></ErrorBoundary>)}
          {page === 'worklog' && (<ErrorBoundary key="worklog"><Suspense fallback={PAGE_FALLBACK}><WorkRecordPage /></Suspense></ErrorBoundary>)}
          {page === 'versions' && (<ErrorBoundary key="versions"><Suspense fallback={PAGE_FALLBACK}><VersionsPage /></Suspense></ErrorBoundary>)}
          {page === 'asmplan' && (
            <ErrorBoundary key="asmplan"><Suspense fallback={PAGE_FALLBACK}><AssemblyPlanPage /></Suspense></ErrorBoundary>
          )}
          {page === 'ole' && (
            <ErrorBoundary key="ole"><Suspense fallback={PAGE_FALLBACK}><OlePage /></Suspense></ErrorBoundary>
          )}
          {KPI_NAV.has(page) && <KpiTrail page={page} nav={<KpiNav page={page} can={(id) => apages.some((p) => p.id === id)} />} />}
          {page === 'dash' && (
            <ErrorBoundary key="dash"><Suspense fallback={PAGE_FALLBACK}><DashboardPage onOpen={setPage} canOpen={apages.map((p) => p.id)} /></Suspense></ErrorBoundary>
          )}
          {page === 'reports' && (
            <ErrorBoundary key="reports"><Suspense fallback={PAGE_FALLBACK}><ReportsPage /></Suspense></ErrorBoundary>
          )}
          {page === 'repcmp' && (
            <ErrorBoundary key="repcmp"><Suspense fallback={PAGE_FALLBACK}><ReportComparePage /></Suspense></ErrorBoundary>
          )}
          {page === 'universe' && (
            <ErrorBoundary key="universe"><Suspense fallback={PAGE_FALLBACK}><ModelUniversePage /></Suspense></ErrorBoundary>
          )}
          {page === 'capa' && (
            <ErrorBoundary key="capa"><Suspense fallback={PAGE_FALLBACK}><CapaRegisterPage /></Suspense></ErrorBoundary>
          )}
          {page === 'master' && (
            <ErrorBoundary key="master"><Suspense fallback={PAGE_FALLBACK}><ModelMasterPage /></Suspense></ErrorBoundary>
          )}
          {page === 'olecal' && (
            <ErrorBoundary key="olecal"><Suspense fallback={PAGE_FALLBACK}><OleCalendarPage /></Suspense></ErrorBoundary>
          )}
          {page === 'olea' && (<ErrorBoundary key="olea"><Suspense fallback={PAGE_FALLBACK}><AvailabilityFocusPage /></Suspense></ErrorBoundary>)}
          {page === 'adash' && (<ErrorBoundary key="adash"><Suspense fallback={PAGE_FALLBACK}><FactorDashboardPage key="A" factor="A" /></Suspense></ErrorBoundary>)}
          {page === 'pdash' && (<ErrorBoundary key="pdash"><Suspense fallback={PAGE_FALLBACK}><FactorDashboardPage key="P" factor="P" /></Suspense></ErrorBoundary>)}
          {page === 'firsthour' && (<ErrorBoundary key="firsthour"><Suspense fallback={PAGE_FALLBACK}><FirstHourPage /></Suspense></ErrorBoundary>)}
          {KPI_PAGE_IDS.includes(page) && (<ErrorBoundary key={page}><Suspense fallback={PAGE_FALLBACK}>{page === 'kpimnt' ? <MaintKpiPage /> : <KpiGroupPage key={page} page={page} />}</Suspense></ErrorBoundary>)}
          {page === 'kpisetup' && (<ErrorBoundary key="kpisetup"><Suspense fallback={PAGE_FALLBACK}><KpiSetupPage /></Suspense></ErrorBoundary>)}
          {page === 'station' && (<ErrorBoundary key="station"><Suspense fallback={PAGE_FALLBACK}><StationPage /></Suspense></ErrorBoundary>)}
          {page === 'scanst' && (<ErrorBoundary key="scanst"><Suspense fallback={PAGE_FALLBACK}><ScanStationPage /></Suspense></ErrorBoundary>)}
          {page === 'trace' && (<ErrorBoundary key="trace"><Suspense fallback={PAGE_FALLBACK}><TracePage /></Suspense></ErrorBoundary>)}
          {page === 'trlive' && (<ErrorBoundary key="trlive"><Suspense fallback={PAGE_FALLBACK}><TraceLivePage /></Suspense></ErrorBoundary>)}
          {page === 'trsup' && (<ErrorBoundary key="trsup"><Suspense fallback={PAGE_FALLBACK}><TraceSupervisorPage /></Suspense></ErrorBoundary>)}
          {page === 'trsetup' && (<ErrorBoundary key="trsetup"><Suspense fallback={PAGE_FALLBACK}><TraceSetupPage /></Suspense></ErrorBoundary>)}
          {MNT_ORDER.includes(page) && (<ErrorBoundary key={page}><Suspense fallback={PAGE_FALLBACK}><MaintenancePage page={page} /></Suspense></ErrorBoundary>)}
          {page === 'mntsys' && (<ErrorBoundary key="mntsys"><Suspense fallback={PAGE_FALLBACK}><MaintenanceSysPage /></Suspense></ErrorBoundary>)}
          {page === 'escdash' && (<ErrorBoundary key="escdash"><Suspense fallback={PAGE_FALLBACK}><EscalationDashPage /></Suspense></ErrorBoundary>)}
          {page === 'escsetup' && (<ErrorBoundary key="escsetup"><Suspense fallback={PAGE_FALLBACK}><EscalationSetupPage /></Suspense></ErrorBoundary>)}
          {page === 'mpwsys' && (<ErrorBoundary key="mpwsys"><Suspense fallback={PAGE_FALLBACK}><ManpowerSysPage /></Suspense></ErrorBoundary>)}
          {page === 'lossrs' && (<ErrorBoundary key="lossrs"><Suspense fallback={PAGE_FALLBACK}><LossCostPage /></Suspense></ErrorBoundary>)}
          {['mpdiff', 'uphcov', 'schedadh'].includes(page) && (<ErrorBoundary key={page}><Suspense fallback={PAGE_FALLBACK}><LossCostPage view={page} /></Suspense></ErrorBoundary>)}
          {page === 'ctmodel' && (<ErrorBoundary key="ctmodel"><Suspense fallback={PAGE_FALLBACK}><TaktCyclePage /></Suspense></ErrorBoundary>)}
          {page === 'capamonth' && (<ErrorBoundary key="capamonth"><Suspense fallback={PAGE_FALLBACK}><MonthlyCapaPage /></Suspense></ErrorBoundary>)}
          {page === 'fpaaudit' && (<ErrorBoundary key="fpaaudit"><Suspense fallback={PAGE_FALLBACK}><FpaAuditPage /></Suspense></ErrorBoundary>)}
          {page === 'skillmx' && (<ErrorBoundary key="skillmx"><Suspense fallback={PAGE_FALLBACK}><SkillMatrixPage /></Suspense></ErrorBoundary>)}
          {page === 'mpstation' && (<ErrorBoundary key="mpstation"><Suspense fallback={PAGE_FALLBACK}><ManStationPage /></Suspense></ErrorBoundary>)}
          {page === 'mpkpi' && (<ErrorBoundary key="mpkpi"><Suspense fallback={PAGE_FALLBACK}><MpKpiPage /></Suspense></ErrorBoundary>)}
          {page === 'mphub' && (<ErrorBoundary key="mphub"><Suspense fallback={PAGE_FALLBACK}><ManpowerHubPage /></Suspense></ErrorBoundary>)}
          {page === 'otpage' && (<ErrorBoundary key="otpage"><Suspense fallback={PAGE_FALLBACK}><OvertimePage /></Suspense></ErrorBoundary>)}
          {page === 'abspage' && (<ErrorBoundary key="abspage"><Suspense fallback={PAGE_FALLBACK}><AbsentPage /></Suspense></ErrorBoundary>)}
          {page === 'labourcost' && (<ErrorBoundary key="labourcost"><Suspense fallback={PAGE_FALLBACK}><LabourCostPage /></Suspense></ErrorBoundary>)}
          {page === 'budget' && (<ErrorBoundary key="budget"><Suspense fallback={PAGE_FALLBACK}><BudgetPage /></Suspense></ErrorBoundary>)}
          {page === 'bdlive' && (<ErrorBoundary key="bdlive"><Suspense fallback={PAGE_FALLBACK}><BudgetLivePage /></Suspense></ErrorBoundary>)}
          {page === 'bddash' && (<ErrorBoundary key="bddash"><Suspense fallback={PAGE_FALLBACK}><BudgetDashPage /></Suspense></ErrorBoundary>)}
          {page === 'bdpeople' && (<ErrorBoundary key="bdpeople"><Suspense fallback={PAGE_FALLBACK}><BudgetPeoplePage /></Suspense></ErrorBoundary>)}
          {page === 'bdrevs' && (<ErrorBoundary key="bdrevs"><Suspense fallback={PAGE_FALLBACK}><BudgetRevsPage /></Suspense></ErrorBoundary>)}
          {page === 'bdmodel' && (<ErrorBoundary key="bdmodel"><Suspense fallback={PAGE_FALLBACK}><BudgetModelPage /></Suspense></ErrorBoundary>)}
          {page === 'bdrules' && (<ErrorBoundary key="bdrules"><Suspense fallback={PAGE_FALLBACK}><BudgetRulesPage /></Suspense></ErrorBoundary>)}
          {page === 'bdmis' && (<ErrorBoundary key="bdmis"><Suspense fallback={PAGE_FALLBACK}><BudgetMisPage /></Suspense></ErrorBoundary>)}
          {page === 'bdentry' && (<ErrorBoundary key="bdentry"><Suspense fallback={PAGE_FALLBACK}><BudgetEntryPage /></Suspense></ErrorBoundary>)}
          {page === 'kpiall' && (<ErrorBoundary key="kpiall"><Suspense fallback={PAGE_FALLBACK}><KpiOverviewPage /></Suspense></ErrorBoundary>)}
          {page === 'olep' && (<ErrorBoundary key="olep"><Suspense fallback={PAGE_FALLBACK}><PerformanceFocusPage /></Suspense></ErrorBoundary>)}
          {page === 'oleq' && (<ErrorBoundary key="oleq"><Suspense fallback={PAGE_FALLBACK}><QualityFocusPage /></Suspense></ErrorBoundary>)}
          {page === 'olemonth' && (
            <ErrorBoundary key="olemonth"><Suspense fallback={PAGE_FALLBACK}><OleMonthlyPage /></Suspense></ErrorBoundary>
          )}
          {page === 'entrydash' && (
            <ErrorBoundary key="entrydash"><Suspense fallback={PAGE_FALLBACK}><EntryDashboardPage onOpen={setPage} canOpen={apages.map((p) => p.id)} /></Suspense></ErrorBoundary>
          )}
          {page === 'oledrill' && (
            <ErrorBoundary key="oledrill"><Suspense fallback={PAGE_FALLBACK}><OleDrillPage /></Suspense></ErrorBoundary>
          )}
          {page === 'oleview' && (
            <ErrorBoundary key="oleview"><Suspense fallback={PAGE_FALLBACK}><OleOverviewPage onOpen={setPage} canOpen={apages.map((p) => p.id)} /></Suspense></ErrorBoundary>
          )}
          {page === 'oleformula' && (
            <ErrorBoundary key="oleformula"><Suspense fallback={PAGE_FALLBACK}><OleOverviewPage formulasOnly onOpen={setPage} canOpen={apages.map((p) => p.id)} /></Suspense></ErrorBoundary>
          )}
          {page === 'oleentry' && (
            <ErrorBoundary key="oleentry"><Suspense fallback={PAGE_FALLBACK}><LossEntryPage canEdit isAdmin /></Suspense></ErrorBoundary>
          )}
          {page === 'qentry' && (
            <ErrorBoundary key="qentry"><Suspense fallback={PAGE_FALLBACK}><QualityEntryPage canEdit isAdmin /></Suspense></ErrorBoundary>
          )}
          {page === 'qverify' && (
            <ErrorBoundary key="qverify"><Suspense fallback={PAGE_FALLBACK}><QualityVerifyPage canVerify /></Suspense></ErrorBoundary>
          )}
          {page === 'lqentry' && (
            <ErrorBoundary key="lqentry"><Suspense fallback={PAGE_FALLBACK}><LossQualityEntryPage canEdit isAdmin /></Suspense></ErrorBoundary>
          )}
          {page === 'rca' && (
            <ErrorBoundary key="rca"><Suspense fallback={PAGE_FALLBACK}><RcaPage isAdmin /></Suspense></ErrorBoundary>
          )}
          {(page === 'capaday' || page === 'idleday' || page === 'perfday') && (
            <ErrorBoundary key={page}><Suspense fallback={PAGE_FALLBACK}><DailyCapaPage key={page} kind={page === 'capaday' ? 'rework' : page === 'perfday' ? 'perf' : 'idle'} isAdmin /></Suspense></ErrorBoundary>
          )}
          {page === 'capatrack' && (
            <ErrorBoundary key="capatrack"><Suspense fallback={PAGE_FALLBACK}><CapaTrackerPage isAdmin /></Suspense></ErrorBoundary>
          )}
          {page === 'capaverify' && (
            <ErrorBoundary key="capaverify"><Suspense fallback={PAGE_FALLBACK}><CapaVerifyPage isAdmin /></Suspense></ErrorBoundary>
          )}
          {page === 'rwkdash' && (
            <ErrorBoundary key="rwkdash"><Suspense fallback={PAGE_FALLBACK}><ReworkDashboardPage /></Suspense></ErrorBoundary>
          )}
          {page === 'qdash' && (
            <ErrorBoundary key="qdash"><Suspense fallback={PAGE_FALLBACK}><QualityDashboardPage onOpen={setPage} canOpen={apages.map((p) => p.id)} /></Suspense></ErrorBoundary>
          )}
          {page === 'custprod' && (
            <ErrorBoundary key="custprod"><Suspense fallback={PAGE_FALLBACK}><CustomerProductionPage /></Suspense></ErrorBoundary>
          )}
          {page === 'serials' && (
            <ErrorBoundary key="serials"><Suspense fallback={PAGE_FALLBACK}><SerialsPage /></Suspense></ErrorBoundary>
          )}
          {page === 'capadash' && (<ErrorBoundary key="capadash"><Suspense fallback={PAGE_FALLBACK}><CapaDashboardPage /></Suspense></ErrorBoundary>)}
          {page === 'rcadash' && (
            <ErrorBoundary key="rcadash"><Suspense fallback={PAGE_FALLBACK}><RcaDashboardPage onOpen={setPage} canOpen={apages.map((p) => p.id)} /></Suspense></ErrorBoundary>
          )}
          {page === 'kpidash' && (
            <ErrorBoundary key="kpidash"><Suspense fallback={PAGE_FALLBACK}><KpiDashboardPage /></Suspense></ErrorBoundary>
          )}
          {page === 'kpientry' && (
            <ErrorBoundary key="kpientry"><Suspense fallback={PAGE_FALLBACK}><KpiEntryPage /></Suspense></ErrorBoundary>
          )}
          {page === 'daily' && (
            <ErrorBoundary key="daily"><Suspense fallback={PAGE_FALLBACK}><MorningEntryPage /></Suspense></ErrorBoundary>
          )}
          {page === 'lossan' && (
            <ErrorBoundary key="lossan"><Suspense fallback={PAGE_FALLBACK}><LossAnalysisPage onOpen={setPage} canOpen={apages.map((p) => p.id)} /></Suspense></ErrorBoundary>
          )}
          {(page === 'rejan' || page === 'rwkan') && (
            <ErrorBoundary key={page}><Suspense fallback={PAGE_FALLBACK}><QualityAnalysisPage key={page} kind={page === 'rejan' ? 'reject' : 'rework'} onOpen={setPage} canOpen={apages.map((p) => p.id)} /></Suspense></ErrorBoundary>
          )}
          {page === 'quality' && (
            <ErrorBoundary key="quality"><Suspense fallback={PAGE_FALLBACK}><QualityPage onOpen={setPage} isAdmin /></Suspense></ErrorBoundary>
          )}
          {MAIN_LINE_PAGES.includes(page) && (
            <ErrorBoundary key={`${mline}-${page}`}><Dashboard key={`${mline}-${page}`} line={mline} onLineChange={changeLine} embedded pageProp={page} /></ErrorBoundary>
          )}
          {page === 'formulas' && (
            <ErrorBoundary key="formulas"><Suspense fallback={PAGE_FALLBACK}><FormulasPage /></Suspense></ErrorBoundary>
          )}
          {!MAIN_PAGE_IDS.includes(page) && (
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm py-16 px-4 text-center text-fs-14 font-semibold text-slate-600">
              Main (all lines) includes <b>Overview</b>, <b>OLE</b>, <b>Line target method</b>, <b>Target rule & check</b>, <b>AI analysis</b>, <b>Target methods A/B/C/D</b>, <b>Model analysis</b>, <b>Model explorer</b> and <b>Control charts</b>. For the other pages, select Line 1–4 above.
            </div>
          )}
        </main>
      </div>
      {/* 23-11-2026: a model made today without a cycle time asks for it (admin) */}
      <MissingCycleWatch onOpenMaster={() => setPage('master')} />
    </div>
  );
}

/* ───────────── Single-line dashboard (unchanged behaviour, line comes from the api layer) ───────────── */
function Dashboard({ line, onLineChange, embedded = false, pageProp = null, readOnly = false, ui = null, pagesOverride = null, tvOnly = false, onExitTv = null }) {
  // line server offline → its numbers come from the backup / last saved data (utils/backup.js)
  const [bkState, setBkState] = useState(getBackupState);
  useEffect(() => subscribeBackup(setBkState), []);
  const offlineInfo = bkState[String(line)] || null;
  const apages = pagesOverride || (ui ? adminPages(ui, PAGES, SETUP_PAGE) : PAGES);
  const [pageS, setPage] = useState(() => apages[0].id);
  useOpenPageEvent(setPage, apages.map((p) => p.id));
  const page = pageProp || pageS;
  const [modelsAll] = useSharedState('modelsAll', false, (v) => typeof v === 'boolean');
  const kpiFrame = useKpiFrame(page);   // 15-12-2026: a KPI opened from the KPI page, its KPIs on the left
  // activity log: the page opened on this line (a TV screen is not logged; inside Main the page is noted by Main)
  useActivityPage(tvOnly || embedded ? null : page, apages.find((p) => p.id === page)?.label || page, String(line));
  // pages with their own data (OLE, Dashboard, targets …): the line's scan data is not read / polled while they are open
  const idle = OWN_PERIOD_PAGES.includes(page) || page === 'setup';
  const d = useDashboard({ idle });
  const [cycleMode, setCycleMode] = useState('actual');
  const [expanded, setExpanded] = useState(null);
  const [tv, setTv] = useState(tvFromUrl);
  const openTv = () => { if (!d.live) d.toggleLive(); setTv(true); };
  const an = useAnalytics({
    range: d.range, filters: d.filters, enabled: ANALYTICS_PAGES.includes(page), refreshKey: d.refreshKey, pollMs: d.liveActive ? 60000 : 0,
  });
  // shared on the server for every screen: shift + lunch window, model targets, loss register
  const lsMaster = useLineSettings(String(line));
  // the morning entry of the focus day (supervisor: start, lunch, tea breaks, close) replaces the shift master for that day
  const daySetups = useDaySetups(d.focusDate);
  const daySu = daySetups[`${d.focusDate}|${line}`] || null;
  const dayShift = useMemo(() => setupShift(daySu), [JSON.stringify(daySu)]); // eslint-disable-line react-hooks/exhaustive-deps
  // 20-11-2026: the targets of the method in force on the focus day (target method by date)
  const lsDay0 = useMemo(() => settingsOn(lsMaster, d.focusDate), [lsMaster, d.focusDate]);
  // 27-11-2026: a model of the line with no target in its set takes the master's (Method D lines) — never blank
  const lsDay = useMemo(() => (lsDay0 ? { ...lsDay0, targets: withMasterFallback(lsDay0.targets, String(line), d.models || []) } : lsDay0), [lsDay0, line, d.models]);
  const ls = dayShift ? { ...lsDay, shift: dayShift, daySetup: daySu } : lsDay;
  const reg = useLosses(String(line), d.range?.start, d.range?.end);
  // 11-12-2026 (plant: "hourly analysis ka target plant efficiency se match kyu nahi"): the Hourly matrix counts every day
  // with ITS morning-entry shift and ITS targets (method by date + the master's cycle of that day), as Plant Efficiency
  const [hrSetups, setHrSetups] = useState({});
  useEffect(() => {
    if (page !== 'hourly' || !d.range?.start || !d.range?.end) return undefined;
    let off = false;
    api.oleEntries(d.range.start, d.range.end).then((j) => { if (!off) setHrSetups(j?.setup || {}); }).catch(() => {});
    return () => { off = true; };
  }, [page, d.range?.start, d.range?.end, line]);
  const hourShiftOn = useCallback((date) => shiftOfDay(hrSetups, date, String(line), lsMaster?.shift) || ls.shift, [hrSetups, line, lsMaster, ls.shift]); // eslint-disable-line react-hooks/exhaustive-deps
  const hourTargetsOn = useMemo(() => {
    const memo = new Map();
    return (date) => {
      if (memo.has(date)) return memo.get(date);
      let tg = settingsOn(lsMaster, date)?.targets || {};
      for (const m of d.models || []) {
        if (!m || m.mmId == null || Number(tg?.[String(m.mmId)]?.cycle) > 0) continue;
        const c = masterTargetOf(String(line), m, date);
        if (c > 0) tg = { ...tg, [String(m.mmId)]: { cycle: c, model: m.model, company: m.companyTitle || m.company || '', method: 'D', from: 'master' } };
      }
      memo.set(date, tg);
      return tg;
    };
  }, [lsMaster, d.models, line]);
  const [editor, setEditor] = useState(null);   // { tab, focus }
  // scans inside the lunch window, per day and hour: the hourly matrix shows lunch as its own row
  const [lunchCounts, setLunchCounts] = useState(null);
  const lunchDone = React.useRef('');
  useEffect(() => {
    const ls0 = ls.shift?.lunchStart, le0 = ls.shift?.lunchEnd;
    if (!d.range || !ls0 || !le0) { setLunchCounts(null); lunchDone.current = ''; return undefined; }
    const key = JSON.stringify([d.range.start, d.range.end, ls0, le0, d.filters?.companyId, d.filters?.mmId, d.refreshKey]);
    if (idle || lunchDone.current === key) return undefined;   // not needed on an own-data page / already read
    lunchDone.current = key;
    let alive = true, got = false;
    setLunchCounts(null);
    api.windowCounts(d.range.start, d.range.end, ls0, le0, { companyId: d.filters?.companyId, mmId: d.filters?.mmId })
      .then((j) => { if (alive) { got = true; setLunchCounts(j?.days || {}); } })
      .catch(() => { if (alive) setLunchCounts(null); lunchDone.current = ''; });
    return () => { alive = false; if (!got) lunchDone.current = ''; };
  }, [d.range?.start, d.range?.end, ls.shift?.lunchStart, ls.shift?.lunchEnd, d.filters?.companyId, d.filters?.mmId, d.refreshKey, idle]); // eslint-disable-line react-hooks/exhaustive-deps
  // 01-01-2027 (plant: "Model master jo hamne liya tha wahi use ho std cycle me"): ONE standard on every one-line page — the Std CT of the
  // Model master (the targets in force of the line; utils/stdRef). The takt / standard typed in each browser is gone.
  const stdKey = JSON.stringify(Object.entries(ls.targets || {}).map(([k, v]) => [k, v?.cycle || 0]));
  // a model the line's set misses (its model list came late) takes the master's cycle straight away, as Plant Efficiency does
  const stdTg = useMemo(() => withMasterFallback(ls.targets, String(line), d.models || []), [stdKey, line, d.models]); // eslint-disable-line react-hooks/exhaustive-deps
  const stdAll = useMemo(() => stdRef(stdTg, [...(d.modelData?.models || []), ...(d.modelData?.lowVolumeModels || [])]), [stdTg, d.modelData]);
  const stds = stdAll.models;
  const pick = (id) => d.changeModel(id);
  const doExport = () => exportWorkbook({
    range: d.range, focusDate: d.focusDate, filters: d.filters, settings: { std: stdAll, shift: ls.shift, pe: peV }, summary: d.summary, daily: d.daily, modelData: d.modelData, analytics: an.data,
    companyName: d.companies.find((c) => c.CompanyId === d.companyId)?.CompanyTitle, modelName: d.models.find((m) => m.mmId === d.mmId)?.model,
  });
  // 26-12-2026 (plant: "cycle time sab jagah same ho — Plant Efficiency wala"): the one-line pages that name a model's cycle
  // show the cycle of Plant Efficiency for this line and period — read only on those pages (PeCycleSource below). Until it has
  // come the cycle is left open ('…'), never the scans' own mean first and another number after.
  // 01-01-2027: + the target, Std CT and Actual CT of the day and of the period (utils/peCycle peView), of the company / model filtered
  const peOn = PE_PAGES.has(page) && !!d.range?.start && !!d.range?.end;
  const [peRead, setPeRead] = useState(null);
  const peOnly = useMemo(() => (d.companyId || d.mmId ? new Set([...(d.modelData?.models || []), ...(d.modelData?.lowVolumeModels || [])].map((m) => String(m.mmId))) : null), [d.companyId, d.mmId, d.modelData]);
  const peV = useMemo(() => peView(peOn ? peRead : null, String(line), peOnly), [peOn, peRead, line, peOnly]);
  // the line's Std CT: as on Plant Efficiency; when the line could not be read, the master's cycles weighted by qty
  const std = useMemo(() => ({ ...stdAll, line: peV.total ? peV.total.std : peV.state === 'error' ? stdAll.line : null }), [stdAll, peV]);
  const peModels = useMemo(() => {
    const list = d.modelData?.models;
    if (!peOn || !list) return list;
    return list.map((m) => ({ ...m, peCycle: peV.actOf ? peV.actOf(m) : null }));
  }, [peOn, peV, d.modelData]);
  const stdS = useMemo(() => ({ ...DEFAULT_SETTINGS, stdSec: stdAll.line, models: stds, shift: ls.shift }), [stdAll, stds, ls.shift]);
  const analysis = useMemo(
    () => computeAnalysis({ summary: d.summary, models: peModels, rejection: d.rejection, settings: stdS, focusDate: d.focusDate, pe: peV.days[d.focusDate] || null }),
    // lastUpdated re-evaluates 'now' (live position) on every refresh
    [d.summary, peModels, d.rejection, stdS, d.focusDate, d.lastUpdated, peV]
  );

  const lossCalc = useMemo(
    () => buildHourLoss({ summary: d.summary, models: d.modelData?.models, low: d.modelData?.lowVolumeModels, stds, settings: stdS, focusDate: d.focusDate }),
    // lastUpdated keeps the running hour's elapsed time fresh in live mode
    [d.summary, d.modelData, stds, stdS, d.focusDate, d.lastUpdated]
  );
  const rangeEntries = reg.entries;
  const dayEntries = useMemo(() => reg.entries.filter((e) => e.date === d.focusDate), [reg.entries, d.focusDate]);
  const lossMinByModel = useMemo(() => {
    const o = {}; rangeEntries.forEach((e) => { if (e.mmId != null) o[e.mmId] = (o[e.mmId] || 0) + e.minutes; }); return o;
  }, [rangeEntries]);
  const dayTotal = useMemo(() => (d.summary?.hours ? d.summary.hours.reduce((a, h) => a + (Number(h.quantity) || 0), 0) : null), [d.summary]);
  const liveRow = useMemo(() => {
    const r = lossCalc?.rows || [];
    return [...r].reverse().find((x) => x.qty > 0) || r[r.length - 1] || null;
  }, [lossCalc]);
  // running model: today = the model of the last scan (live); an older day = the biggest model of its last production hour
  const isToday = d.focusDate === todayStr();
  const liveRun = useRunningModel(String(line), isToday && (d.live || page === 'hourly') && !OWN_PERIOD_PAGES.includes(page) && page !== 'setup');
  const runningModel = useMemo(() => {
    if (isToday && liveRun?.model) return liveRun;
    const m = liveRow?.models?.[0];
    if (!m) return null;
    return { mmId: m.mmId, model: m.model, company: d.models.find((x) => String(x.mmId) === String(m.mmId))?.companyTitle || '' };
  }, [isToday, liveRun, liveRow, d.models]);
  const runTarget = targetOf(ls.targets, runningModel?.mmId);
  // lunch scans of the focus day per hour (null while unknown)
  const lunchDay = useMemo(() => (lunchCounts ? (lunchCounts[d.focusDate] || {}) : null), [lunchCounts, d.focusDate]);
  const avgCycleById = useMemo(() => Object.fromEntries((d.modelData?.models || []).filter((m) => m.avgActualCycleSeconds > 0).map((m) => [String(m.mmId), Number(m.avgActualCycleSeconds)])), [d.modelData]);
  const todayIds = useMemo(() => new Set((d.summary?.hours || []).flatMap((h) => (h.models || []).map((m) => String(m.mmId)))), [d.summary]);
  // AI analysis (offline): one context from the data already on screen
  const aiCtx = useMemo(() => (page === 'ai' && d.summary ? aiContext({
    line: String(line), focusDate: d.focusDate, now: serverNow(), summary: d.summary, days: d.daily?.days, matrix: d.matrix,
    models: peModels, rejection: d.rejection, shift: ls.shift, targets: ls.targets, losses: reg.entries,
    lunchByHour: lunchDay, running: isToday ? liveRun : null,
  }) : null), [page, line, d.focusDate, d.summary, d.daily, d.matrix, peModels, d.rejection, ls.shift, ls.targets, reg.entries, lunchDay, isToday, liveRun, d.lastUpdated]);
  // target pieces of every hour (same maths as the hour-by-hour table): drawn next to the bars in TV mode
  const hourPlan = useMemo(() => {
    if (!d.summary?.hours) return null;
    const now = serverNow();
    // offline line shown from saved data: its targets run up to the time of that data, not up to now
    const up = offlineInfo?.upTo || '';
    const nowMin = d.focusDate === todayStr()
      ? (offlineInfo && up.slice(0, 10) === d.focusDate ? Number(up.slice(11, 13)) * 60 + Number(up.slice(14, 16)) : (() => {
        // 15-12-2026 (plant): a line with no scan for 20 min or more has stopped — today's target ends at its last scan
        const n = now.getHours() * 60 + now.getMinutes();
        const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(String(liveRun?.lastScan || ''));
        const last = m && m[1] === d.focusDate ? Number(m[2]) * 60 + Number(m[3]) + 1 : null;
        const closeM = ls.shift ? normShift(ls.shift).end : null;   // stopped within 10 min of the closing time: closed at once
        return last != null && (n - last >= 20 || (closeM != null && last >= closeM - 10 && n - last >= 2)) ? last : n;   // 16-12-2026: Shift close (Morning entry) — from 10 min before it, or after it
      })())
      : null;
    return hourPlanOf({ hours: d.summary.hours, shift: ls.shift, targets: ls.targets, nowMin, fallbackCycle: runTarget, lunchByHour: lunchDay });
  }, [d.summary, ls.shift, ls.targets, runTarget, lunchDay, d.focusDate, d.lastUpdated, offlineInfo, liveRun?.lastScan]); // eslint-disable-line react-hooks/exhaustive-deps
  const hourTargets = hourPlan?.targets || null;
  // 11-12-2026 (plant: "plan pdh jaye to show kr do", TV login too): the day's Assembly plan of this line when one is entered
  const [asmPlan1, setAsmPlan1] = useState(null);
  useEffect(() => {
    const day = d.focusDate;
    if (!day) { setAsmPlan1(null); return undefined; }
    let off = false;
    const read = () => api.olePlan(day).then((r) => { if (!off) setAsmPlan1(r?.plan?.date === day ? r.plan : null); }).catch(() => {});
    read(); const id = setInterval(read, 60000);
    return () => { off = true; clearInterval(id); };
  }, [d.focusDate]);
  const dayPlan1 = useMemo(() => {
    if (!asmPlan1) return null;
    const now = serverNow();
    const nowMin = d.focusDate === todayStr() ? now.getHours() * 60 + now.getMinutes() : null;
    return dayPlanOf({ rows: asmPlan1.rows, line: Number(line), made: dayTotal || 0, shift: ls.shift, nowMin });   // 16-12-2026: no safety qty — the line total is the sum of its rows
  }, [asmPlan1, line, dayTotal, ls.shift, d.focusDate, d.lastUpdated]); // eslint-disable-line react-hooks/exhaustive-deps
  // the line's live card (animation, tiles, hourly bars): Overview page and TV mode
  const modelCompany = useMemo(() => Object.fromEntries((d.models || []).map((m) => [String(m.mmId), m.companyTitle || ''])), [d.models]);
  // offline with nothing from today: the live card says OFFLINE instead of showing an older day
  const offlineOld = !!offlineInfo && String(offlineInfo.upTo || '').slice(0, 10) !== todayStr();
  const liveLineEl = offlineOld ? <OfflineToday l={{ name: `Line ${line}`, backup: offlineInfo }} /> : d.summary && (
    <LiveLine total={dayTotal} hourLabel={liveRow ? hourSpanLabel(ls.shift, liveRow.hour) : ''} hourQty={liveRow ? Math.max(0, liveRow.qty - (Number(lunchDay?.[String(liveRow.hour)]) || 0)) : null} model={runningModel?.model || liveRow?.models?.[0]?.model} currentCycle={null} modelCycle={isToday ? runCycleOf(ls.shift, liveRun) : null} run={isToday ? liveRun : null}
      company={runningModel?.company}
      lineId={line} offTimes={[ls.shift?.lunchStart && ls.shift?.lunchEnd ? { start: ls.shift.lunchStart, end: ls.shift.lunchEnd } : null, ...(ls.shift?.breaks || [])].filter((b) => b && b.start && b.end)}
      targetPph={runTarget ? pphOf(runTarget) : null} targetCycle={runTarget}
      hourTarget={liveRow && hourTargets?.[liveRow.hour] != null ? Math.round(Number(hourTargets[liveRow.hour])) : runTarget && liveRow && hourPlan?.noTarget?.[liveRow.hour] ? (hourTargets?.[liveRow.hour] ?? null) : runTarget && liveRow ? Math.round((d.focusDate === todayStr() && liveRow.hour === serverNow().getHours()
        ? workSecInHour(ls.shift, liveRow.hour, serverNow().getHours() * 60 + serverNow().getMinutes()) : workSecInHour(ls.shift, liveRow.hour)) / runTarget) : null}
      avgCycle={realCycleSec(ls.shift, liveRun?.firstScan, liveRun?.lastScan, liveRun?.total) ?? analysis?.kpis?.avgActual} hours={d.summary?.hours} nowHour={liveRow?.hour}
      active={d.liveActive} refreshing={d.loading} updated={fmtTime(d.lastUpdated)} focusDate={d.focusDate} shiftText={ls.shift?.start && ls.shift?.end ? `${ls.shift.start}–${ls.shift.end}` : null}
      lunch={ls.shift?.lunchStart ? { from: ls.shift.lunchStart, to: ls.shift.lunchEnd, qty: lunchDay ? Object.values(lunchDay).reduce((x, y) => x + y, 0) : null } : null}
      intervalSec={refreshSec('dash')} paused={!offlineInfo && !d.live && !!d.focusDate && d.focusDate === d.latestDate} onResume={d.toggleLive} dayPlan={dayPlan1} hourTargets={hourTargets} hourNoTarget={hourPlan?.noTarget || null} offline={offlineInfo} modelCompany={modelCompany} />
  );
  const targetBoard = d.summary && (
    <TargetBoard hours={d.summary.hours} focusDate={d.focusDate} latestDate={d.latestDate} isToday={isToday}
      running={runningModel} models={d.models} settings={ls} filters={d.filters}
      onOpenSettings={readOnly ? null : (tab, focus) => setEditor({ tab, focus })} lunchByHour={lunchDay} line={String(line)} />
  );


  const pageTitle = page === 'setup' ? 'Setup' : idle ? (PAGES.find((p) => p.id === page)?.label ?? '') : `${PAGES.find((p) => p.id === page)?.label ?? ''} · Line ${line}`;   // own-data pages show every line: no line in the title
  const chartHour = d.selected?.date === d.focusDate ? d.selected.hour : null;
  const pickHour = (hour) => d.selectHour(d.focusDate, hour);

  // One definition per panel, reused by the grid and the full-screen modal.
  const panels = {
    trend: d.daily && (
      <DailyTrendChart days={d.daily.days} focusDate={d.focusDate} onSelectDay={d.setFocusDate} />
    ),
    hourly: d.summary && (
      <HourlyChart hours={d.summary.hours} cycleMode={cycleMode} onCycleModeChange={setCycleMode}
        shift={ls.shift} lunchByHour={lunchDay}
        onSelectHour={pickHour} selectedHour={chartHour} />
    ),
    rejection: (
      <RejectionAnalysis data={d.rejection} loading={d.dayLoading} selectedHour={chartHour} onSelectHour={pickHour} />
    ),
    matrix: d.daily && (
      <HourlyMatrixOle line={String(line)} start={d.range?.start} end={d.range?.end} filtered={!!(d.filters?.companyId || d.filters?.mmId)} days={d.daily.days.map((x) => x.date)} matrix={d.matrix} loading={d.rangeLoading}
        selected={d.selected} onSelectCell={d.selectHour} shift={ls.shift} lunchCounts={lunchCounts}
        targets={ls.targets} models={d.modelData?.models} targetsOn={hourTargetsOn} shiftOn={hourShiftOn} lastScan={liveRun?.lastScan || null} lastScanByDay={d.lastScanByDay} />
    ),
    models: (
      <ModelAnalysisTable models={d.modelData?.models} lowVolumeModels={d.modelData?.lowVolumeModels} minQty={d.minQty} shift={ls.shift} std={std} pe={peV} />
    ),
  };

  const shell = (id, className, props = {}) => (
    <PanelShell id={id} title={PANEL_TITLES[id]} onExpand={setExpanded} className={className} {...props}>
      {panels[id]}
    </PanelShell>
  );

  const multi = d.isMultiDay;

  // TV login: only the live line animation, full screen
  if (tvOnly) {
    return (
      <TvStage base={1280} fill title={`Line ${line}`} onClose={onExitTv || (() => {})} closeLabel="Change line">
        {liveLineEl ? React.cloneElement(liveLineEl, { tv: true, title: `Line ${line}` })
          : d.error ? <OfflineToday tv l={{ name: `Line ${line}`, error: d.error, backup: offlineInfo }} />
          : <div className="py-40 text-center text-fs-24 font-bold text-slate-300">Loading Line {line}…</div>}
      </TvStage>
    );
  }

  const MainTag = embedded ? 'div' : 'main';   // one <main> per page: inside the management view the line page is a plain block
  return (
    <div className={embedded ? 'min-w-0' : 'min-h-screen flex bg-dixon-steel text-slate-950 antialiased font-sans'}>
      <LoadingBar active={d.loading} />
      {!embedded && <Sidebar sections={!pagesOverride} page={page} onChange={setPage} focusDate={d.focusDate} loading={d.loading} pages={apages} brand={ui?.brand} folders={ui?.folders} />}

      <div className={embedded ? 'min-w-0 flex flex-col' : 'flex-1 min-w-0 flex flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0'}>
        {embedded ? (
          // management: line buttons 1–4, Excel and live switch above the line's page (no admin controls)
          // one row: line · filters (company, model, dates, quick periods, min pcs) · Excel · TV · live
          // 19-11-2026: in the top bar of the page (as every page's filters), not a card on the page
          <HeaderBar label="Line page filters">
            <div className={segGroup} role="group" aria-label="Line">
              {/* 15-12-2026 (plant: "all lines ka bhi option do"): Model analysis — All lines (every line's models in one table) */}
              {page === 'models' && <button type="button" aria-pressed={!!modelsAll} onClick={() => sharedSet('modelsAll', true)} className={segBtn(!!modelsAll, 'navy')} data-testid="models-all">All lines</button>}
              {LINE_IDS.map((l) => <button key={l} type="button" aria-pressed={String(line) === l && !(page === 'models' && modelsAll)} onClick={() => { sharedSet('modelsAll', false); onLineChange(l); }} className={segBtn(String(line) === l && !(page === 'models' && modelsAll), 'navy')}>{page === 'models' ? `L${l}` : `Line ${l}`}</button>)}
            </div>
            {d.range && !OWN_PERIOD_PAGES.includes(page) && <div className="contents"><FilterBar bare inline hideMinQty={page === 'hourly' || page === 'models'} compact={page === 'hourly' || page === 'models'}
                companies={d.companies} models={d.models} companyId={d.companyId} mmId={d.mmId}
                onCompanyChange={d.changeCompany} onModelChange={d.changeModel}
                range={d.range} onRangeChange={d.changeRange}
                minQty={d.minQtyInput} onMinQtyChange={d.setMinQtyInput} latestDate={d.latestDate}
              /></div>}
            {d.range && !OWN_PERIOD_PAGES.includes(page) && page !== 'hourly' && (
              // outlier settings: a small button that opens them (no extra row on the page)
              <details className="group relative">
                <summary className="lp-field inline-flex h-8 cursor-pointer select-none list-none items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-fs-13 font-semibold text-slate-700 hover:bg-slate-50" aria-label="Outlier settings" title="Outlier settings">{ONE_ROW_PAGES.has(page) ? '⚙' : '⚙ Outliers'}</summary>
                <div className="absolute right-0 top-full z-50 mt-1 w-[min(900px,92vw)] rounded-lg border border-slate-300 bg-white p-1 shadow-2xl">
                  <OutlierBar bare
                    outlier={d.outlier} onChange={d.setOutlier} onReset={() => d.setOutlier(d.outlierDefault)}
                    dayGaps={d.summary?.idleGaps} daySeconds={d.summary?.idleSeconds}
                    rangeGaps={d.daily?.days.reduce((a, x) => a + (x.idleGaps || 0), 0)}
                    rangeSeconds={d.daily?.days.reduce((a, x) => a + (x.idleSeconds || 0), 0)}
                  />
                </div>
              </details>
            )}
            {page === 'models' ? null : ONE_ROW_PAGES.has(page) ? <HeaderActions><ExportBar onExcel={doExport} /></HeaderActions> : <ExportBar onExcel={doExport} />}
            {/* 11-12-2026 (plant: "live ko hatao, sab ek hi top pe"): Hourly Analysis — one row, no TV / live switch here */}
            {!ONE_ROW_PAGES.has(page) && <TvButton onClick={openTv} />}
            {!ONE_ROW_PAGES.has(page) && <LiveControl live={d.live} active={d.liveActive} onToggle={d.toggleLive} lastUpdated={d.lastUpdated} />}
          </HeaderBar>
        ) : (
          <Header stripOptional={idle && page !== 'setup'} title={pageTitle} onRefresh={idle ? () => window.location.reload() : d.refresh} loading={!idle && d.loading}
            extra={<>{/* OLE / Dashboard / targets pages pick their lines on the page: no second line switch in the header */}
              {!idle && <LineSwitch line={line} onChange={onLineChange} />}{!idle && <ExportBar onExcel={doExport} />}{page !== 'hourly' && <TvButton onClick={openTv} />}{!idle && page !== 'hourly' && <LiveControl live={d.live} active={d.liveActive} onToggle={d.toggleLive} lastUpdated={d.lastUpdated} />}</>} />
        )}

        <MainTag className={embedded ? 'w-full flex flex-col gap-3' : 'lp-main relative flex-1 w-full px-3 lg:px-5 py-3 flex flex-col gap-3'} data-page={embedded ? undefined : page} style={!embedded && kpiFrame.side ? { paddingLeft: SIDE_W } : undefined}>
          {page === 'setup' ? <ErrorBoundary key="setup"><Suspense fallback={PAGE_FALLBACK}><SetupPage /></Suspense></ErrorBoundary> : (<>
          <BackupBanner line={line} />
          {!embedded && <KpiTrail page={page} />}
          {d.error && !OWN_PERIOD_PAGES.includes(page) && describeLoadError(d.error).kind !== 'error' && (
            <LineOffline lineName={`Line ${line}`} error={d.error}
              onRetry={() => { d.clearError(); d.refresh(); }}
              otherLines={[...LINE_IDS.filter((x) => x !== String(line)).map((x) => [x, `Line ${x}`]), ['all', 'Main (all lines)']]}
              onPickLine={onLineChange} />
          )}
          {d.error && !OWN_PERIOD_PAGES.includes(page) && describeLoadError(d.error).kind === 'error' && (
            <div className="bg-red-50 border-2 border-red-200 text-red-800 rounded-xl px-3 py-2.5 text-fs-14 font-semibold flex items-center justify-between gap-2 shadow-sm">
              <span className="break-all">{d.error}</span>
              <button type="button" onClick={d.clearError} className="shrink-0 px-2.5 py-1.5 rounded-lg bg-red-100 hover:bg-red-200 font-bold">
                Close
              </button>
            </div>
          )}

          {OWN_PERIOD_PAGES.includes(page) ? null : d.range ? (embedded ? null : (
            // Filters and outlier settings in one compact card (two thin rows). Live status is in the header.
            // 25-11-2026: on a phone the card folds behind one "Filters" line, so the page's numbers come first
            <PhoneFold lead={<div className="mb-2"><LineSwitch line={line} onChange={onLineChange} /></div>} summary={`${line === 'all' ? 'Overall' : `Line ${line}`} · ${d.range.start === d.range.end ? d.range.start.split('-').reverse().join('-') : ddt(`${d.range.start} → ${d.range.end}`)} · ${(d.companies || []).find((c) => String(c.CompanyId) === String(d.companyId))?.CompanyTitle || 'All companies'} · ${(d.models || []).find((m) => String(m.mmId) === String(d.mmId))?.model || 'All models'}`}>
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm divide-y divide-slate-100">
              {!embedded && <FilterBar bare hideMinQty={page === 'hourly'}
                companies={d.companies} models={d.models} companyId={d.companyId} mmId={d.mmId}
                onCompanyChange={d.changeCompany} onModelChange={d.changeModel}
                range={d.range} onRangeChange={d.changeRange}
                minQty={d.minQtyInput} onMinQtyChange={d.setMinQtyInput} latestDate={d.latestDate}
              />}
              {/* 11-12-2026 (plant: "faltu ki chize hatao, clean dashboard"): Hourly Analysis without the outlier row */}
              {page === 'hourly' ? null : embedded ? (
                <details className="group">
                  <summary className="cursor-pointer select-none list-none px-3 py-1.5 text-fs-13 font-bold text-slate-700 hover:bg-slate-50">
                    <span className="inline-block transition-transform group-open:rotate-90">›</span> Outlier settings <span className="font-normal text-slate-500">(max gap, min gap, idle)</span>
                  </summary>
                  <OutlierBar bare
                    outlier={d.outlier} onChange={d.setOutlier} onReset={() => d.setOutlier(d.outlierDefault)}
                    dayGaps={d.summary?.idleGaps} daySeconds={d.summary?.idleSeconds}
                    rangeGaps={d.daily?.days.reduce((a, x) => a + (x.idleGaps || 0), 0)}
                    rangeSeconds={d.daily?.days.reduce((a, x) => a + (x.idleSeconds || 0), 0)}
                  />
                </details>
              ) : (
              <OutlierBar bare
                outlier={d.outlier} onChange={d.setOutlier} onReset={() => d.setOutlier(d.outlierDefault)}
                dayGaps={d.summary?.idleGaps} daySeconds={d.summary?.idleSeconds}
                rangeGaps={d.daily?.days.reduce((a, x) => a + (x.idleGaps || 0), 0)}
                rangeSeconds={d.daily?.days.reduce((a, x) => a + (x.idleSeconds || 0), 0)}
              />
              )}
            </div>
            </PhoneFold>
          )) : (
            !d.error && !OWN_PERIOD_PAGES.includes(page) && (
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm text-slate-700 text-fs-14 font-semibold py-16 flex items-center justify-center">
                Finding available data…
              </div>
            )
          )}

          {d.range && !d.summary && !d.error && !OWN_PERIOD_PAGES.includes(page) && (
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm text-slate-700 text-fs-14 font-semibold py-16 flex items-center justify-center">
              Loading dashboard…
            </div>
          )}

          {OWN_PERIOD_PAGES.includes(page) && (
            // OLE pages read the line databases / backup themselves for their own period: they do not wait for the scan data above
            <ErrorBoundary key={page}><Suspense fallback={PAGE_FALLBACK}>
              {KPI_NAV.has(page) && <KpiTrail page={page} nav={<KpiNav page={page} can={(id) => apages.some((p) => p.id === id)} />} />}
              {page === 'dash' && <DashboardPage onOpen={setPage} canOpen={apages.map((p) => p.id)} />}
              {page === 'oleview' && <OleOverviewPage onOpen={setPage} canOpen={apages.map((p) => p.id)} />}
              {page === 'oleformula' && <OleOverviewPage key="oleformula" formulasOnly onOpen={setPage} canOpen={apages.map((p) => p.id)} />}
              {page === 'olecal' && <OleCalendarPage />}
              {page === 'olea' && <AvailabilityFocusPage />}
              {page === 'adash' && <FactorDashboardPage key="A" factor="A" />}
              {page === 'pdash' && <FactorDashboardPage key="P" factor="P" />}
              {page === 'lossrs' && <LossCostPage />}
              {['mpdiff', 'uphcov', 'schedadh'].includes(page) && <LossCostPage key={page} view={page} />}
              {page === 'ctmodel' && <Suspense fallback={PAGE_FALLBACK}><TaktCyclePage /></Suspense>}
              {page === 'capamonth' && <Suspense fallback={PAGE_FALLBACK}><MonthlyCapaPage /></Suspense>}
              {page === 'fpaaudit' && <Suspense fallback={PAGE_FALLBACK}><FpaAuditPage /></Suspense>}
              {page === 'skillmx' && <Suspense fallback={PAGE_FALLBACK}><SkillMatrixPage /></Suspense>}
              {page === 'mpstation' && <Suspense fallback={PAGE_FALLBACK}><ManStationPage /></Suspense>}
              {page === 'mpkpi' && <Suspense fallback={PAGE_FALLBACK}><MpKpiPage /></Suspense>}
              {page === 'mphub' && <Suspense fallback={PAGE_FALLBACK}><ManpowerHubPage /></Suspense>}
              {page === 'otpage' && <Suspense fallback={PAGE_FALLBACK}><OvertimePage /></Suspense>}
              {page === 'abspage' && <Suspense fallback={PAGE_FALLBACK}><AbsentPage /></Suspense>}
              {page === 'labourcost' && <Suspense fallback={PAGE_FALLBACK}><LabourCostPage /></Suspense>}
              {page === 'budget' && <Suspense fallback={PAGE_FALLBACK}><BudgetPage /></Suspense>}
              {page === 'bdlive' && <Suspense fallback={PAGE_FALLBACK}><BudgetLivePage /></Suspense>}
              {page === 'bddash' && <Suspense fallback={PAGE_FALLBACK}><BudgetDashPage /></Suspense>}
              {page === 'bdpeople' && <Suspense fallback={PAGE_FALLBACK}><BudgetPeoplePage /></Suspense>}
              {page === 'bdrevs' && <Suspense fallback={PAGE_FALLBACK}><BudgetRevsPage /></Suspense>}
              {page === 'bdmodel' && <Suspense fallback={PAGE_FALLBACK}><BudgetModelPage /></Suspense>}
              {page === 'bdrules' && <Suspense fallback={PAGE_FALLBACK}><BudgetRulesPage /></Suspense>}
              {page === 'bdmis' && <Suspense fallback={PAGE_FALLBACK}><BudgetMisPage /></Suspense>}
              {page === 'bdentry' && <Suspense fallback={PAGE_FALLBACK}><BudgetEntryPage /></Suspense>}
              {page === 'kpiall' && <Suspense fallback={PAGE_FALLBACK}><KpiOverviewPage /></Suspense>}
              {page === 'firsthour' && <FirstHourPage />}
              {KPI_PAGE_IDS.includes(page) && (page === 'kpimnt' ? <MaintKpiPage /> : <KpiGroupPage key={page} page={page} />)}
              {page === 'kpisetup' && <KpiSetupPage />}
              {page === 'escsetup' && <EscalationSetupPage />}
              {page === 'station' && <StationPage />}
              {page === 'scanst' && <ScanStationPage />}
              {page === 'trace' && <TracePage />}
              {page === 'trlive' && <TraceLivePage />}
              {page === 'trsup' && <TraceSupervisorPage />}
              {page === 'trsetup' && <TraceSetupPage />}
              {page === 'mntsys' && <MaintenanceSysPage />}
              {MNT_ORDER.includes(page) && <MaintenancePage key={page} page={page} />}
              {page === 'escdash' && <EscalationDashPage />}
              {page === 'mpwsys' && <ManpowerSysPage />}
              {page === 'live' && <MainLive key="live" />}
              {page === 'live2' && <MainLive key="live2" lines={LIVE2_LINES} />}
              {page === 'olep' && <PerformanceFocusPage />}
              {page === 'oleq' && <QualityFocusPage />}
              {page === 'olemonth' && <OleMonthlyPage />}
              {page === 'entrydash' && <EntryDashboardPage onOpen={setPage} canOpen={apages.map((p) => p.id)} />}
              {page === 'oledrill' && <OleDrillPage />}
              {page === 'master' && <ModelMasterPage readOnly={readOnly} />}
              {page === 'reports' && !readOnly && <ReportsPage />}
              {page === 'repcmp' && !readOnly && <ReportComparePage />}
              {page === 'universe' && !readOnly && <ModelUniversePage />}
              {page === 'capa' && !readOnly && <CapaRegisterPage />}
              {page === 'ole' && <OlePage />}
              {page === 'oleentry' && <LossEntryPage canEdit={!readOnly} isAdmin={!readOnly} />}
              {page === 'qentry' && <QualityEntryPage canEdit={!readOnly} isAdmin={!readOnly} />}
              {page === 'qverify' && <QualityVerifyPage canVerify={!readOnly} />}
              {page === 'lqentry' && <LossQualityEntryPage canEdit={!readOnly} isAdmin={!readOnly} />}
              {page === 'rca' && <RcaPage isAdmin={!readOnly} />}
              {(page === 'capaday' || page === 'idleday' || page === 'perfday') && <DailyCapaPage key={page} kind={page === 'capaday' ? 'rework' : page === 'perfday' ? 'perf' : 'idle'} isAdmin={!readOnly} />}
              {page === 'capatrack' && <CapaTrackerPage isAdmin={!readOnly} />}
              {page === 'capaverify' && <CapaVerifyPage isAdmin={!readOnly} />}
              {page === 'daily' && <MorningEntryPage />}
              {page === 'asmplan' && <AssemblyPlanPage />}
              {page === 'kpientry' && <KpiEntryPage />}
              {page === 'kpidash' && <KpiDashboardPage />}
              {page === 'rwkdash' && <ReworkDashboardPage />}
              {page === 'serials' && <SerialsPage />}
              {page === 'custprod' && <CustomerProductionPage />}
              {page === 'qdash' && <QualityDashboardPage onOpen={setPage} canOpen={apages.map((p) => p.id)} />}
              {page === 'capadash' && <Suspense fallback={PAGE_FALLBACK}><CapaDashboardPage /></Suspense>}
              {page === 'rcadash' && <RcaDashboardPage onOpen={setPage} canOpen={apages.map((p) => p.id)} />}
              {page === 'lossan' && <LossAnalysisPage onOpen={setPage} canOpen={apages.map((p) => p.id)} />}
              {(page === 'rejan' || page === 'rwkan') && <QualityAnalysisPage key={page} kind={page === 'rejan' ? 'reject' : 'rework'} onOpen={setPage} canOpen={apages.map((p) => p.id)} />}
              {page === 'quality' && <QualityPage isAdmin={!readOnly} />}
              {page === 'targetcheck' && <TargetCheckPage fixedLine={String(line)} canEdit={!readOnly} />}
              {page === 'linetargets' && <LineTargetsPage canEdit={!readOnly} />}
              {page === 'methodplan' && !readOnly && <MethodPlanPage canEdit />}
              {page === 'tunnel' && !readOnly && <TunnelPage />}
              {page === 'ipmap' && !readOnly && <DeviceMapPage />}
              {page === 'mntsap' && <MntSapPage part="sap" />}
              {page === 'dept' && <Suspense fallback={PAGE_FALLBACK}><DeptPage /></Suspense>}
              {page === 'livemaster' && !readOnly && <LiveMasterPage />}
              {page === 'hvir' && !readOnly && <HvirPage />}
              {page === 'versions' && !readOnly && <VersionsPage />}
              {page === 'mesroad' && !readOnly && <MesRoadmapPage />}
              {page === 'adminnotes' && !readOnly && <AdminNotesPage />}
              {page === 'ccm' && !readOnly && <Suspense fallback={PAGE_FALLBACK}><CcmPage /></Suspense>}
              {page === 'ccc' && !readOnly && <Suspense fallback={PAGE_FALLBACK}><CccPage /></Suspense>}
              {page === 'appleads' && !readOnly && <AppLeadsPage />}
              {page === 'worklog' && !readOnly && <WorkRecordPage />}
            </Suspense></ErrorBoundary>
          )}

          {d.summary && !OWN_PERIOD_PAGES.includes(page) && (
            <ErrorBoundary key={page}>
            <Suspense fallback={<div className="bg-white border border-slate-200 rounded-xl shadow-sm py-16 text-center text-fs-14 font-semibold text-slate-600">Loading page…</div>}>
            <div className="grid grid-cols-12 gap-3 items-start">
              {/* ───────── OVERVIEW: full dashboard on one screen ───────── */}
              {page === 'overview' && (
                <>
                  <div className="col-span-12">
                    {/* live card in the MES light colours on the page (TV mode keeps the look chosen on the TV) */}
                    <div data-tv-light="1" style={TV_LOOKS.mes.vars}>{liveLineEl}</div>
                  </div>
                  <div className="col-span-12">{targetBoard}</div>
                  {multi && shell('trend', 'col-span-12', { busy: d.rangeLoading })}
                  {/* the rest lives on its own page — no copies here */}
                  <nav aria-label="More for this line" className="col-span-12 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                    <span className="text-fs-14 font-semibold text-slate-600 mr-1">More for Line {line}:</span>
                    {[['hourly', 'Hourly analysis & loss register'], ['models', 'Model analysis'], ['control', 'Control charts'], ['rejection', 'Rejections']]
                      .filter(([id]) => apages.some((p) => p.id === id))
                      .map(([id, label]) => <button key={id} type="button" onClick={() => setPage(id)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-fs-14 font-semibold text-slate-800 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-800">{label} →</button>)}
                  </nav>
                </>
              )}


              {peOn && <Suspense fallback={null}><PeCycleSource key={`${line}|${d.range.start}|${d.range.end}`} start={d.range.start} end={d.range.end} line={String(line)} onRead={setPeRead} /></Suspense>}
              {page === 'analysis' && (
                <div className="col-span-12">
                  <AnalysisView analysis={analysis} focusDate={d.focusDate} busy={d.dayLoading} reading={peV.state === 'loading'} />
                </div>
              )}

              {page === 'targets' && (
                <div className="col-span-12">
                  <TargetMethodsPage latestDate={d.latestDate} fixedLine={String(line)} />
                </div>
              )}

              {page === 'ai' && (
                <div className="col-span-12 flex flex-col gap-3">
                  {/* 18-12-2026: Dixon AI — every line's numbers on top of the one-line view too */}
                  <Suspense fallback={null}><DixonAiLines /></Suspense>
                </div>
              )}

              {/* Hour-by-hour report: only the hourly matrix, the whole page (no hourly chart, no loss register here) */}
              {page === 'hourly' && shell('matrix', 'col-span-12', { busy: d.rangeLoading })}
              {page === 'rejection' && shell('rejection', 'col-span-12', { scroll: true, busy: d.dayLoading })}
              {page === 'distribution' && <div className="col-span-12"><DistributionPage a={an.data} std={std} loading={an.loading} error={an.error} /></div>}
              {page === 'pareto' && <div className="col-span-12"><ParetoPage a={an.data} pe={peV} loading={an.loading} error={an.error} onPickModel={pick} /></div>}
              {page === 'trends' && <div className="col-span-12"><TrendsPage a={an.data} summary={d.summary} pe={peV} focusDate={d.focusDate} loading={an.loading} error={an.error} /></div>}
              {page === 'control' && (
                <div className="col-span-12">
                  {/* Period, company and model come from the FilterBar above, so the page shows no duplicate filters. */}
                  <ControlChartsPage
                    line={line} companies={d.companies} latestDate={d.latestDate} stds={stds}
                    range={d.range} company={d.companyId} model={d.mmId} onModelChange={d.changeModel}
                  />
                </div>
              )}
              {page === 'stdcycle' && (
                <div className="col-span-12">
                  {/* Own period buttons (2 months default). Model follows the FilterBar model when one is picked. */}
                  <StdCyclePage latestDate={d.latestDate} models={d.models} std={stdAll} mmId={d.mmId} companyId={d.companyId} />
                </div>
              )}
              {page === 'formulas' && <div className="col-span-12"><FormulasPage std={stdAll} shift={ls.shift} outlier={d.outlier} minQty={d.minQty} line={String(line)} /></div>}
              {page === 'explorer' && (
                <div className="col-span-12">
                  {/* period from the filter bar; companies, lines, classes … are chosen on the page (several at once) */}
                  <ModelExplorerPage line={line} latestDate={d.latestDate} range={d.range} />
                </div>
              )}
              {page === 'models' && (
                <div className="col-span-12">
                  <ModelsPage a={an.data} std={std} pe={peV} loading={an.loading} error={an.error} onPickModel={pick} meta={d.models}
                    line={String(line)} range={d.range} companyId={d.companyId} targets={ls.targets}>
                    {shell('models', '', { busy: d.modelLoading ?? d.rangeLoading })}
                  </ModelsPage>
                </div>
              )}
            </div>
            </Suspense>
            </ErrorBoundary>
          )}
          </>)}
        </MainTag>

        {expanded && (
          <MesDrawer title={`${PANEL_TITLES[expanded]}${expanded === 'hourly' ? ` — ${fmtDate(d.focusDate)}` : ''}`} icon={Maximize2} onClose={() => setExpanded(null)} method="fullscreen" canExpand={false} bodyClass="p-4">
            {panels[expanded]}
          </MesDrawer>
        )}

        {editor && (
          <TargetsEditor line={line} tab={editor.tab} focus={editor.focus} models={d.models} avgCycle={avgCycleById} todayIds={todayIds}
            settings={lsMaster} onClose={() => setEditor(null)} />
        )}

        <HourDrawer detail={d.hourDetail} loading={d.hourLoading} onClose={d.closeDrawer} shift={ls.shift} />
        {!readOnly && !embedded && !tvOnly && <MissingCycleWatch />}
        {tv && (
          <TvStage base={1280} fill title={`Line ${line}`} onClose={() => setTv(false)}>
            {liveLineEl ? React.cloneElement(liveLineEl, { tv: true, title: `Line ${line}` })
          : d.error ? <OfflineToday tv l={{ name: `Line ${line}`, error: d.error, backup: offlineInfo }} />
          : <div className="py-40 text-center text-fs-24 font-bold text-slate-300">Loading Line {line}…</div>}
          </TvStage>
        )}
      </div>
    </div>
  );
}

/* ───────────── management login: the pages the admin chose on the Setup page (read only) ───────────── */
const LINE_PAGE_IDS = new Set(MGMT_CATALOG.filter((p) => p.kind === 'line').map((p) => p.id));
function ManagementView() {
  useActivityLogout();   // activity log: this login's log out
  const { ui, loaded } = useUiSettings();
  const me = useAuth();   // a line login the admin allowed fills the OLE entries of its lines
  // Line 1–4 at the top: that line's full dashboard, the same pages the admin sees (read only). Main: the management pages.
  const [view, setView] = useState(() => (tvFromUrl() ? getLine() : 'all'));   // ?tv=2 opens Line 2 on the TV
  const [tv, setTv] = useState(() => tvFromUrl() && getLine() === 'all');
  const changeView = (l) => { setLine(l === 'all' ? 'all' : l); if (l !== 'all') setMline(l); setView(l); };
  // the OLE page is made for Line 1 & 2: a login without those lines does not get it
  // the pages turned on in Setup; Loss entry is read only for a login that may not fill (Users and passwords)
  // a login can have its own page list (Setup → Users & logins); otherwise the pages of Setup → Management view.
  // Every page counts only when it is ticked: Loss entry does not bring Quality entry with it (and the other way round).
  const own00 = Array.isArray(me?.pages) && me.pages.length ? me.pages : null;
  // 26-12-2026: a login the admin gave departments to (Attendance & people → Users & departments) gets that page in its menu
  const [deptN, setDeptN] = useState(0);
  useEffect(() => { let on = true; if (me?.role === 'management') api.budgetMy().then((j) => { if (on) setDeptN(j?.mgr ? 0 : (j?.depts || []).length); }).catch(() => {}); return () => { on = false; }; }, [me?.user]); // eslint-disable-line react-hooks/exhaustive-deps
  const own0 = own00; const msOn = msForLogin(own00, me?.rights);   // 28-12-2026: Man / Station only when given
  // 31-12-2026 (plant): a login with a department always has the page of its department, and opens on it (one that fills the entries of a line keeps its own home)
  // 31-12-2026 14:32 (plant: "single page hai to sirf wahi khulna chahiye"): with its own page list only when the page is ticked there
  const myDept = !!me?.dept && (!own0 || (own0.includes('dept') && !own0.includes(KPI_ONLY_FLAG)));
  const own1 = own0 ? [...new Set([...own0, ...(deptN ? ['bdentry'] : [])])] : own0;
  // 19-12-2026: a login with Budget vs actual also gets the budget pages made from it (dashboard, people & punches, revisions)
  const own = withMnt(own1 && own1.includes('bdlive') ? [...new Set(own1.flatMap((id) => (id === 'bdlive' ? ['bddash', 'bdlive', 'bdpeople', 'bdrevs', 'bdmodel', 'bdrules', 'bdmis'] : [id])))] : own1);   // 28-12-2026: “Maintenance” brings its pages
  // 15-12-2026 (plant: "ek login us type ka banao, bas KPI dikhe, sidebar hata kar full screen"): a KPI-only login — no side
  // menu, the KPI page full screen; its KPIs open their pages in the KPI frame (KpiTrail)
  const kpiOnly = !!own?.includes(KPI_ONLY_FLAG);
  // a KPI-only login always gets the KPI page, the 7 area pages and the pages its KPIs open (whatever its own list holds) —
  // straight from the page catalogue, not the Management view list
  const kpiPages = kpiOnly ? MGMT_CATALOG.filter((c) => !RETIRED_PAGES.has(c.id) && (c.id === 'kpiall' || KPI_AREA_IDS.includes(c.id) || KPI_ONLY_PAGES.includes(c.id))) : null;
  const base = kpiPages || (own ? mgmtPages({ ...ui, management: { ...ui.management, pages: ui.management.pages.map((p) => ({ ...p, on: own.includes(p.id) })) } }) : mgmtPages(withMs(ui, [...(msOn ? ['mpstation'] : []), ...(deptN ? ['bdentry'] : []), ...(myDept ? ['dept'] : []), ...(withMnt(ui.management.pages.filter((p) => p.on).map((p) => p.id).filter((id) => id === 'maint' || id === 'mntsys')) || []).filter((id) => id !== 'mntsys')])));
  const pages0 = kpiOnly ? base : base.filter((p) => !['ole', 'daily', 'qdash', 'adash', 'pdash', 'lossrs', 'mpdiff', 'uphcov', 'ctmodel', 'capamonth', 'fpaaudit', 'skillmx', 'mpstation', 'mpkpi', 'mphub', 'otpage', 'abspage', 'labourcost', 'kpiall', 'schedadh', 'firsthour', 'rwkdash', 'rcadash', 'kpidash', 'kpientry', 'lqentry', 'oleentry', 'qentry', 'qverify', 'rca', 'capaday', 'idleday', 'perfday', 'capatrack', 'capaverify', 'lossan', 'rejan', 'rwkan', 'dash', 'oleview', 'oleformula', 'olea', 'olep', 'oleq', 'olecal', 'olemonth', 'entrydash', 'oledrill', 'quality'].includes(p.id) || OLE_LINES.some((l) => LINE_IDS.includes(l)));
  // Morning entry is the first job of the day: first in the list (and the page a supervisor opens on)
  // 19-12-2026 (plant: "budget only me to sb aana chahiye"): a login with its own page list gets them in its own order and opens on
  // the first of them (Budget only → Budget vs actual); otherwise Morning entry first (the first job of the day)
  const pages = own && !kpiOnly ? [...pages0].sort((a, b) => own.indexOf(a.id) - own.indexOf(b.id))
    : [...pages0.filter((p) => p.id === 'daily'), ...pages0.filter((p) => p.id !== 'daily')];
  // FPY / RTY only for a login that has the Quality page (the admin chooses: Setup → Management view or the login's own pages)
  const seesQuality = pages.some((p) => p.id === 'quality');
  const [pageS, setPageS] = useState(null);                 // null = the home page chosen by the admin
  const home = kpiOnly && pages.some((p) => p.id === 'kpiall') ? 'kpiall' : myDept && !me?.oleEdit ? 'dept' : own && !own.includes(ui.management.home) ? pages[0]?.id : ui.management.home;
  const page = pages.some((p) => p.id === pageS) ? pageS : pages.some((p) => p.id === home) ? home : pages[0]?.id;   // own list: first of it
  const kpiFrame = useKpiFrame(page);   // 15-12-2026: a KPI opened from the KPI page, its KPIs on the left
  const [mline, setMline] = useState(() => (LINE_IDS.includes(getLine()) ? getLine() : LINE_IDS[0]));
  useActivityPage(view === 'all' ? page : null, pages.find((p) => p.id === page)?.label || page, LINE_PAGE_IDS.has(page) ? mline : 'all');   // activity log
  // the api layer must know the line before a line page mounts (also when the home page itself is a line page)
  const wantLine = LINE_PAGE_IDS.has(page) ? mline : 'all';
  if (getLine() !== wantLine) setLine(wantLine);
  const setPage = (p) => { setLine(LINE_PAGE_IDS.has(p) ? mline : 'all'); setPageS(p); };
  useOpenPageEvent(setPage, pages.map((p) => p.id));
  const changeLine = (l) => { setLine(l); setMline(l); };
  const today = useMemo(todayStr, []);
  // one title per screen, in the header: the page and the lines of this login (the page itself has no second title)
  const title = pages.find((p) => p.id === page)?.label || 'Management';   // no '· Line 1 & 2' after the title
  if (view !== 'all') {
    if (getLine() !== view) setLine(view);
    const linePages = adminPages(ui, PAGES, SETUP_PAGE).filter((p) => p.id !== SETUP_PAGE.id);
    return <QualityCtx.Provider value={seesQuality}><Dashboard key={`line-${view}`} line={view} onLineChange={changeView} readOnly ui={ui} pagesOverride={(linePages.length ? linePages : PAGES).filter((p) => p.id !== 'quality' || seesQuality)} /></QualityCtx.Provider>;
  }
  return (
    <div className="min-h-screen flex bg-dixon-steel text-slate-950 antialiased font-sans">
      {tv && <TvStage base={1440} fill title={`Main — ${scopeLabel().toLowerCase() === 'all lines' ? 'all lines' : scopeLabel()}`} onClose={() => setTv(false)}><MainLive tv /></TvStage>}
      {!kpiOnly && <Sidebar page={page} onChange={setPage} focusDate={today} loading={!loaded} pages={pages} brand={ui.brand} folders={ui.folders} />}
      <div className={`flex-1 min-w-0 flex flex-col ${kpiOnly ? '' : 'pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0'}`}>
        <Header logo={kpiOnly} stripOptional={!kpiOnly} title={kpiOnly ? (page === 'kpiall' ? 'Assembly Lines KPI' : `Assembly Lines KPI · ${title}`) : title} onRefresh={() => window.location.reload()} loading={false}
          extra={kpiOnly ? (
            // 15-12-2026 (plant: "isme sabse upar ek Live lines wala add kar do"): KPI and Live lines at the top
            <span className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="View">
              {[['kpiall', 'All KPIs', 'kpionly-home'], ['live', 'Live lines', 'kpionly-live']].map(([id, l, t]) => <button key={id} type="button" aria-pressed={page === id} onClick={() => { sharedSet('kpiTrail', null); setPage(id); }} className="h-9 px-3 text-fs-13 font-bold" style={page === id ? { background: '#1F3864', color: '#fff' } : { background: '#fff', color: '#334155' }} data-testid={t}>{l}</button>)}
            </span>) : <TvButton onClick={() => setTv(true)} />} />   {/* no Line 1–4 / Main switch for management: its pages are in the sidebar, line pages have their own line buttons */}
        {/* Pages open with a short rise / fade (lp-anim); the live lines keep their own steady look */}
        <main className={`lp-main relative flex-1 w-full px-3 lg:px-5 py-3 flex flex-col gap-3${page === 'overview' || MAIN_LINE_PAGES.includes(page) ? '' : ' lp-anim'}`} data-page={page} style={kpiFrame.side ? { paddingLeft: SIDE_W } : undefined}>
          <BackupBanner line="all" />
          <KpiTrail page={page} />
          <QualityCtx.Provider value={seesQuality}>
          <ErrorBoundary key={page}>
            <Suspense fallback={PAGE_FALLBACK}>
              {page === 'overview' && <CommandView settings={ui.management.oneView} />}
              {page === 'live' && <MainLive />}
              {page === 'live2' && <MainLive key="live2" lines={LIVE2_LINES} />}
              {page === 'summary' && <MainOverview latestDate={today} simple />}
              {page === 'targets' && <TargetMethodsPage latestDate={today} />}
              {page === 'losses' && <LossRecordPage latestDate={today} />}
              {page === 'control' && <ControlChartsPage line="all" companies={[]} latestDate={today} />}
              {page === 'ai' && <DixonAiLines />}
              {page === 'explorer' && <ModelExplorerPage line="all" latestDate={today} />}
              {page === 'targetcheck' && <TargetCheckPage />}
              {page === 'linetargets' && <LineTargetsPage />}
              {KPI_NAV.has(page) && <KpiTrail page={page} nav={<KpiNav page={page} can={(id) => pages.some((p) => p.id === id)} />} />}
              {page === 'dash' && <DashboardPage onOpen={setPage} canOpen={pages.map((p) => p.id)} />}
              {page === 'oleview' && <OleOverviewPage onOpen={setPage} canOpen={pages.map((p) => p.id)} />}
              {page === 'oleformula' && <OleOverviewPage key="oleformula" formulasOnly onOpen={setPage} canOpen={pages.map((p) => p.id)} />}
              {page === 'olecal' && <OleCalendarPage />}
              {page === 'olea' && <AvailabilityFocusPage />}
              {page === 'adash' && <FactorDashboardPage key="A" factor="A" />}
              {page === 'pdash' && <FactorDashboardPage key="P" factor="P" />}
              {page === 'lossrs' && <LossCostPage />}
              {['mpdiff', 'uphcov', 'schedadh'].includes(page) && <LossCostPage key={page} view={page} />}
              {page === 'ctmodel' && <Suspense fallback={PAGE_FALLBACK}><TaktCyclePage /></Suspense>}
              {page === 'hvir' && <Suspense fallback={PAGE_FALLBACK}><HvirPage /></Suspense>}   {/* 15-12-2026: HVIR for a KPI login (read only) */}
              {page === 'capamonth' && <Suspense fallback={PAGE_FALLBACK}><MonthlyCapaPage /></Suspense>}
              {page === 'fpaaudit' && <Suspense fallback={PAGE_FALLBACK}><FpaAuditPage /></Suspense>}
              {page === 'skillmx' && <Suspense fallback={PAGE_FALLBACK}><SkillMatrixPage /></Suspense>}
              {page === 'mpstation' && <Suspense fallback={PAGE_FALLBACK}><ManStationPage /></Suspense>}
              {page === 'mpkpi' && <Suspense fallback={PAGE_FALLBACK}><MpKpiPage /></Suspense>}
              {page === 'mphub' && <Suspense fallback={PAGE_FALLBACK}><ManpowerHubPage /></Suspense>}
              {page === 'otpage' && <Suspense fallback={PAGE_FALLBACK}><OvertimePage /></Suspense>}
              {page === 'abspage' && <Suspense fallback={PAGE_FALLBACK}><AbsentPage /></Suspense>}
              {page === 'labourcost' && <Suspense fallback={PAGE_FALLBACK}><LabourCostPage /></Suspense>}
              {page === 'budget' && <Suspense fallback={PAGE_FALLBACK}><BudgetPage /></Suspense>}
              {page === 'bdlive' && <Suspense fallback={PAGE_FALLBACK}><BudgetLivePage /></Suspense>}
              {page === 'bddash' && <Suspense fallback={PAGE_FALLBACK}><BudgetDashPage /></Suspense>}
              {page === 'bdpeople' && <Suspense fallback={PAGE_FALLBACK}><BudgetPeoplePage /></Suspense>}
              {page === 'bdrevs' && <Suspense fallback={PAGE_FALLBACK}><BudgetRevsPage /></Suspense>}
              {page === 'bdmodel' && <Suspense fallback={PAGE_FALLBACK}><BudgetModelPage /></Suspense>}
              {page === 'bdrules' && <Suspense fallback={PAGE_FALLBACK}><BudgetRulesPage /></Suspense>}
              {page === 'bdmis' && <Suspense fallback={PAGE_FALLBACK}><BudgetMisPage /></Suspense>}
              {page === 'bdentry' && <Suspense fallback={PAGE_FALLBACK}><BudgetEntryPage /></Suspense>}
              {page === 'ccm' && <Suspense fallback={PAGE_FALLBACK}><CcmPage /></Suspense>}
              {page === 'ccc' && <Suspense fallback={PAGE_FALLBACK}><CccPage /></Suspense>}
              {page === 'kpiall' && <Suspense fallback={PAGE_FALLBACK}><KpiOverviewPage /></Suspense>}
              {page === 'firsthour' && <FirstHourPage />}
              {KPI_PAGE_IDS.includes(page) && (page === 'kpimnt' ? <MaintKpiPage /> : <KpiGroupPage key={page} page={page} />)}
              {page === 'kpisetup' && <KpiSetupPage />}
              {page === 'escsetup' && <EscalationSetupPage />}
              {page === 'station' && <StationPage />}
              {page === 'scanst' && <ScanStationPage />}
              {page === 'trace' && <TracePage />}
              {page === 'trlive' && <TraceLivePage />}
              {page === 'trsup' && <TraceSupervisorPage />}
              {page === 'trsetup' && <TraceSetupPage />}
              {page === 'mntsys' && <MaintenanceSysPage />}
              {page === 'mntsap' && <MntSapPage part="sap" />}
              {page === 'dept' && <Suspense fallback={PAGE_FALLBACK}><DeptPage /></Suspense>}
              {MNT_ORDER.includes(page) && <MaintenancePage key={page} page={page} />}
              {page === 'escdash' && <EscalationDashPage />}
              {page === 'mpwsys' && <ManpowerSysPage />}
              {page === 'olep' && <PerformanceFocusPage />}
              {page === 'oleq' && <QualityFocusPage />}
              {page === 'olemonth' && <OleMonthlyPage />}
              {page === 'entrydash' && <EntryDashboardPage onOpen={setPage} canOpen={pages.map((p) => p.id)} />}
              {page === 'oledrill' && <OleDrillPage />}
              {page === 'ole' && <OlePage />}
              {page === 'oleentry' && <LossEntryPage canEdit={!!me?.oleEdit} />}
              {page === 'qentry' && <QualityEntryPage canEdit={!!me?.oleEdit} />}
              {page === 'qverify' && <QualityVerifyPage canVerify />}
              {page === 'lqentry' && <LossQualityEntryPage canEdit={!!me?.oleEdit} />}
              {page === 'reports' && <ReportsPage />}
              {page === 'rca' && <RcaPage myDept={me?.dept || ''} />}
              {page === 'daily' && <MorningEntryPage />}
              {/* 17-12-2026 (plant: "PPC me plan dala, Assembly plan show nahi ho raha"): the page for a management login (PPC) */}
              {page === 'asmplan' && <Suspense fallback={PAGE_FALLBACK}><AssemblyPlanPage /></Suspense>}
              {page === 'kpientry' && <KpiEntryPage />}
              {page === 'kpidash' && <KpiDashboardPage />}
              {page === 'rwkdash' && <ReworkDashboardPage />}
              {page === 'serials' && <SerialsPage />}
              {page === 'qdash' && <QualityDashboardPage onOpen={setPage} canOpen={pages.map((p) => p.id)} />}
              {page === 'custprod' && <CustomerProductionPage />}
              {page === 'capadash' && <Suspense fallback={PAGE_FALLBACK}><CapaDashboardPage /></Suspense>}
              {page === 'rcadash' && <RcaDashboardPage onOpen={setPage} canOpen={pages.map((p) => p.id)} />}
              {(page === 'capaday' || page === 'idleday' || page === 'perfday') && <DailyCapaPage key={page} kind={page === 'capaday' ? 'rework' : page === 'perfday' ? 'perf' : 'idle'} isAdmin={false} />}
              {page === 'capatrack' && <CapaTrackerPage myDept={me?.dept || ''} />}
              {page === 'master' && <ModelMasterPage readOnly />}   {/* 28-11-2026: view only for a management login */}
              {page === 'capaverify' && <CapaVerifyPage isAdmin={false} />}
              {page === 'lossan' && <LossAnalysisPage onOpen={setPage} canOpen={pages.map((p) => p.id)} />}
              {(page === 'rejan' || page === 'rwkan') && <QualityAnalysisPage key={page} kind={page === 'rejan' ? 'reject' : 'rework'} onOpen={setPage} canOpen={pages.map((p) => p.id)} />}
              {page === 'quality' && <QualityPage onOpen={setPage} />}
              {LINE_PAGE_IDS.has(page) && <Dashboard key={`${mline}-${page}`} line={mline} onLineChange={changeLine} embedded readOnly pageProp={page} />}
            </Suspense>
          </ErrorBoundary>
          </QualityCtx.Provider>
        </main>
      </div>
    </div>
  );
}

/* ───────────── root: login first; admin picks the line (remounting reloads everything for that line) ───────────── */
function AdminApp() {
  useActivityLogout();   // activity log: this login's log out
  const [line, setLineState] = useState(getLine);
  const { ui } = useUiSettings();
  const change = (l) => { setLine(l); setLineState(l); }; // api layer must know the line before the new view mounts
  return line === 'all'
    ? <MainView key="all" line={line} onLineChange={change} ui={ui} />
    : <Dashboard key={line} line={line} onLineChange={change} ui={ui} />;
}

/* ───────────── TV login: pick a line once (remembered on this TV), then only its live animation, full screen ───────────── */
const TV_KEY = 'ems.tvline';
function TvApp() {
  if (typeof window !== 'undefined') window.__LP_TV__ = true;   // a TV login: this screen never reloads by itself (utils/versionWatch.js, 12-12-2026)
  const [view, setView] = useState(() => {
    try { const q = new URLSearchParams(window.location.search).get('tv'); if (q === 'main') return 'all'; if (LINE_IDS.includes(q)) return q; } catch { /* old browser */ }
    try { const v = localStorage.getItem(TV_KEY); return v === 'all' || LINE_IDS.includes(v) ? v : null; } catch { return null; }
  });
  const pick = (v) => { if (v) setLine(v); try { if (v) localStorage.setItem(TV_KEY, v); else localStorage.removeItem(TV_KEY); } catch { /* storage blocked */ } setView(v); };
  if (view && getLine() !== view) setLine(view);   // the api layer must know the line before the screen mounts
  if (view === 'all') return <TvStage base={1440} fill title="Main — all lines" onClose={() => pick(null)} closeLabel="Change line"><MainLive tv /></TvStage>;
  if (view) return <Dashboard key={view} line={view} onLineChange={pick} readOnly tvOnly onExitTv={() => pick(null)} />;
  return (
    <div className="min-h-screen bg-blue-950 text-white flex flex-col items-center justify-center gap-8 p-6">
      <div className="text-center">
        <div className="text-fs-34 font-extrabold">TV screen</div>
        <div className="text-fs-18 text-sky-100">Which line does this TV show? It is remembered on this screen.</div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4" role="group" aria-label="Pick the line">
        {[...LINE_IDS.map((l) => [l, `Line ${l}`]), ['all', 'All lines']].map(([k, l]) => (
          <button key={k} type="button" onClick={() => pick(k)} className="rounded-2xl border-2 border-sky-400/50 bg-white/10 px-8 py-6 text-fs-28 font-extrabold hover:bg-sky-500/30 focus-visible:outline focus-visible:outline-4 focus-visible:outline-sky-300">{l}</button>
        ))}
      </div>
      <div className="rounded-xl bg-white px-3 py-2"><UserMenu /></div>
    </div>
  );
}

export default function App() {
  // a management login limited to some lines (lines chosen by the admin) remounts when its lines change
  return <><GlobalBusyBar /><AuthGate>{(auth) => (auth.role === 'admin' ? <AdminApp key={auth.user} /> : auth.role === 'tv' ? <TvApp key={auth.user} /> : <ManagementView key={`${auth.user}|${(auth.lines || []).join()}|${auth.oleEdit ? 1 : 0}|${auth.dept || ''}|${(auth.pages || []).join()}`} />)}</AuthGate></>;
}