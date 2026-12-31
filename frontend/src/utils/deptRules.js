/**
 * 27-11-2026: every loss, rejection and rework has a department — never "Not set".
 * The department written on the entry wins; without one it comes from the defect's category (Moulding, Part, Assy …)
 * and then from words in the reason (shortage → store, scan / XML → IT, machine → maintenance, scratch → moulding …).
 * The names are the plant's departments (AuthGate DEPTS).
 */
const CAT_DEPT = {
  moulding: 'Moulding QA', part: 'Supplier', assy: 'Prod', process: 'Prod', production: 'Prod',
  'kitting store': 'Kitting Store', 'plastic store': 'Moulding Store', 'sub assy': 'Sub Assy', supplier: 'Supplier',
};
const RULES = [
  // 28-12-2026 (plant: "aage se Not set na aaye"): as the plant wrote them itself — glass / spin lid short → Sub Assy, seal bellow and flap short →
  // Moulding Store, a noise of a bought part → IQC, fitment NG and bubbles → Moulding QA, new manpower → Prod
  [/xml|bar ?code/i, 'IT'],
  [/new manpower|manpower shortage/i, 'Prod'],
  [/(glass(?! lid)|spin lid).*(shortage|short\b)/i, 'Sub Assy'],
  [/(flap|filter|water channel|back cover).*(shortage|short\b|not available)|seal bell?ow.*leak/i, 'Moulding Store'],
  [/noise/i, 'IQC'],
  [/fitment|bubble/i, 'Moulding QA'],
  // as the plant's own reason master: plastic parts short → Moulding Store, the rest → Kitting Store
  [/(panel|pulsator|control table|cascade|lid|tub|base|cover|cap|knob|plastic|moulded).*(shortage|short|not available)/i, 'Moulding Store'],
  [/shortage|short supply|not available|not received|material not|no material|kitting/i, 'Kitting Store'],
  [/touching|colour variation|color variation/i, 'Moulding QA'],
  [/drain.*leak|drain assy|hose/i, 'Supplier'],
  [/barcode|bar code|xml|scan(ner)? error|scan|software|system|server|network|label print|printer|sap|mes\b|rentomojo/i, 'IT'],
  [/breakdown|machine|jig|fixture|conveyor|power cut|power fail|compressor|air pressure|nut ?runner|tester|tool|robot|leak tester|maint/i, 'Maint'],
  [/model change|changeover|change over|manpower|operator|absent|training|meeting|trial|line setting|productivity|line balancing/i, 'Prod'],
  [/scratch|broken|crack|flash|bubble|burr|dent|short shot|warp|silver|black spot|weld line|moulding|mould|deco|colour|color|shade|sink mark|damage/i, 'Moulding QA'],
  [/motor|pcb|wire|harness|sensor|valve|switch|ir fail|no power|electrical|buzzer|display|board|capacitor|pump|supplier|vendor/i, 'Supplier'],
  [/leak|loose|not tight|screw|missing|miss|touching|noise|angle|wrong|reverse|gap|fitment|not fixed|not fit|bend|assembly|assy|glass|lid|cap/i, 'Prod'],
];
const tidy = (s) => String(s ?? '').trim();
const QUALITY = new Set(['reject', 'rejects', 'rework', 'Rejection', 'Rework']);

/** the department a reason most likely belongs to (category first, then the words of the reason) */
export function guessDept(kind, reason, cat = '') {
  const c = CAT_DEPT[tidy(cat).toLowerCase()];
  if (c) return c;
  const r = tidy(reason);
  for (const [re, d] of RULES) if (re.test(r)) return d;
  return QUALITY.has(kind) ? 'Quality' : 'Prod';
}

/**
 * 31-12-2026: ONE name per department on every page. The lines write it by hand: "Moulding production" stood beside "Moulding
 * Production", "Production Assy" / "Production" beside "Prod", "Maintenance" beside "Maint" — the same department in two rows.
 */
const DEPT_NAMES = ['Prod', 'Maint', 'IT', 'Moulding Store', 'Kitting Store', 'Moulding QA', 'Moulding Production', 'Supplier', 'IQC', 'Sub Assy', 'R&D', 'Outsourcing', 'Logistics', 'Quality', 'PPC', 'Utility', 'Engineering', 'Purchase'];
const DEPT_ALIAS = { ...Object.fromEntries(DEPT_NAMES.map((d) => [d.toLowerCase(), d])),
  production: 'Prod', 'production assy': 'Prod', maintenance: 'Maint', 'store moulding': 'Moulding Store',   // 07-12-2026: the rework list's Production Assy = the Prod login
  'stores / scm': 'Kitting Store', 'sqa / purchase': 'Supplier' };
export const deptName = (d) => DEPT_ALIAS[tidy(d).replace(/\s+/g, ' ').toLowerCase()] || tidy(d);

/** the department of an entry row: as written (one spelling), else the guess — never empty */
// 28-12-2026: "Not set" is no department — it is worked out as an empty one
export const noDept = (d) => /^(|not set|not given|-|—)$/i.test(tidy(d));
export const deptOfRow = (x, kind, written = deptName) => (noDept(x?.dept) ? '' : written(x?.dept)) || guessDept(kind, x?.reason, x?.cat);

/**
 * 31-12-2026: the department shown beside a reason = the one with the MOST minutes / pieces of it, not the department of its first
 * entry (30-12: "Tub Shortage" stood under Moulding with 3 min, though Moulding Store had 13 of its 16 min).
 *   addDept(o, dept, v) keeps the amounts on o.deptBy · deptMost(o) → the name (a tie: the first one written)
 */
export function addDept(o, dept, v) {
  if (!o.deptBy) o.deptBy = new Map();
  o.deptBy.set(dept, (o.deptBy.get(dept) || 0) + (Number(v) || 0));
  o.dept = deptMost(o);
  return o;
}
export function deptMost(o) {
  let best = o?.dept || '', max = -1;
  for (const [d, v] of o?.deptBy || []) if (v > max) { best = d; max = v; }
  return best;
}

/** 6M — the category of a root cause (RCA / CAPA) */
export const RCA_CATS = ['Man', 'Machine', 'Material', 'Method', 'Measurement', 'Environment'];
export const RCA_CAT_HINT = {
  Man: 'operator skill, training, absence, handling',
  Machine: 'machine, jig, fixture, tool, tester, breakdown',
  Material: 'part, supplier, moulding, shortage',
  Method: 'process, SOP, sequence, layout, model change',
  Measurement: 'gauge, tester setting, inspection, scan / data',
  Environment: 'power, air, temperature, dust, light',
};
/** a likely 6M category from the reason and its department (the RCA form starts with it; the department changes it) */
export function guessRcaCat(reason, dept = '') {
  const r = `${tidy(reason)} ${tidy(dept)}`;
  if (/operator|manpower|absent|training|handling|negligen/i.test(r)) return 'Man';
  if (/machine|jig|fixture|tool|tester|breakdown|maint|robot|conveyor/i.test(r)) return 'Machine';
  if (/shortage|supplier|moulding|part|scratch|broken|crack|flash|motor|pcb|store|material/i.test(r)) return 'Material';
  if (/scan|barcode|xml|gauge|inspection|measure|it\b/i.test(r)) return 'Measurement';
  if (/power|air|temperature|dust|light|rain|water/i.test(r)) return 'Environment';
  return 'Method';
}
