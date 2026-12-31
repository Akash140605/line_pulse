/**
 * The 38 KPIs of the plant's KPI list (05-12-2026) — mirrors KPI_IDS of backend/lib/kpi.php.
 * page   the KPI page of the KPI menu that shows it (one page per area, each KPI a part of the page)
 * unit   '%' · 'qty' · 'qty/h' · 'qty/man-h' · 'min' · '₹' · '₹/pc' · 's' · 'h' · 'count'
 * better 'up' (more is better) · 'down' (less is better) · null (no good / bad, a count to read)
 * src    'auto' = from the scans and the entries the lines already make · 'entry' = from the entries of this KPI page ·
 *        'mixed' = from the scans when its entry is missing
 * colls  the entry lists (backend KPI_COLLECTIONS) this KPI is worked out from — shown under it on its page
 * link   an existing page with the detail
 * target the starting target (the admin sets his own in KPI setup)
 */
export const KPI_GROUPS = [
  { page: 'kpiprod', name: 'Production', label: 'KPI · Production' },
  { page: 'kpiline', name: 'Line Performance', label: 'KPI · Line performance' },
  { page: 'kpiqual', name: 'Quality', label: 'KPI · Quality' },
  { page: 'kpitest', name: 'Testing & Traceability', label: 'KPI · Testing & traceability' },
  { page: 'kpiman', name: 'Manpower', label: 'KPI · Manpower' },
  { page: 'kpimnt', name: 'Maintenance', label: 'KPI · Maintenance' },
  { page: 'kpisap', name: 'SAP / Compliance', label: 'KPI · SAP / compliance' },
];
export const KPI_PAGE_IDS = KPI_GROUPS.map((g) => g.page);

const K = (sr, id, page, name, phase, formula, unit, better, src, extra = {}) => ({ sr, id, page, name, phase, formula, unit, better, src, colls: [], link: null, target: null, ...extra });

export const KPIS = [
  K(1, 'tva', 'kpiprod', 'Target vs Actual', 1, 'Actual qty ÷ Plan qty (Assembly Plan of the day, else the hour plan) × 100', '%', 'up', 'auto', { link: 'live', target: 100 }),
  K(2, 'hourly', 'kpiprod', 'Hourly Production', 1, 'Hours that made their hour target ÷ hours with a target × 100', '%', 'up', 'auto', { link: 'hourly', target: 90 }),
  K(3, 'shift', 'kpiprod', 'Shift-wise Production', 1, 'Qty made in each shift (shift times from KPI setup → Shifts)', 'qty', null, 'auto', { link: 'summary' }),
  K(4, 'modelwise', 'kpiprod', 'Model-wise Production', 1, 'Qty made per model', 'qty', null, 'auto', { link: 'models' }),
  K(5, 'lineeff', 'kpiprod', 'Line Efficiency %', 1, 'Std time of the qty made ÷ available (planned) time × 100', '%', 'up', 'auto', { link: 'pdash', target: 85 }),
  K(6, 'uph', 'kpiprod', 'UPH', 1, 'Qty ÷ planned hours (lunch and tea out) — as the UPH page', 'qty/h', 'up', 'auto', { link: 'uphcov' }),   // 15-12-2026 (plant: "UPH me jo UPH wala page hai woh dikha do")
  K(7, 'schedule', 'kpiprod', 'Schedule Adherence', 1, 'Σ min(actual, plan) per model ÷ Σ plan per model × 100 (Assembly Plan, model-wise)', '%', 'up', 'auto', { link: 'schedadh', target: 95 }),   // 15-12-2026: the Schedule adherence page
  K(8, 'takt', 'kpiline', 'CT: Master vs Actual', 1, 'Takt = the standard cycle of the Model master. Actual cycle (as Plant Efficiency: Std CT × Target ÷ Actual qty) ÷ standard cycle × 100, qty-weighted — company, model and line wise (100 % = on standard, more = slower)', '%', 'down', 'auto', { colls: ['stationct'], link: 'ctmodel', target: 100 }),   // 15-12-2026: model master cycle vs actual (Takt vs Cycle page)
  K(9, 'lossmin', 'kpiline', 'Loss Minutes', 1, 'Line stop minutes (idle time), reason wise', 'min', 'down', 'auto', { link: 'lossan' }),
  K(10, 'lossrs', 'kpiline', 'Loss Minutes in RS', 1, 'Loss minutes ÷ 60 × manpower × ₹ per man-hour', '₹', 'down', 'auto', { link: 'lossrs' }),
  K(11, 'ole', 'kpiline', 'OLE', 1, 'Availability × Performance × Quality', '%', 'up', 'auto', { link: 'oleview', target: 85 }),
  K(12, 'fpy', 'kpiqual', 'First Pass Yield (FPY) %', 2, 'Units OK first time ÷ units tested × 100 (test results; without them: qty − rework − rejection ÷ qty)', '%', 'up', 'mixed', { colls: ['tests'], link: 'quality', target: 97 }),
  K(13, 'rejpct', 'kpiqual', 'Dismantle %', 2, 'Pieces dismantled (dismantle of the rework rows + old rejection rows) ÷ produced qty × 100', '%', 'down', 'auto', { link: 'qdash', at: 'qd-lines', target: 0.5 }),
  K(14, 'rwkpct', 'kpiqual', 'Rework %', 2, 'Reworked qty ÷ produced qty × 100 — passed after rework and dismantled shown apart', '%', 'down', 'auto', { link: 'qdash', target: 2 }),
  K(15, 'defects', 'kpiqual', 'Defect-wise Analysis', 2, 'Pareto of the defects (rework + rejection) by defect, station and model', 'qty', 'down', 'auto', { link: 'qdash', at: 'qd-lines' }),
  K(16, 'rca', 'kpiqual', 'RCA', 2, 'RCAs closed ÷ RCAs needed (every idle reason and defect of a line and day) × 100 — as the RCA dashboard', '%', 'up', 'auto', { link: 'rcadash', target: 90 }),
  K(17, 'copq', 'kpiqual', 'COPQ', 2, 'Rework qty × ₹ 55 conversion cost (the rate of Loss in ₹ → rework)', '₹', 'down', 'auto', { link: 'lossrs' }),
  K(18, 'trace', 'kpitest', 'Serial No. Traceability', 2, 'Scans with the serial linked to its carton ÷ all scans × 100 — every scan keeps serial, carton, model, customer, line, date and time (line database); operator / station from the traceability entry', '%', 'up', 'mixed', { colls: ['trace'], link: 'serials', target: 100 }),
  K(19, 'childpart', 'kpitest', 'Child Part Scan (Poka-yoke)', 2, 'Scans right first time ÷ (good scans + scans the scanner refused) × 100 — refused: wrong part / component for the model, carton label of another qty, serial twice, wrong barcode, HVIR not tested (line database); plus the child part entries', '%', 'up', 'mixed', { colls: ['childpart'], target: 95 }),
  K(20, 'functest', 'kpitest', 'Function Test Result', 2, 'Function test first-time pass ÷ tested × 100', '%', 'up', 'entry', { colls: ['tests'], target: 98, link: 'qdash', at: 'qd-stations' }),
  K(21, 'hvir', 'kpitest', 'HVIR / Safety Test', 2, 'HVIR / safety test first-time pass ÷ tested × 100', '%', 'up', 'entry', { colls: ['tests'], target: 99.5, link: 'hvir' }),
  K(22, 'leak', 'kpitest', 'Leak / Performance Test', 2, 'Leak and performance test first-time pass ÷ tested × 100', '%', 'up', 'entry', { colls: ['tests'], target: 98, link: 'qdash', at: 'qd-stations' }),
  K(23, 'fpalpa', 'kpitest', 'FPA / LPA Audit', 2, 'FPA / LPA approved OK ÷ FPA / LPA done × 100', '%', 'up', 'entry', { colls: ['fpa'], target: 100, link: 'fpaaudit' }),
  K(24, 'upmh', 'kpiman', 'Units / Man-hour', 3, 'Qty ÷ (manpower × hours worked) — manpower entry, else the Morning entry manpower', 'qty/man-h', 'up', 'mixed', { colls: ['manpower'], link: 'mphub' }),
  K(25, 'manstation', 'kpiman', 'Man / Station', 3, 'Actual manpower ÷ standard manpower per station × 100', '%', null, 'entry', { colls: ['deploy'], target: 100, link: 'mpstation' }),
  K(26, 'skill', 'kpiman', 'Skill Compliance', 3, 'Operators with the required skill ÷ operators deployed × 100', '%', 'up', 'entry', { colls: ['manpower'], target: 100, link: 'skillmx' }),
  K(27, 'absent', 'kpiman', 'Absenteeism', 3, '(Planned − present) ÷ planned headcount × 100', '%', 'down', 'entry', { colls: ['manpower'], target: 5, link: 'abspage' }),
  K(28, 'ot', 'kpiman', 'OT %', 3, 'OT hours ÷ normal hours × 100 (manpower entry, else KPI entry OT man-hours)', '%', 'down', 'mixed', { colls: ['manpower'], link: 'otpage', target: 10 }),
  K(29, 'labourcost', 'kpiman', 'Labour Cost / Unit', 3, '(Wages + OT cost) ÷ qty (manpower entry, else man-hours × wage rates)', '₹/pc', 'down', 'mixed', { colls: ['manpower'], link: 'labourcost' }),
  K(30, 'bdpct', 'kpimnt', 'Breakdown %', 3, 'Breakdown time ÷ available time × 100', '%', 'down', 'entry', { colls: ['breakdown'], target: 2 }),
  K(31, 'bdreasons', 'kpimnt', 'Breakdown Reasons', 3, 'Pareto of the breakdowns by reason and machine', 'count', 'down', 'entry', { colls: ['breakdown'] }),
  K(32, 'mtbf', 'kpimnt', 'MTBF', 3, 'Running time ÷ number of breakdowns', 'h', 'up', 'entry', { colls: ['breakdown'] }),
  K(33, 'mttr', 'kpimnt', 'MTTR', 3, 'Total repair time ÷ number of breakdowns', 'min', 'down', 'entry', { colls: ['breakdown'], target: 30 }),
  K(34, 'pm', 'kpimnt', 'PM % / Overdue', 3, 'PM done ÷ PM due in the period × 100 (PM plan in KPI setup); overdue = due and not done', '%', 'up', 'entry', { colls: ['pm'], target: 100 }),
  K(35, 'spares', 'kpimnt', 'Spare Part Stock', 3, 'Critical spares at or below their minimum stock (last count)', 'count', 'down', 'entry', { colls: ['spares'], target: 0 }),
  K(36, 'sapord', 'kpisap', 'Prod. Order Link', 4, 'MES qty of the order models (up to the order qty) ÷ order qty × 100', '%', 'up', 'entry', { colls: ['sapord'], target: 100 }),
  K(37, 'scrappost', 'kpisap', 'Scrap Posting', 4, 'Scrap qty posted in SAP ÷ scrap qty × 100', '%', 'up', 'entry', { colls: ['scrap'], target: 100 }),
  K(38, 'fgxfer', 'kpisap', 'FG Transfer', 4, 'FG qty posted in SAP ÷ qty made × 100', '%', 'up', 'entry', { colls: ['fg'], target: 100 }),
];
// 14-12-2026: a KPI can be retired (retired: true — kept in the list, shown nowhere); none is now (plant: "chize to wahi rhenge,
// hmne bs HVIR kiya h" — only KPI 21 HVIR now reads the HVIR tester). no = the number shown, 1 … N over the shown KPIs in area order
{
  let n = 0;
  for (const g of KPI_GROUPS) for (const k of KPIS) if (k.page === g.page && !k.retired) k.no = ++n;
  for (const k of KPIS) if (k.no == null) k.no = k.sr;
}
export const KPIS_SHOWN = KPI_GROUPS.flatMap((g) => KPIS.filter((k) => k.page === g.page && !k.retired));
export const KPI_BY_ID = Object.fromEntries(KPIS.map((k) => [k.id, k]));
export const kpisOf = (page) => KPIS_SHOWN.filter((k) => k.page === page);
export const groupOfPage = (page) => KPI_GROUPS.find((g) => g.page === page) || null;

/** the entry lists of a KPI page, each once, in the order of its KPIs */
export function collsOfPage(page) {
  const out = [];
  for (const k of kpisOf(page)) for (const c of k.colls) if (!out.includes(c)) out.push(c);
  return out;
}

/** the setup of one KPI: on (default on), its target (admin's, else the catalog's), owner */
// 31-12-2026: v = the KPI's figures — a KPI whose target the day's plan gives (UPH, units / man-hour) is judged against it when the admin set none;
// both stood on "No target set" while the target UPH was written right under the value
export function kpiSetupOf(setup, id, v = null) {
  const s = setup?.kpis?.[id] || {};
  const k = KPI_BY_ID[id];
  const own = s.target != null && s.target !== '' && Number.isFinite(Number(s.target)) ? Number(s.target) : k?.target ?? null;
  const calc = own == null && Number(v?.target) > 0 ? Number(v.target) : null;
  return { on: s.on !== false, target: own ?? calc, owner: s.owner || '', ...(calc != null ? { auto: true } : {}) };
}

/** good / watch / bad of a value against its target (watch = within 5 % of the target, or 1 point for a % below 10) */
export function kpiStatus(value, target, better) {
  if (value == null || !Number.isFinite(value) || target == null || !better) return 'none';
  const room = better === 'up' ? target * 0.05 : Math.max(target * 0.05, target < 10 ? 0.5 : 0);
  if (better === 'up') return value >= target ? 'good' : value >= target - room ? 'watch' : 'bad';
  return value <= target ? 'good' : value <= target + room ? 'watch' : 'bad';
}

/** the parts of a KPI page the sidebar tree jumps to (one per KPI) */
export const kpiSubs = (page) => kpisOf(page).map((k) => [`kpi-${k.id}`, `${k.no}. ${k.name}`]);

/**
 * 15-12-2026 (plant: "ek login us type ka banao, bas KPI dikhe, sidebar hata kar full screen"): the page list of a KPI-only
 * login — 'kpionly' (the full-screen KPI view, no side menu), the KPI page, the 7 area pages and every page a KPI opens.
 */
export const KPI_ONLY_FLAG = 'kpionly';
// 15-12-2026: the HVIR page (read only) is given to this login too
export const KPI_ONLY_PAGES = [...new Set([KPI_ONLY_FLAG, 'kpiall', ...KPI_GROUPS.map((g) => g.page), ...KPIS.map((k) => k.link).filter(Boolean)])];
