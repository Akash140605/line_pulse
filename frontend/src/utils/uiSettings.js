/**
 * Screen setup made by the admin (Setup page, saved on the server in backend/data/ui_settings.json):
 *   management.pages  which pages the management login sees, in which order, with which name
 *   management.home   the page management opens on
 *   management.oneView  what Plant overview shows (sections, KPI tiles, refresh, amber limit)
 *   admin.pages       which pages the admin sidebar shows (Setup is always there)
 *   brand             name and tagline (brand.color = the old sidebar colour, read once into theme.sidebar)
 *   theme             colours, line colours, fonts, text size (utils/themeEngine.js)
 * normalizeUi() mirrors backend/lib/ui.php (ui_clean), so the screens behave the same before the first save.
 */
import { UserCog, Barcode, ScanLine, Search, Activity,
  IndianRupee, UserCheck, GraduationCap, LayoutDashboard, Radio, Building2, Clock, LineChart, Target, ClipboardList, FileSpreadsheet, Boxes, Sparkles, Filter, ShieldAlert, TrendingUp, ListOrdered, ClipboardCheck, Crosshair, Gauge, Timer, Wrench, LayoutGrid, ShieldCheck, CalendarDays, BarChart3, Sunrise, PackageX, RotateCcw, CalendarRange, BadgeCheck, ListChecks, Layers,
  Database,
  Siren,
  Users as UsersIcon, CalendarCheck, UserX, Clock3 } from 'lucide-react';
import { normalizeTheme } from './themeEngine';
import { normalizeRefresh } from './refreshConfig';
import { normalizeNotify, normalizeWelcome } from './notifyConfig';
import { capaHead } from './capaForm';

/** Every page the management login can be given. kind: main = all lines · line = one line at a time (Line 1–4 buttons). */
export const MGMT_CATALOG = [
  { id: 'dash', label: 'Dashboard', icon: LayoutGrid, color: 'text-sky-300', kind: 'main', about: 'Home page of the login: its lines today (production, OLE, stoppage, model running), OLE of the month, losses by department, RCAs pending.' },
  { id: 'overview', label: 'Plant overview', icon: LayoutDashboard, color: 'text-sky-300', kind: 'main', about: 'Whole plant on one screen: KPIs, the four lines, last 7 days, needs attention. Refreshes itself.' },
  { id: 'live', label: 'Live lines [4]', icon: Radio, color: 'text-sky-300', kind: 'main', about: 'The four lines live: today, this hour vs target, cycle, hourly bars.' },
  { id: 'live2', label: 'Live lines [2]', icon: Radio, color: 'text-sky-300', kind: 'main', about: 'Line 1 and Line 2 live in big cards: the running model, today and this hour vs target, the hour bars and the day plan.' },
  { id: 'summary', label: 'All lines summary', icon: Building2, color: 'text-sky-300', kind: 'main', about: 'Period totals, target and loss per line, daily loss matrix, Excel.' },
  { id: 'hourly', label: 'Hourly analysis', icon: Clock, color: 'text-sky-300', kind: 'line', about: 'One line hour by hour against plan, loss register (read only), hourly matrix.' },
  { id: 'control', label: 'Control charts', icon: LineChart, color: 'text-sky-300', kind: 'main', about: 'Control charts and histograms per model (read only).' },
  { id: 'targets', label: 'Target methods', icon: Target, color: 'text-sky-300', kind: 'main', about: 'Method A, B, C and D (Model master) compared, CT summary Excel (no saving).' },
  { id: 'losses', label: 'Loss record', icon: ClipboardList, color: 'text-sky-300', kind: 'main', about: 'Loss reasons recorded by the lines, with filters and Excel.' },
  { id: 'models', label: 'Model analysis', icon: Boxes, color: 'text-sky-300', kind: 'line', about: 'Model-wise quantity, Std CT of the Model master, Actual CT and the cycle by method A, B, C (no saving).' },
  { id: 'ai', label: 'Dixon AI', icon: Sparkles, color: 'text-sky-300', kind: 'main', about: 'Automatic summary, alerts, forecast and questions for all lines.' },
  { id: 'explorer', label: 'Model explorer', icon: Filter, color: 'text-sky-300', kind: 'main', about: 'Filter and compare models across lines.' },
  { id: 'rejection', label: 'Rejections', icon: ShieldAlert, color: 'text-sky-300', kind: 'line', about: 'Rejections of one line by reason and model.' },
  { id: 'trends', label: 'Daily trends & SPC', icon: TrendingUp, color: 'text-sky-300', kind: 'line', about: 'Daily trends and SPC of one line.' },
  { id: 'pareto', label: 'Pareto', icon: ListOrdered, color: 'text-sky-300', kind: 'line', about: 'Pareto of models and losses of one line.' },
  { id: 'ole', label: 'OLE dashboard', icon: Gauge, color: 'text-sky-300', kind: 'main', about: 'OLE dashboard of the login\'s lines: availability × performance × quality per hour, stoppage / rejection / rework with reason and responsible department.' },
  { id: 'lqentry', label: 'Loss & quality', icon: ClipboardList, color: 'text-sky-300', kind: 'main', about: 'One page for both: the lost minutes and the rejection / rework of every hour.' },
  { id: 'qdash', label: 'Quality IPQC dashboard', icon: ClipboardCheck, color: 'text-sky-300', kind: 'main', about: 'One page for quality: qty made against rework, rework % and PPM, dismantled, FPY / RTY against target, RCA pending, the trend, each line, top defects, category, stations, models and hour of the day, with Excel.' },
  { id: 'rwkdash', label: 'Rework dashboard', icon: RotateCcw, color: 'text-sky-300', kind: 'main', about: 'The hourly rework sheet (IPQC) as a dashboard: qty, ₹ loss, dismantled, hour of the day, stage, category, top defects, model, line, and the sheet in the plant layout.' },
  { id: 'capadash', label: 'Daily CAPA dashboard', icon: ClipboardList, color: 'text-sky-300', kind: 'main', about: 'The Daily CAPA points (Rework / Idle time) of a period: pending, saved, closed, overdue, by department and owner, repeat reasons.' },   // 17-12-2026
  { id: 'rcadash', label: 'RCA dashboard', icon: Wrench, color: 'text-sky-300', kind: 'main', about: 'How the departments close their RCAs: pending, submitted, closed, overdue, closure %, days to close, ageing and the oldest open RCAs.' },
  { id: 'kpidash', label: 'KPI dashboard', icon: LayoutGrid, color: 'text-sky-300', kind: 'main', about: 'The SAWM KPI report Summary as a dashboard: production plan vs actual, UPH, UPPH, RTY, manpower line wise, OT, OS&D, WO, TRC / WIP, day-wise trend and summary.' },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet, color: 'text-sky-300', kind: 'main', about: 'Excel reports: HPR, SAWM KPI report, OLE and loss reports.' },
  { id: 'serials', label: 'Serial & carton', icon: Barcode, color: 'text-sky-300', kind: 'main', about: 'Every qty of the day with its serial and carton number, by line and model; live today; Excel download.' },
  { id: 'custprod', label: 'Customer production', icon: Building2, color: 'text-sky-300', kind: 'main', about: 'Qty made per customer and model, day by day, with the lines\' day totals — the plant\'s Customer wise production workbook as a dashboard, and its Excel (Plan / Backlog to fill).' },
  { id: 'oleentry', label: 'Loss entry', icon: ClipboardList, color: 'text-sky-300', kind: 'main', about: 'Lost minutes of every hour with model and reason, and the target of the hour (only logins allowed to fill).' },
  { id: 'qentry', label: 'Quality entry', icon: ClipboardList, color: 'text-amber-300', kind: 'main', about: 'Rejection and rework of every hour with station, model and defect (only logins allowed to fill).' },
  { id: 'qverify', label: 'Quality verification', icon: ClipboardList, color: 'text-emerald-300', kind: 'main', about: 'A second person checks every hour filled in the Quality entry: correct, or wrong with a note (the filler then corrects it).' },
  { id: 'rca', label: 'RCA Entry', icon: Wrench, color: 'text-sky-300', kind: 'main', about: 'Every loss goes to the department of its reason; the department writes and submits the RCA.' },
  { id: 'capaday', label: 'Daily CAPA — rework', icon: ClipboardList, color: 'text-amber-300', kind: 'main', about: 'One day, one line: the top 5 defects (rework + rejection) with department, 6M, root cause, corrective and preventive action, responsibility and target date — marked when RTY is under 97 %. Saved as their RCA.' },
  { id: 'master', label: 'Model master', icon: Database, color: 'text-sky-300', kind: 'main', about: 'Company, model, cycle time and lines of every model — view and export (only the admin changes it).' },
  { id: 'capaverify', label: 'CAPA verification', icon: BadgeCheck, color: 'text-sky-300', kind: 'main', about: 'Checks each CAPA action on the line: the same defect before and after the action, then effective (close) or not effective (reopen); PDF of the form.' },
  { id: 'capatrack', label: 'CAPA loop & follow-up', icon: ListChecks, color: 'text-sky-300', kind: 'main', about: 'The closed CAPA loop of the assembly line: write → action on line → verify → watch 30 days → closed (or redo / came back), with due dates, days late and escalation L1 owner · L2 department head · L3 plant head.' },
  { id: 'capamonth', label: 'Monthly CAPA (PPT)', icon: ClipboardCheck, color: 'text-sky-300', kind: 'main', about: 'The plant\'s Top Defect Action deck month by month: RTY trend, IPQC defects by category, Pareto, top 5 and the CAPA sheet (why-why, action, photos, resp., status) of every category — Download PPT.' },
  { id: 'fpaaudit', label: 'FPA / LPA audit', icon: ClipboardList, color: 'text-sky-300', kind: 'main', about: 'The plant\'s Process audit check sheet (DIX/WM/QAD/05) on the screen: model from the line\'s scans, every check point OK / NG / NA in five rounds (FPA first, LPA 5–9 pm), readings, Checked by, Excel — FPA / LPA results count in KPI 23.' },
  { id: 'skillmx', label: 'COE Skill compliance', icon: GraduationCap, color: 'text-sky-300', kind: 'main', about: 'The skill matrix (Quality Skill Matrix, Nov 2026 and on): required vs present Harvey ball of every skill and person, total, %, Highly Skilled / Skilled, training needs, a record of every month, Excel; the admin keeps it up to date.' },
  { id: 'perfday', label: 'Daily CAPA — performance loss', icon: ClipboardList, color: 'text-sky-300', kind: 'main', about: 'One day, one line: the top 5 performance loss reasons (Loss entry rows of type Performance loss) with department, 6M, root cause, actions, responsibility and target date.' },   // 22-12-2026
  { id: 'idleday', label: 'Daily CAPA — idle time', icon: ClipboardList, color: 'text-sky-300', kind: 'main', about: 'One day, one line: the top 5 idle time reasons with department, 6M, root cause, actions, responsibility and target date. Saved as their RCA.' },
  { id: 'quality', label: 'FPY / RTY yield', icon: ShieldCheck, color: 'text-sky-300', kind: 'main', about: 'First-pass yield and rolled throughput yield of the login\'s lines: by station (LQC, FQC, leak test …), line, model and defect. Off by default — turn it on for the logins that should see it.' },
  { id: 'linetargets', label: 'Line target method', icon: Crosshair, color: 'text-sky-300', kind: 'main', about: 'Which target method each line uses (A / B / C), its effect on target and loss (read only).' },
  { id: 'targetcheck', label: 'Target rule & check', icon: ClipboardCheck, color: 'text-sky-300', kind: 'main', about: 'How every target cycle is worked out (the method of each line + allowance), with self-checks (read only).' },
  { id: 'oleformula', label: 'Efficiency formulas', icon: Gauge, color: 'text-sky-300', kind: 'main', about: 'How every Plant Efficiency number (Availability, Performance, Quality, OLE, RTY) is worked out, with the period\'s own figures — printable.' },
  { id: 'oleview', label: 'Plant Efficiency', icon: Gauge, color: 'text-sky-300', kind: 'main', about: 'Standard management view like the Dixon MES: OLE gauge, availability / performance / quality with their figures, OLE trend with the 85 % benchmark, top loss reasons, departments and lines.' },
  { id: 'lossan', label: 'Loss analysis', icon: BarChart3, color: 'text-sky-300', kind: 'main', about: 'Department-wise loss and reason Pareto (loss minutes, share, cumulative %) of the login\'s lines; click a department for its reasons.' },
  { id: 'rejan', label: 'Rejection analysis', icon: PackageX, color: 'text-sky-300', kind: 'main', about: 'Rejections written on the Loss entry page as a drill-down: defect Pareto, station, line, model, hour, heat map, every entry with its RCA — with the rejection rate (% and PPM of the qty made) and Excel.' },
  { id: 'rwkan', label: 'Rework analysis', icon: RotateCcw, color: 'text-sky-300', kind: 'main', about: 'Rework written on the Loss entry page as a drill-down: defect Pareto, station, line, model, hour, heat map, every entry with its RCA — with the rework rate (% and PPM of the qty made) and Excel.' },
  { id: 'kpientry', label: 'KPI entry', icon: ClipboardCheck, color: 'text-sky-300', kind: 'main', about: 'The SAWM KPI report numbers the scans cannot give: OS&D, BOM value, OT man-hours, open WO, TRC / WIP lying, dismantle.' },
  { id: 'daily', label: 'Morning entry', icon: Sunrise, color: 'text-sky-300', kind: 'main', about: 'Supervisor, every morning: manpower, start, lunch, tea breaks and close time of the line — that day\'s targets, OLE and HPR use it.' },
  { id: 'asmplan', label: 'Assembly plan', icon: ClipboardCheck, color: 'text-sky-300', kind: 'main', about: 'The day\'s assembly plan, model by model and line by line (09-12-2026: a supervisor login enters it for its own lines).' },
  { id: 'adash', label: 'Availability dashboard', icon: Timer, color: 'text-sky-300', kind: 'main', about: 'One page for Availability: planned, run and idle time, stops, line × day, day by day against the target, line by line, idle reasons, departments, models and the hour of the day.' },
  { id: 'lossrs', label: 'Profit & Loss in ₹', icon: TrendingUp, color: 'text-sky-300', kind: 'main', about: 'Every loss in rupees on one screen: availability (idle time), performance (speed loss) and quality (rework, dismantle, rejection), line by line, by department, with the calculation. Rates are the admin\'s.' },   // 30-11-2026
  { id: 'mpdiff', label: 'Manpower: actual vs std', icon: UsersIcon, color: 'text-sky-300', kind: 'main', about: 'Standard manpower against the actual punched in the Morning entry, line by line and day by day, with the man-hours and ₹ of the difference.' },
  { id: 'uphcov', label: 'UPH', icon: Gauge, color: 'text-sky-300', kind: 'main', about: 'Target and actual units per hour of every line-day, and the line-days with production that have no UPH (and why).' },
  { id: 'ctmodel', label: 'Master CT vs Actual CT', icon: Timer, color: 'text-sky-300', kind: 'main', about: 'Every model of every line, company wise: the cycle time of the Model master (today\'s master for every day), the actual cycle time (as on Plant Efficiency) and the gap. Takt = master CT.' },
  { id: 'schedadh', label: 'Schedule adherence', icon: CalendarCheck, color: 'text-sky-300', kind: 'main', about: 'The Assembly plan against what was made, two ways: by quantity and by model mix.' },
  { id: 'firsthour', label: 'First hour production', icon: Clock, color: 'text-sky-300', kind: 'main', about: 'The qty of every line in the first hours of the day, before 09:00 (extra) and 09:00–10:00, day by day — the admin chooses which hours the other logins see (Setup → Access & entry)' },
  // 05-12-2026: the KPI menu — the 38 KPIs of the plant's KPI list, one page per area (KPI setup: admin only)
  { id: 'hvir', label: 'HVIR tests', icon: Gauge, color: 'text-amber-300', kind: 'main', about: '15-12-2026: the electrical safety tests of the HVIR tester (read only) — opened from KPI 21 by a KPI login or a login given this page.' },
  { id: 'kpiall', label: 'KPI', icon: LayoutGrid, color: 'text-sky-300', kind: 'main', about: 'The 7 KPI areas on one page: each area a box with its health and every KPI inside (value, target, on / near / below target); a click opens it on its area page.' },
  { id: 'kpiprod', label: 'KPI · Production', icon: Boxes, color: 'text-sky-300', kind: 'main', about: 'KPI Sr 1–7: target vs actual, hourly, shift-wise and model-wise production, line efficiency, UPH and schedule adherence — value, target and status of the period.' },
  { id: 'kpiline', label: 'KPI · Line performance', icon: Gauge, color: 'text-sky-300', kind: 'main', about: 'KPI Sr 8–11: Master CT vs Actual CT (with the station time study entry), loss minutes, loss in ₹ and OLE.' },
  { id: 'kpiqual', label: 'KPI · Quality', icon: ShieldCheck, color: 'text-sky-300', kind: 'main', about: 'KPI Sr 12–17: FPY, rejection %, rework %, defect Pareto, RCA closure and COPQ (with the scrap entry).' },
  { id: 'kpitest', label: 'KPI · Testing & traceability', icon: Barcode, color: 'text-sky-300', kind: 'main', about: 'KPI Sr 18–23: serial traceability, child part poka-yoke, function / HVIR / leak test results and FPA / LPA — with their entries.' },
  // 08-12-2026: unit traceability — station scan (station PC), search, live line with escalation (setup: admin only)
  { id: 'trsup', label: 'Supervisor desk', icon: UserCog, color: 'text-sky-300', kind: 'main', about: 'Traceability supervisor: every MES station of the line from one PC, the CP / CT / Base / Tub plans and the Assembly plan, and how traceability works.' },
  { id: 'trlive', label: 'Live line (traceability)', icon: Activity, color: 'text-sky-300', kind: 'main', about: 'One line live: every MES station with OK / NG / refused scans, FPY, WIP and time against CT, the open andon calls with their escalation level and who is called next.' },
  { id: 'scanst', label: 'Scan station (TEST)', icon: ScanLine, color: 'text-sky-300', kind: 'main', about: 'The packing scan station (Dixon Scan Station) in the browser: MODEL → SERIAL → CARTON with the line software\'s rules, counters and reports. TEST mode: scans go to the test database only, the line database is only read.' },
  { id: 'station', label: 'Station scan', icon: ScanLine, color: 'text-sky-300', kind: 'main', about: 'The page of an MES station PC (touch monitor + scanner): generate QR, scan parts, marry, test OK / NG, rework, labels, packing, andon call.' },
  { id: 'trace', label: 'Traceability search', icon: Search, color: 'text-sky-300', kind: 'main', about: 'Any QR or serial → the machine, its Tub / Base / CT / CP, every part, test, NG, rework and label with time and operator.' },
  { id: 'maint', label: 'Maintenance', icon: Wrench, color: 'text-amber-300', kind: 'main', about: 'One page for the maintenance team: KPI dashboard (breakdown %, reasons, MTBF, MTTR, PM %, spares) + breakdown tickets, PM due / done, spare stock, and their own masters (machines, PM plan, critical spares). Give it with “fill entries”.' },
  // 28-12-2026: the pages of the menu folder Maintenance — they come with the one tick “Maintenance” (MNT_ORDER)
  { id: 'mntent', label: 'Maintenance entry', icon: ClipboardList, color: 'text-sky-300', kind: 'main', about: 'The day\'s maintenance on one page: breakdowns that are not in the Loss entry, PM done, spare stock.' },
  { id: 'dept', label: 'Department dashboard', icon: Building2, color: 'text-sky-300', kind: 'main', about: 'Every department like Maintenance: the minutes the lines lost because of it day by day, the reasons, the hours, the lines, rejection and rework, what to do now and the CAPA. A login with a department sees only its own.' },   // 29-12-2026
  { id: 'mntsap', label: 'SAP entry', icon: Database, color: 'text-sky-300', kind: 'main', about: 'SAP production orders, FG transfer and scrap posting of the day, with the SAP KPIs they feed.' },
  { id: 'mntbd', label: 'Breakdown % & reasons', icon: Wrench, color: 'text-sky-300', kind: 'main', about: 'Breakdown % day by day and line by line, the Pareto of the reasons the lines wrote (Loss entry, department Maintenance) and every breakdown: solved or not solved.' },
  { id: 'mntrep', label: 'Tickets · MTBF · MTTR', icon: Wrench, color: 'text-sky-300', kind: 'main', about: 'MTBF and MTTR of every line and machine, and the breakdown tickets: raise, attend, running again.' },
  { id: 'mntpm', label: 'Preventive maintenance', icon: Wrench, color: 'text-sky-300', kind: 'main', about: 'PM %: what is due today and overdue from the PM plan, checklist, done.' },
  { id: 'mntsp', label: 'Spare parts', icon: Wrench, color: 'text-sky-300', kind: 'main', about: 'Stock of the critical spares, In / Out / Count, below the minimum.' },
  { id: 'mntms', label: 'Machines & lists', icon: Wrench, color: 'text-sky-300', kind: 'main', about: 'The machines, the PM plan and the critical spares the maintenance KPIs are made from.' },
  { id: 'mntsys', label: 'Maintenance system', icon: Wrench, color: 'text-sky-300', kind: 'main', about: 'Breakdown tickets (raise, attend, close — also from a station andon call), PM due / overdue with checklist, spare stock In / Out with minimum alert. Feeds the Maintenance KPIs.' },
  { id: 'escdash', label: 'Breakdown escalation', icon: Siren, color: 'text-sky-300', kind: 'main', about: 'Every open breakdown of your lines: down time, escalation level reached, who is told and who is next; closed breakdowns with the highest level reached.' },
  { id: 'escsetup', label: 'Escalation matrix', icon: Siren, color: 'text-amber-300', kind: 'main', about: 'The escalation chart: levels, who is told at each level and after how long for each breakdown type, line by line (view; only the admin changes it).' },   // 21-12-2026: own page for a login
  { id: 'mpwsys', label: 'Manpower system', icon: ClipboardList, color: 'text-sky-300', kind: 'main', about: 'Shift deployment station by station with trained / not trained, attendance, absenteeism, OT, and the skill matrix. Feeds the Manpower KPIs.' },
  { id: 'mphub', label: 'Manpower', icon: UsersIcon, color: 'text-orange-300', kind: 'main', about: 'Manpower in one place, six tabs: Units / Man-hour (all manpower KPIs), Man / Station, Skill Compliance, Absenteeism, OT % and Labour Cost / Unit — entry and report of each.' },
  { id: 'abspage', label: 'Absenteeism', icon: UserX, color: 'text-orange-300', kind: 'main', about: 'Absenteeism line by line: standard manpower against the people present (Morning entry) — absent and absent %, entry, report and Excel.' },
  { id: 'otpage', label: 'Overtime (OT)', icon: Clock, color: 'text-orange-300', kind: 'main', about: 'Overtime line by line: OT people × hours, OT man-hours and OT ₹ (double rate after the OT time), OT % of the normal man-hours — entry, report and Excel.' },
  { id: 'mpkpi', label: 'Manpower KPIs', icon: UsersIcon, color: 'text-sky-300', kind: 'main', about: 'Every manpower KPI on one page: units per man-hour, man / station, skill compliance, absenteeism, OT % and labour cost per unit — against their targets, line by line and day by day.' },
  { id: 'mpstation', label: 'Man / Station', icon: UserCheck, color: 'text-sky-300', kind: 'main', about: 'KPI 25: people at every station against its standard manpower — today\'s entry with − / +, the report line-day by line-day (Morning entry when no per-station entry), the station list for the admin.' },
  { id: 'labourcost', label: 'Labour cost / unit', icon: IndianRupee, color: 'text-sky-300', kind: 'main', about: 'KPI 29: man-hours (manpower entry, Morning entry or std manpower) × wage rates ÷ pieces — by line, by day, OT share, the wage rates, Excel.' },
  { id: 'budget', label: 'Budget plan', icon: IndianRupee, color: 'text-sky-300', kind: 'main', about: 'The plant\'s monthly manpower budget (Budget Sheet Nov-26 and on): every department in one table — head count by category, man-hours, OT, wages, OT ₹, extras, month total; change people and rates, add departments, new month as a copy, loading plan, salary rate card, Excel. Admin only.' },
  { id: 'bddash', label: 'Budget dashboard', icon: LayoutDashboard, color: 'text-sky-300', kind: 'main', about: 'The month\'s attendance against the budget on one screen: department filter, KPI tiles, day by day and running total against the budget, Pareto of over-budget ₹, cost, OT hours and absent days; for one department by category and by person.' },
  { id: 'bdpeople', label: 'People & punches', icon: UsersIcon, color: 'text-sky-300', kind: 'main', about: 'Every budget department with its people from the attendance sheet: days as coloured cells, search and filters, a person\'s punch card (shift, IN, OUT, hours, status, OT, ₹ every day).' },
  { id: 'bdrevs', label: 'Revision history', icon: RotateCcw, color: 'text-sky-300', kind: 'main', about: 'Every upload of the month\'s attendance sheet and what it changed: who joined, who left, who changed department, which punches changed on earlier days.' },
  { id: 'bdmodel', label: 'Model cost', icon: Boxes, color: 'text-sky-300', kind: 'main', about: 'Model-wise cost: every line\'s ₹ an hour (budget, else manpower × wage rate) × the Model master cycle time = Std ₹/unit, against the actual cycle time — plan vs actual qty and ₹ model by model, the idle / loss cost of the lines.' },
  { id: 'bdrules', label: 'Shift & wage rules', icon: Clock3, color: 'text-sky-300', kind: 'main', about: 'The shift master (Zeustech Shift Mapping), how a day\'s punches become full day / half day / absent and OT hours, checked against the attendance sheet; HR wage rates a day / hour / OT hour.' },   // 21-12-2026
  { id: 'bdmis', label: 'MIS', icon: ClipboardList, color: 'text-sky-300', kind: 'main', about: 'The monthly MIS of HR — wages, OT, ESIC, EPF and service charges of every person and department, day by day — made up to any day from the attendance sheet, in HR\'s own Excel format.' },   // 26-12-2026
  { id: 'bdlive', label: 'Budget vs actual', icon: IndianRupee, color: 'text-sky-300', kind: 'main', about: 'Live: every department\'s budget of the month against the manpower its supervisor wrote day by day — head count, man-hours, OT hours, ₹, which departments have not written today.' },
  { id: 'bdentry', label: 'Attendance & people', icon: IndianRupee, color: 'text-sky-300', kind: 'main', about: 'The one place the attendance sheet is uploaded; the people of every department, transfers, OT and cost, and which login looks after which department. A department login sees only its own people, day by day (26-12-2026).' },
  { id: 'ccm', label: 'CCM · Cost comparison', icon: IndianRupee, color: 'text-emerald-300', kind: 'main', about: 'Material cost of every model: raw material ₹/kg, currencies, parts and sub-assemblies (PCBA), the BOM of each model and what changed the cost (25-12-2026). Give it to a login only for costing.' },
  { id: 'ccc', label: 'CCC · Customer cost', icon: IndianRupee, color: 'text-emerald-300', kind: 'main', about: 'Customer cost comparison: Dixon\'s machine on one half, the competitor\'s on the other, item by item — several options of each with their own spec and price in ₹, $ or ¥ at the live rate; every change is kept with its effect on the cost (02-01-2027). Give it to a login only for costing.' },
  { id: 'kpiman', label: 'KPI · Manpower', icon: ClipboardList, color: 'text-sky-300', kind: 'main', about: 'KPI Sr 24–29: units per man-hour, man per station, skill compliance, absenteeism, OT % and labour cost per unit — with the manpower entries.' },
  { id: 'kpimnt', label: 'KPI · Maintenance', icon: Wrench, color: 'text-sky-300', kind: 'main', about: 'KPI Sr 30–35: breakdown %, breakdown reasons, MTBF, MTTR, PM % / overdue and critical spares — with the breakdown ticket, PM and spare count entries.' },
  { id: 'kpisap', label: 'KPI · SAP / compliance', icon: Database, color: 'text-sky-300', kind: 'main', about: 'KPI Sr 36–38: production order link, scrap posting and FG transfer to SAP — with their entries.' },
  { id: 'pdash', label: 'Performance dashboard', icon: TrendingUp, color: 'text-sky-300', kind: 'main', about: 'One page for Performance: plan vs actual qty, cycle time vs std, speed loss, line × day, day by day against the target, line by line, every model and the hour of the day.' },
  { id: 'olea', label: 'Availability', icon: Timer, color: 'text-sky-300', kind: 'main', about: 'Deep page of Availability (as the MES): idle time KPIs, reasons Pareto, share by department, when in the day, lines and every reason.' },
  { id: 'olep', label: 'Performance', icon: TrendingUp, color: 'text-sky-300', kind: 'main', about: 'Deep page of Performance (as the MES): lines vs target, Pareto of time lost by model, when it runs slow, models slower than standard.' },
  { id: 'oleq', label: 'OLE quality', icon: ShieldCheck, color: 'text-sky-300', kind: 'main', about: 'Deep page of Quality (as the MES): rejection KPIs, reasons Pareto and share, when it comes, by station, line and model.' },
  { id: 'olecal', label: 'OLE calendar', icon: CalendarDays, color: 'text-sky-300', kind: 'main', about: 'One month as a calendar: the OLE of every day (green 85 % and above, amber 60–85 %, red below) with A · P · Q and qty; a click on a day shows it line by line.' },
  { id: 'entrydash', label: 'Entry dashboard', icon: ListChecks, color: 'text-sky-300', kind: 'main', about: 'What the lines wrote on Loss entry and Quality entry: loss minutes, rejection and rework qty by reason, department and line, every entry with who filled it and when, Excel.' },
  { id: 'oledrill', label: 'OLE drill-down', icon: Layers, color: 'text-sky-300', kind: 'main', about: 'OLE of a period, then Availability, Performance or Quality: line → day → hour → model → what was written, worst first, with the reasons at every step.' },
  { id: 'olemonth', label: 'Monthly OLE', icon: CalendarRange, color: 'text-sky-300', kind: 'main', about: 'One year month by month: OLE per month as bars, OLE · A · P · Q as lines, line-wise OLE, lost time, qty made and rejection % per month, with the month table.' },
];
// 23-11-2026: no separate rejection any more (a piece is reworked or dismantled) — these pages are left out everywhere
// 15-12-2026 (plant: "Manpower or Manpower KPIs same hai, ek rakho"): Manpower KPIs is the first tab of Manpower (mphub), not a page of its own
export const RETIRED_PAGES = new Set(['rejan', 'rejection', 'mpkpi', 'capatrack']);   // 15-12-2026 (plant: "CAPA simple karo"): CAPA loop & follow-up off the menus
export const MGMT_DEFAULT_ON = ['abspage', 'otpage', 'mphub', 'mpkpi', 'mpstation', 'labourcost', 'skillmx', 'fpaaudit', 'capamonth', 'dash', 'overview', 'live', 'summary', 'hourly', 'control', 'targets', 'losses', 'ole', 'oleentry', 'qentry', 'qverify', 'rca', 'capaday', 'idleday', 'perfday', 'capatrack', 'capaverify', 'lossan', 'rejan', 'rwkan', 'qdash', 'oleview', 'oleformula', 'olea', 'olep', 'oleq', 'olecal', 'olemonth', 'oledrill', 'rwkdash', 'rcadash', 'capadash', 'kpidash', 'custprod', 'quality', 'entrydash', 'reports', 'adash', 'pdash', 'lossrs', 'mpdiff', 'uphcov', 'schedadh', 'firsthour', 'live2'];
/** 24-11-2026: the review pages of management, switched on once for a Setup saved before (mgmtV < 2) — mirrors UI_MGMT_REVIEW in ui.php */
export const MGMT_REVIEW = ['dash', 'overview', 'oleview', 'oleformula', 'olea', 'olep', 'oleq', 'olecal', 'olemonth', 'oledrill', 'qdash', 'rwkdash', 'rcadash', 'capadash', 'kpidash', 'custprod', 'lossan', 'rejan', 'rwkan', 'quality', 'entrydash', 'reports', 'adash', 'pdash', 'lossrs', 'mpdiff', 'uphcov', 'schedadh', 'firsthour'];
export const ADMIN_IDS = ['dept', 'bddash', 'bdlive', 'bdpeople', 'bdrevs', 'bdmodel', 'bdrules', 'bdmis', 'budget', 'bdentry', 'ccm', 'ccc', 'abspage', 'otpage', 'mphub', 'mpkpi', 'mpstation', 'labourcost', 'skillmx', 'fpaaudit', 'capamonth', 'kpiall', 'ctmodel', 'appleads', 'worklog', 'adminnotes', 'maint', 'mntent', 'mntbd', 'mntrep', 'mntpm', 'mntsp', 'mntms', 'mesroad', 'versions', 'scanst', 'trsup', 'mntsys', 'escdash', 'escsetup', 'mpwsys', 'trlive', 'station', 'trace', 'trsetup', 'overview', 'asmplan', 'tunnel', 'ipmap', 'livemaster', 'mntsap', 'hvir', 'dash', 'oleview', 'oleformula', 'olea', 'olep', 'oleq', 'olecal', 'olemonth', 'oledrill', 'ole', 'daily', 'oleentry', 'qentry', 'qverify', 'rca', 'capaday', 'idleday', 'perfday', 'capatrack', 'capaverify', 'entrydash', 'lossan', 'rejan', 'rwkan', 'quality', 'master', 'linetargets', 'targetcheck', 'ai', 'targets', 'methodplan', 'analysis', 'distribution', 'pareto', 'models', 'explorer', 'trends', 'control', 'stdcycle', 'hourly', 'rejection', 'lqentry', 'kpidash', 'rcadash', 'capadash', 'rwkdash', 'kpientry', 'reports', 'repcmp', 'formulas', 'serials', 'custprod', 'qdash', 'universe', 'capa', 'adash', 'pdash', 'lossrs', 'mpdiff', 'uphcov', 'schedadh', 'firsthour', 'live', 'live2', 'kpiprod', 'kpiline', 'kpiqual', 'kpitest', 'kpiman', 'kpimnt', 'kpisap', 'kpisetup'];
export const KPI_LIST = [
  ['produced', 'Produced'], ['plan', 'Plan so far'], ['achievement', 'Achievement %'], ['short', 'Short qty'], ['lost', 'Lost time'], ['running', 'Lines running / ₹ loss'],
];
/** Old sidebar colours (before Setup → Theme); a saved non-navy choice becomes the theme's sidebar colour. */
export const BRAND_COLORS = { navy: '#0B2545', charcoal: '#1F2937', teal: '#0F3D3E', maroon: '#4A1520', indigo: '#1E1B4B' };

const text = (v, max, def) => { const s = String(v ?? '').replace(/[\u0000-\u001F\u007F<>]/g, '').trim(); return s ? s.slice(0, max) : def; };

function pages(list, ids, defaultOn, missingOn) {
  const out = []; const seen = new Set();
  for (const p of Array.isArray(list) ? list : []) {
    const id = String(p?.id ?? '');
    if (!ids.includes(id) || seen.has(id)) continue;
    seen.add(id);
    const row = { id, on: !!p.on };
    const label = p.label != null ? text(p.label, 40, '') : '';
    if (label) row.label = label;
    out.push(row);
  }
  // a page that is newer than the saved list (e.g. OLE, Loss entry, RCA) starts as its default, not hidden
  for (const id of ids) if (!seen.has(id)) out.push({ id, on: Array.isArray(list) ? (missingOn || defaultOn.includes(id)) : defaultOn.includes(id) });
  return out;
}

/** Target rule (mirrors ui_rule in backend/lib/ui.php): Method A from `from`, valid gaps low..cap s (below `low` and above `cap`
 *  eliminated), target = A + add s, at least `min` valid gaps. */
// targets from the data of 01-08-2026 to 31-10-2026 (a fixed window): new months do not move them; to: '' = up to today
export const RULE_DEFAULT = { from: '2026-08-01', to: '2026-10-31', add: 3, cap: 22, min: 20, low: 1 };
/** Per line (Line target method page): which method sets the target — A most common, B % rule, C average — plus allowance s and B's %. */
export const TARGET_METHODS = ['A', 'B', 'C', 'D'];   // D = cycle time of the Model master
export const RULE_LINES = ['1', '2', '3', '4'];
export function normalizeRule(r) {
  const x = r && typeof r === 'object' ? r : {};
  const okDate = typeof x.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.from)
    && new Date(Number(x.from.slice(0, 4)), Number(x.from.slice(5, 7)) - 1, Number(x.from.slice(8, 10))).getDate() === Number(x.from.slice(8, 10));
  const num = (k, lo, hi) => { const n = Number(x[k]); return x[k] != null && x[k] !== '' && Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : RULE_DEFAULT[k]; };
  const add = num('add', 0, 30);
  const lines = {};
  for (const l of RULE_LINES) {
    const c = x.lines && typeof x.lines === 'object' ? (x.lines[l] || {}) : {};
    const method = TARGET_METHODS.includes(c.method) ? c.method : 'A';
    const n = (v, lo, hi, d) => { const k = Number(v); return v != null && v !== '' && Number.isFinite(k) ? Math.max(lo, Math.min(hi, Math.round(k * 10) / 10)) : d; };
    lines[l] = { method, add: n(c.add, 0, 30, method === 'A' ? add : 0), pct: Math.round(n(c.pct, 50, 95, 70)) };
  }
  const cap = num('cap', 5, 120);
  const lw = Number(x.low);
  let low = x.low != null && x.low !== '' && Number.isFinite(lw) ? Math.max(0, Math.min(60, Math.round(lw * 10) / 10)) : RULE_DEFAULT.low;
  if (low >= cap) low = Math.max(0, cap - 1);
  const from = okDate ? x.from : RULE_DEFAULT.from;
  // end of the data window: a real date not before the start, '' = up to today; missing = the default (31-10-2026)
  const toOk = typeof x.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.to)
    && new Date(Number(x.to.slice(0, 4)), Number(x.to.slice(5, 7)) - 1, Number(x.to.slice(8, 10))).getDate() === Number(x.to.slice(8, 10));
  const to = x.to === '' ? '' : toOk && x.to >= from ? x.to : (RULE_DEFAULT.to >= from ? RULE_DEFAULT.to : '');
  return { from, to, add, cap, min: num('min', 5, 500), low, lines, plan: normalizePlan(x.plan, add) };
}

/**
 * 20-11-2026: target method by date. plan = [{ line, from, method, add, pct, note }] — from that day on the line uses that
 * method (until the next change of the same line); the days before the first change use the line's starting method
 * (rule.lines). One change per line and day, at most 60, sorted by line and date (mirrors ui_plan in backend/lib/ui.php).
 */
export const PLAN_MAX = 60;
const realDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && new Date(Number(v.slice(0, 4)), Number(v.slice(5, 7)) - 1, Number(v.slice(8, 10))).getDate() === Number(v.slice(8, 10));
export function normalizePlan(list, add = RULE_DEFAULT.add) {
  const by = new Map();
  for (const p of Array.isArray(list) ? list : []) {
    if (!p || typeof p !== 'object') continue;
    const line = String(p.line ?? '');
    if (!RULE_LINES.includes(line) || !realDate(p.from) || !TARGET_METHODS.includes(p.method)) continue;
    const n = (v, lo, hi, d) => { const k = Number(v); return v != null && v !== '' && Number.isFinite(k) ? Math.max(lo, Math.min(hi, Math.round(k * 10) / 10)) : d; };
    const note = String(p.note ?? '').replace(/[<>]/g, '').trim().slice(0, 80);
    const who = String(p.by ?? '').replace(/[<>]/g, '').trim().slice(0, 40);
    const at = typeof p.at === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(p.at) ? p.at : '';
    by.set(`${line}|${p.from}`, { line, from: p.from, method: p.method, add: n(p.add, 0, 30, p.method === 'A' ? add : 0), pct: Math.round(n(p.pct, 50, 95, 70)), ...(note ? { note } : {}), ...(who ? { by: who } : {}), ...(at ? { at } : {}) });
  }
  return [...by.values()].sort((a, b) => a.line.localeCompare(b.line) || a.from.localeCompare(b.from)).slice(0, PLAN_MAX);
}
/** the data window of the targets: [start, end] (end = the rule's end date, or today when it is later / not set) */
export const ruleEnd = (r, today) => (r?.to && r.to < today ? r.to : today);
export const ruleStart = (r, today) => { const e = ruleEnd(r, today); return r.from <= e ? r.from : e; };
/** Same rule → same key (targets are worked out again when it changes). */
export const ruleKeyOf = (r) => `${r.from}|${r.to ?? ''}|${r.add}|${r.cap}|${r.min}|${r.low ?? 1}|${RULE_LINES.map((l) => { const c = r.lines?.[l] || {}; return `${c.method}${c.add}/${c.pct}`; }).join(',')}${(r.plan || []).length ? `|${r.plan.map((p) => `${p.line}@${p.from}:${p.method}${p.add}/${p.pct}`).join(',')}` : ''}`;

/** HPR report: Loss (₹) = rate × manpower × I/T hours, hours from otFrom on × otX (mirrors ui_hpr in backend/lib/ui.php). */
export const HPR_DEFAULT = { rate: 65, otFrom: '18:00', otX: 2 };
export function normalizeHpr(h) {
  const x = h && typeof h === 'object' ? h : {};
  const num = (v, lo, hi, d) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) ? Math.round(Math.max(lo, Math.min(hi, n)) * 100) / 100 : d; };
  return { rate: num(x.rate, 0, 10000, HPR_DEFAULT.rate), otFrom: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(x.otFrom || '')) ? x.otFrom : HPR_DEFAULT.otFrom, otX: num(x.otX, 1, 5, HPR_DEFAULT.otX) };
}
/** OLE formulas chosen by the admin (mirrors ui_ole in backend/lib/ui.php); the first value of each is the standard. */
export const OLE_DEFAULT = { pMode: 'run', aEnd: 'lastScan', aStart: 'shiftStart', aLoss: 'all', lossIn: 'avail', aIdle: 'run', pBase: 'run', pCap: true, pNoStd: 'skip', qMode: 'rejRework', qV: 2, qStations: 'all', mpSync: false, mpUse: 'open', mpUp: false, stdMp: {}, good: 95, watch: 85, fewPcs: 5, timeFmt: 'h1', goodA: 95, watchA: 85, goodP: 95, watchP: 85, goodQ: 95, watchQ: 85, bench: 2 };
export function normalizeOle(o) {
  const x = o && typeof o === 'object' ? o : {};
  const pick = (k, ok) => (ok.includes(x[k]) ? x[k] : ok[0]);
  const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return v !== '' && v != null && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  // 19-11-2026 (bench 2): OLE good from 95 % · watch 85 %, Performance at most 100 % — a setup saved before gets these once
  const old = !(Number(x.bench) >= 2);
  const good = old ? 95 : int(x.good, 50, 100, 95);
  const stdMp = {};
  for (const l of ['1', '2', '3', '4']) { const n = int(x.stdMp?.[l], 0, 1000, 0); if (n > 0) stdMp[l] = n; }
  return { aEnd: pick('aEnd', ['lastScan', 'shiftEnd']), aStart: 'shiftStart', aLoss: pick('aLoss', ['all', 'unplanned']), lossIn: pick('lossIn', ['avail', 'perf']), aIdle: pick('aIdle', ['run', 'idle']),
    pMode: pick('pMode', ['run', 'plan', 'std']),   // 26-11-2026: Performance = Actual ÷ run-time target · ÷ shift plan · std time ÷ run time
    pBase: pick('pBase', ['run', 'planned']), pCap: old ? true : !!x.pCap, pNoStd: pick('pNoStd', ['skip', 'avg']), qMode: Number(x.qV) >= 2 ? pick('qMode', ['rejRework', 'rej']) : 'rejRework', qV: 2,   // 25-11-2026: Good = Actual − Rework (no rejection since 23-11); mirrors ui_ole
    qStations: pick('qStations', ['all', 'final']),
    mpSync: !!x.mpSync, mpUse: pick('mpUse', ['open', 'avg']), mpUp: !!x.mpUp, stdMp, good, watch: old ? Math.min(85, good) : int(x.watch, 0, good, Math.min(85, good)), ...apqBench(x, int), fewPcs: int(x.fewPcs, 1, 100, 5), timeFmt: pick('timeFmt', ['h1', 'hm']), bench: 2 };
}
/** A · P · Q benchmarks (19-11-2026): good from 95 %, watch from 85 % unless the admin sets them (Setup → OLE formulas) */
function apqBench(x, int) {
  const o = {};
  for (const k of ['A', 'P', 'Q']) { const g = int(x[`good${k}`], 50, 100, 95); o[`good${k}`] = g; o[`watch${k}`] = int(x[`watch${k}`], 0, g, Math.min(85, g)); }
  return o;
}
/**
 * Menu folders (19-11-2026, as the C8 MES): every page sits in one folder; the admin names the folders, sets their order
 * and moves a page from one folder to another (Setup → Menu folders). Same folders for every login; what each login
 * sees stays with Management view / Admin view.
 */
export const FOLDER_DEFAULT = [
  { name: 'Overview', ids: ['dash', 'overview', 'live', 'live2', 'summary', 'oleview', 'lossrs', 'uphcov', 'schedadh', 'firsthour', 'custprod', 'oleformula', 'olecal', 'olemonth', 'oledrill', 'ole'] },
  // 20-11-2026: the entry pages in their own folder "Entry" (not under Availability)
  { name: 'Entry', ids: ['daily', 'asmplan', 'lqentry', 'oleentry', 'qentry', 'qverify', 'kpientry', 'entrydash'] },
  { name: 'Availability', ids: ['adash', 'olea', 'idleday', 'lossan', 'losses'] },
  { name: 'Performance', ids: ['pdash', 'olep', 'perfday', 'ctmodel', 'hourly', 'analysis', 'distribution', 'stdcycle', 'control', 'trends'] },
  { name: 'Quality', ids: ['qdash', 'oleq', 'rca', 'capadash', 'capaday', 'capatrack', 'capamonth', 'fpaaudit', 'capaverify', 'capa', 'rcadash', 'rwkdash', 'rejan', 'rwkan', 'quality', 'rejection'] },
  { name: 'KPI', ids: ['kpiall', 'kpidash', 'kpiprod', 'kpiline', 'kpiqual', 'kpitest', 'kpiman', 'kpimnt', 'kpisap', 'kpisetup'] },
  // 28-12-2026 (plant: "maintenance ke liye ek main aur sub bnao"): the maintenance pages in their own folder
  { name: 'Maintenance', ids: ['maint', 'mntent', 'mntbd', 'mntrep', 'mntpm', 'mntsp', 'mntms', 'mntsys'] },
  { name: 'Departments', ids: ['dept'] },   // 29-12-2026 (plant: "maintenance ki tarah aur department ka bhi bana do")
  { name: 'SAP', ids: ['mntsap'] },   // 28-12-2026 (plant: "maintenance aur SAP ka alag alag banao")
  // 18-12-2026 (plant: "escalation ko alag page banao"): the breakdown escalation pages in their own folder
  { name: 'Escalation', ids: ['escdash', 'escsetup'] },
  // 15-12-2026 (plant: "manpower ka ek main bana kar usme manpower se related daal do"): the manpower pages in their own folder
  { name: 'Manpower', ids: ['mphub', 'otpage', 'abspage', 'mpkpi', 'mpstation', 'labourcost', 'skillmx', 'mpwsys', 'mpdiff'] },
  // 16-12-2026 (plant: "budget ka ek main tab bnao or uske sub tab"): Budget & Expenses in its own folder
  { name: 'Budget', ids: ['bdentry', 'bddash', 'bdlive', 'bdmis', 'bdpeople', 'bdrevs', 'budget', 'bdmodel', 'bdrules'] },
  { name: 'CCM', ids: ['ccm', 'ccc'] },   // 25-12-2026 (plant: "CCM ko budget me mt dalo or ccm me rkho"): its own folder   // 05-12-2026: the 38 KPIs of the plant's list, by area
  { name: 'Traceability', ids: ['trsup', 'trlive', 'station', 'scanst', 'trace', 'serials', 'trsetup'] },   // 08-12-2026: unit traceability
  { name: 'Analysis', ids: ['ai', 'pareto', 'models', 'explorer', 'universe', 'repcmp', 'formulas'] },
  { name: 'Targets', ids: ['master', 'linetargets', 'targetcheck', 'targets', 'methodplan'] },
  // 24-12-2026 (plant: "reports me bs reports rkho baki usse related tab me dalo"): Reports holds only the Reports page; the
  // system pages (remote access, PC map, versions, notes …) in their own folder "Admin"
  { name: 'Reports', ids: ['reports'] },
  { name: 'Admin', ids: ['setup', 'tunnel', 'ipmap', 'livemaster', 'hvir', 'versions', 'mesroad', 'adminnotes', 'worklog', 'appleads'] },
];
// 24-12-2026: where each page that left the Reports folder goes in folders saved before (foldersV < 3)
const REPORTS_MOVE = { kpidash: 'KPI', custprod: 'Overview', serials: 'Traceability', repcmp: 'Analysis', formulas: 'Analysis' };
export const FOLDER_IDS = [...new Set(FOLDER_DEFAULT.flatMap((f) => f.ids))];
const MP_FOLDER = ['mphub', 'otpage', 'abspage', 'mpkpi', 'mpstation', 'labourcost', 'skillmx', 'mpwsys', 'mpdiff'];
/** 26-12-2026: the budget pages in the order of the work — the sheet comes in, the figures, the MIS, the people, the plan, the rules */
export const BD_ORDER = ['bdentry', 'bddash', 'bdlive', 'bdmis', 'bdpeople', 'bdrevs', 'budget', 'bdmodel', 'bdrules'];
const BD_FOLDER = BD_ORDER;
/** 28-12-2026: the pages of the menu folder Maintenance; a login ticked “Maintenance” gets all of them, one with the older “Maintenance system” its three parts */
export const MNT_ORDER = ['maint', 'mntent', 'mntbd', 'mntrep', 'mntpm', 'mntsp', 'mntms'];
export const MNT_SUBS = new Set(MNT_ORDER.slice(1));   // not ticked one by one
export const withMnt = (ids) => (ids && (ids.includes('maint') || ids.includes('mntsys')) ? [...new Set(ids.flatMap((id) => (id === 'maint' ? MNT_ORDER : id === 'mntsys' ? ['mntrep', 'mntpm', 'mntsp'] : [id])))] : ids);
const MNT_FOLDER = [...MNT_ORDER, 'mntsys'];
const ENTRY_IDS = ['daily', 'lqentry', 'oleentry', 'qentry', 'qverify', 'kpientry', 'entrydash'];
export function normalizeFolders(list, v = 3) {
  let src = Array.isArray(list) && list.length ? list : FOLDER_DEFAULT;
  // 20-11-2026 (once, folders saved before): the entry pages move into a new folder "Entry" after the first folder
  if (src !== FOLDER_DEFAULT && !(v >= 2) && !src.some((f) => String(f?.name || '').trim().toLowerCase() === 'entry')) {
    const rest = src.map((f) => ({ ...f, ids: (Array.isArray(f?.ids) ? f.ids : []).filter((id) => !ENTRY_IDS.includes(id)) }));
    src = [rest[0], { name: 'Entry', ids: [...ENTRY_IDS] }, ...rest.slice(1)];
  }
  // 15-12-2026 (once, folders saved before): the manpower pages move into a new folder "Manpower" after the KPI folder
  if (src !== FOLDER_DEFAULT && !src.some((f) => String(f?.name || '').trim().toLowerCase() === 'manpower') && src.length < 12) {
    const rest = src.map((f) => ({ ...f, ids: (Array.isArray(f?.ids) ? f.ids : []).filter((id) => !MP_FOLDER.includes(id)) }));
    const k = rest.findIndex((f) => String(f?.name || '').trim().toLowerCase() === 'kpi');
    src = k >= 0 ? [...rest.slice(0, k + 1), { name: 'Manpower', ids: [...MP_FOLDER] }, ...rest.slice(k + 1)] : [...rest, { name: 'Manpower', ids: [...MP_FOLDER] }];
  }
  // 16-12-2026 (once, folders saved before): the budget pages move into a new folder "Budget" after the Manpower folder
  if (src !== FOLDER_DEFAULT && !src.some((f) => String(f?.name || '').trim().toLowerCase() === 'budget') && src.length < 12) {
    const rest = src.map((f) => ({ ...f, ids: (Array.isArray(f?.ids) ? f.ids : []).filter((id) => !BD_FOLDER.includes(id)) }));
    const k = rest.findIndex((f) => String(f?.name || '').trim().toLowerCase() === 'manpower');
    src = k >= 0 ? [...rest.slice(0, k + 1), { name: 'Budget', ids: [...BD_FOLDER] }, ...rest.slice(k + 1)] : [...rest, { name: 'Budget', ids: [...BD_FOLDER] }];
  }
  // 18-12-2026 (once, folders saved before): the escalation pages move into a new folder "Escalation" after the KPI folder
  if (src !== FOLDER_DEFAULT && !src.some((f) => String(f?.name || '').trim().toLowerCase() === 'escalation')) {
    const ESC = ['escdash', 'escsetup'];
    const rest = src.map((f) => ({ ...f, ids: (Array.isArray(f?.ids) ? f.ids : []).filter((id) => !ESC.includes(id)) }));
    const k = rest.findIndex((f) => String(f?.name || '').trim().toLowerCase() === 'kpi');
    src = k >= 0 ? [...rest.slice(0, k + 1), { name: 'Escalation', ids: [...ESC] }, ...rest.slice(k + 1)] : [...rest, { name: 'Escalation', ids: [...ESC] }];
  }
  // 24-12-2026 (once, folders saved before): the Reports folder keeps only Reports — the others to their folders, the system
  // pages into a new folder "Admin" after Reports
  if (src !== FOLDER_DEFAULT && !(v >= 3)) {
    const isN = (f, n) => String(f?.name || '').trim().toLowerCase() === n.toLowerCase();
    const ri = src.findIndex((f) => isN(f, 'reports'));
    if (ri >= 0) {
      const out0 = src.map((f) => ({ ...f, ids: [...(Array.isArray(f?.ids) ? f.ids : [])] }));
      const moving = out0[ri].ids.filter((id) => id !== 'reports');
      out0[ri].ids = out0[ri].ids.filter((id) => id === 'reports');
      let adm = out0.find((f) => isN(f, 'admin'));
      if (!adm) { adm = { name: 'Admin', ids: [] }; out0.splice(ri + 1, 0, adm); }
      for (const id of moving) { const to = REPORTS_MOVE[id] && out0.find((f) => isN(f, REPORTS_MOVE[id])); (to || adm).ids.push(id); }
      src = out0;
    }
  }
  // 28-12-2026 (once, folders saved before): the maintenance pages move into a new folder "Maintenance" after the KPI folder
  if (src !== FOLDER_DEFAULT && src.length < 20 && !src.some((f) => String(f?.name || '').trim().toLowerCase() === 'maintenance')) {
    const rest = src.map((f) => ({ ...f, ids: (Array.isArray(f?.ids) ? f.ids : []).filter((id) => !MNT_FOLDER.includes(id)) }));
    const k = rest.findIndex((f) => String(f?.name || '').trim().toLowerCase() === 'kpi');
    src = k >= 0 ? [...rest.slice(0, k + 1), { name: 'Maintenance', ids: [...MNT_FOLDER] }, ...rest.slice(k + 1)] : [...rest, { name: 'Maintenance', ids: [...MNT_FOLDER] }];
  }
  // 29-12-2026 (once, folders saved before): Departments in its own folder after Maintenance
  if (src !== FOLDER_DEFAULT && src.length < 20 && !src.some((f) => String(f?.name || '').trim().toLowerCase() === 'departments')) {
    const rest = src.map((f) => ({ ...f, ids: (Array.isArray(f?.ids) ? f.ids : []).filter((id) => id !== 'dept') }));
    const k = rest.findIndex((f) => String(f?.name || '').trim().toLowerCase() === 'maintenance');
    src = [...rest.slice(0, k >= 0 ? k + 1 : rest.length), { name: 'Departments', ids: ['dept'] }, ...(k >= 0 ? rest.slice(k + 1) : [])];
  }
  // 28-12-2026 (once, folders saved before): SAP in its own folder after Maintenance
  if (src !== FOLDER_DEFAULT && src.length < 20 && !src.some((f) => String(f?.name || '').trim().toLowerCase() === 'sap')) {
    const rest = src.map((f) => ({ ...f, ids: (Array.isArray(f?.ids) ? f.ids : []).filter((id) => id !== 'mntsap') }));
    const k = rest.findIndex((f) => String(f?.name || '').trim().toLowerCase() === 'maintenance');
    src = [...rest.slice(0, k >= 0 ? k + 1 : rest.length), { name: 'SAP', ids: ['mntsap'] }, ...(k >= 0 ? rest.slice(k + 1) : [])];
  }
  const seen = new Set(), names = new Set(), out = [];
  for (const [i, f] of src.slice(0, 20).entries()) {
    let name = text(f?.name, 24, `Folder ${i + 1}`);   // a name left empty: "Folder N" (the folder and its pages stay)
    if (names.has(name.toLowerCase())) continue; names.add(name.toLowerCase());
    const ids = (Array.isArray(f?.ids) ? f.ids : []).map(String).filter((id) => FOLDER_IDS.includes(id) && !seen.has(id));
    ids.forEach((id) => seen.add(id));
    out.push({ name, ids });
  }
  if (!out.length) return structuredClone(FOLDER_DEFAULT);
  // 25-12-2026: CCM only in its own folder "CCM" (made after Budget when missing)
  for (const f of out) if (f.name.toLowerCase() !== 'ccm' && f.ids.includes('ccm')) { f.ids = f.ids.filter((id) => id !== 'ccm'); seen.delete('ccm'); }
  if (!out.some((f) => f.name.toLowerCase() === 'ccm') && out.length < 20) { const b = out.findIndex((f) => f.name.toLowerCase() === 'budget'); out.splice(b >= 0 ? b + 1 : out.length, 0, { name: 'CCM', ids: [] }); }
  // a page in no folder (new page, or a saved list from before): into its standard folder when that name is kept, else the last folder
  const last = [...out].reverse().find((f) => f.name.toLowerCase() !== 'ccm') || out[out.length - 1];   // the admin's last folder (never CCM) (not the KPI folder added below)
  for (const id of FOLDER_IDS) if (!seen.has(id)) {
    const std = FOLDER_DEFAULT.find((f) => f.ids.includes(id))?.name;
    let f = out.find((x) => x.name === std);
    // 05-12-2026: the KPI pages get their own folder "KPI" in folders saved before it existed (when there is room)
    if (!f && (std === 'CCM' || std === 'KPI' || std === 'Traceability' || std === 'Manpower' || std === 'Budget' || std === 'Escalation' || std === 'Maintenance' || std === 'SAP' || std === 'Admin') && out.length < 20) { f = { name: std, ids: [] }; out.push(f); }   // 08-12-2026: Traceability too
    // 17-12-2026: a new page goes beside its neighbours of the standard folder (Daily CAPA dashboard before Daily CAPA)
    const tgt = f || last;
    const sf = FOLDER_DEFAULT.find((x) => x.name === std);
    const nx = sf ? sf.ids.slice(sf.ids.indexOf(id) + 1).find((n) => tgt.ids.includes(n)) : null;
    if (nx) tgt.ids.splice(tgt.ids.indexOf(nx), 0, id); else tgt.ids.push(id);
  }
  // 19-12-2026 (plant: "pehle 4 assembly line ka tab phir 2 ka"): the live pages lead their folder — all four lines, then Line 1 & 2
  for (const f of out) {
    const lv = ['live', 'live2'].filter((id) => f.ids.includes(id));
    if (lv.length) f.ids = [...lv, ...f.ids.filter((id) => !lv.includes(id))];
  }
  return out;
}

/**
 * 23-11-2026: which reports each login sees on the Reports page (mirrors ui_reports in backend/lib/ui.php).
 * access = { login: [report ids] } — a login not listed sees every report; [] = none.
 */
export function normalizeReports(r) {
  const access = {};
  for (const [u0, ids] of Object.entries(r?.access && typeof r.access === 'object' ? r.access : {})) {
    const u = String(u0).trim().toLowerCase();
    if (!/^[a-z0-9._-]{1,40}$/.test(u) || !Array.isArray(ids)) continue;
    access[u] = [...new Set(ids.map(String).filter((x) => /^[a-zA-Z]{2,20}$/.test(x)))].slice(0, 50);
  }
  return { access };
}
/** the reports a login may open (null = all) */
export const reportsAllowed = (ui, user, isAdmin) => (isAdmin || !user ? null : ui?.reports?.access?.[String(user).toLowerCase()] ?? null);

export function normalizeUi(s = {}) {
  const m = s.management || {};
  const mp = pages(m.pages, MGMT_CATALOG.map((p) => p.id), MGMT_DEFAULT_ON, false);
  if ((Number(s.mgmtV) || 1) < 2 && Array.isArray(m.pages)) for (const p of mp) if (MGMT_REVIEW.includes(p.id)) p.on = true;
  // the Dashboard came after the Setup was saved: put it first and open on it (mirrors ui_clean in backend/lib/ui.php)
  const newDash = Array.isArray(m.pages) && !m.pages.some((p) => p?.id === 'dash');
  if (newDash) { const i = mp.findIndex((p) => p.id === 'dash'); mp.unshift(...mp.splice(i, 1)); }
  let on = mp.filter((p) => p.on).map((p) => p.id);
  if (!on.length) { mp[0].on = true; on = [mp[0].id]; }
  const ov = m.oneView || {};
  const flag = (k) => (ov[k] == null ? true : !!ov[k]);
  const kpis = Object.fromEntries(KPI_LIST.map(([k]) => [k, ov.kpis?.[k] == null ? true : !!ov.kpis[k]]));
  const ap = pages(s.admin?.pages, ADMIN_IDS, ADMIN_IDS, true);
  // 24-12-2026: "Live lines [4]" new for the admin — beside "Live lines [2]" in the list, not at its end
  { const i = ap.findIndex((p) => p.id === 'live'), j = ap.findIndex((p) => p.id === 'live2');
    if (i > j && j >= 0) { const [lv] = ap.splice(i, 1); ap.splice(j, 0, lv); } }
  if (!ap.some((p) => p.on)) ap[0].on = true;
  const b = s.brand || {};
  const clamp = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  return {
    management: {
      pages: mp, home: newDash ? 'dash' : on.includes(m.home) ? m.home : on[0],
      oneView: { showKpis: flag('showKpis'), lines: flag('lines'), week: flag('week'), attention: flag('attention'), kpis, refreshSec: clamp(ov.refreshSec ?? 15, 10, 300, 15), amberFrom: clamp(ov.amberFrom ?? 90, 50, 99, 90) },
    },
    admin: { pages: ap },
    mgmtV: 2,
    folders: normalizeFolders(s.folders, Number(s.foldersV) || 1), foldersV: 3,
    targetRule: normalizeRule(s.targetRule),
    brand: { name: text(b.name, 24, 'DIXON'), tagline: text(/line\s*pulse/i.test(String(b.tagline || '')) ? '' : b.tagline, 40, 'The Brand Behind Brands')   /* 30-11-2026: the old product name saved as the tagline gives way to Dixon's own */, color: BRAND_COLORS[b.color] ? b.color : 'navy' },
    theme: normalizeTheme(s.theme, b.color && b.color !== 'navy' ? BRAND_COLORS[b.color] : null),
    hpr: normalizeHpr(s.hpr),
    ole: normalizeOle(s.ole),
    reports: normalizeReports(s.reports),
    refresh: normalizeRefresh(s.refresh),
    notify: normalizeNotify(s.notify),     // 23-11-2026: Setup → Notifications
    welcome: normalizeWelcome(s.welcome),
    capa: capaHead(s.capa),   // 24-11-2026: header of the CAPA form (mirrors capa_head in backend/lib/capa.php)
    live: normalizeLive(s.live),   // 01-12-2026: Live lines switches (mirrors ui_live in backend/lib/ui.php)
    entry: normalizeEntry(s.entry),   // 25-11-2026: the entry methods switched on (mirrors ui_entry in backend/lib/ui.php)
    updatedAt: s.updatedAt ?? null, updatedBy: s.updatedBy ?? null,
  };
}

/** 01-12-2026: Live lines — the click on "Model cycle time" that opens the scan-by-scan drill: off unless the admin switches it on */
export const LIVE_SWITCHES = [['cycleDrill', 'Model cycle time opens its scans', 'Live lines: a click on the actual Model cycle time opens the scan-by-scan drill-down (runs, gaps, slow qty)'],
  // 02-12-2026: First hour production — which hours the other logins see (the admin always sees both)
  ['firstH8', 'First hour page: before 09:00', 'First hour production: the other logins see the extra production before 09:00'],
  ['firstH9', 'First hour page: 09:00–10:00', 'First hour production: the other logins see the hour 09:00–10:00'],
  ['firstHTgt', 'First hour page: the 09–10 target for every login', 'First hour production: the other logins also see the 09:00–10:00 target and Ach. % (the admin always does)'],
  ['allLines', 'Live lines: all four lines for every login', 'Live lines shows all four lines also to a login limited to some lines (only the live screen)'],
  // 11-12-2026 (plant): the Excel export buttons of the pages — off unless the admin switches them on
  ['excel', 'Excel buttons on the pages', 'The Excel / Export Excel buttons of every page and report (off: hidden for every login, the admin too)']];
export function normalizeLive(l) { const x = l && typeof l === 'object' ? l : {}; return { cycleDrill: x.cycleDrill === true, firstH8: x.firstH8 !== false, firstH9: x.firstH9 !== false, allLines: x.allLines !== false, firstHTgt: x.firstHTgt === true, excel: x.excel === true }; }

/** 25-11-2026: the ways of filling an hour on Loss / Quality entry (Setup → Access & entry): all on by default */
export const ENTRY_METHODS = [
  ['manyHours', 'Many hours · model-wise', 'Rework / rejection of one model in all the hours it ran, in one grid (Quality entry)'],
  ['copyPrev', 'Copy the previous hour', 'Loss entry: copy the loss rows of the hour before'],
  ['quickAdd', 'Quick add buttons', 'One click adds a reason / defect used often'],
  ['noLoss', '"No loss" / "No defects" — Save', 'One click saves an hour as checked with nothing lost / found'],
  ['lineOff', 'Line off all day', 'Loss entry: the whole day marked as line off (holiday, no plan …)'],
  ['nextEmpty', 'Next empty hour', 'Top button that opens the next hour still to fill'],
];
export function normalizeEntry(e) {
  const x = e && typeof e === 'object' ? e : {};
  return Object.fromEntries(ENTRY_METHODS.map(([k]) => [k, x[k] !== false]));
}

/** Sidebar entries of the management login, in the admin's order, with the admin's names. */
/**
 * 28-12-2026 (plant: "jisko man/station ka access diya hai usi ko show ho"): Man / Station only for a login the admin gave it to — its own
 * page list has the page, or (a login on the Management view) the tick "Man / Station" of Users & logins (right mpstation). From 26-12 to
 * 28-12-2026 every login had it. The server has the same rule (lib/kpi.php kpi_ms_login).
 */
export function msForLogin(pages, rights) {
  if (!pages?.length) return !!rights?.includes('mpstation');
  return pages.includes('mpstation') && !pages.includes('kpionly');
}
/** the settings of a login on the Management view: the pages of `ids` switched on, Man / Station only when it is one of them */
export const withMs = (ui, ids = []) => ({ ...ui, management: { ...ui.management, pages: ui.management.pages.map((p) => (ids.includes(p.id) ? { ...p, on: true } : p.id === 'mpstation' ? { ...p, on: false } : p)) } });

export function mgmtPages(ui) {
  return ui.management.pages.filter((p) => p.on && !RETIRED_PAGES.has(p.id)).map((p) => { const c = MGMT_CATALOG.find((x) => x.id === p.id); return { ...c, label: p.label || c.label }; });
}

/** Admin sidebar: the chosen pages of the full list + Setup (always last, cannot be hidden). */
export function adminPages(ui, all, setupPage) {
  const on = new Set(ui.admin.pages.filter((p) => p.on).map((p) => p.id));
  // 28-12-2026: the old page Maintenance was switched off in the plant's Setup — as the Dashboard of the folder it comes with the folder's pages
  if ([...MNT_SUBS].some((id) => on.has(id))) on.add('maint');
  const order = ui.admin.pages.map((p) => p.id);
  return [...all.filter((p) => on.has(p.id) && !RETIRED_PAGES.has(p.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)), setupPage];
}
