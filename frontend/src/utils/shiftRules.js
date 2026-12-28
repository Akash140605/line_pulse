/**
 * Shift rules (21-12-2026, plant: "ek tab bna kr yeh rules dal do budget me") — the Zeustech shift master (Shift Mapping
 * export, DEHRADUN-262 / C3) and how a day's punches turn into P-P / P-A / A-P / A-A / MIS and OT hours.
 * Times are minutes from midnight. What the sheet itself does was checked on 24,071 day cells of Nov–Dec 2026:
 *   OT        = the time after the shift end, only once it is at least "OT After" (45 min), in half hours rounded to the
 *               nearest (floor((min + 15) / 30) / 2)          — 98% of G84 days, 91% of C82 days match
 *   OT on an off day = every worked hour, down to the half hour
 *   P-P       = worked ≥ Full day hours (7:30) and in ≤ start + 30 min (no P-P was worked under 7:30, none came later)
 *   A-P       = came more than ~30 min late (first half absent) · P-A = on time, worked ≥ Half day hours, < Full day hours
 *   A-A       = worked under Half day hours · MIS = a punch in without a punch out
 */
import { addCost } from './attendance';

export const SHIFT_SEED = [
  // DEHRADUN-C8 (22-12-2026, the plant's second Shift Mapping export — the codes of the attendance sheet: G84, C82, C86 …)
  {code: "AF8", loc: "DEHRADUN-C8", start: 840, end: 1320, next: false, dur: 480, hdTime: 1110, hdHrs: 225, fdHrs: 450, inStart: 90, outEnd: 600, type: "AFTERNOON", flex: false, otBefore: 30, otAfter: 30, breaks: []},
  {code: "C81", loc: "DEHRADUN-C8", start: 420, end: 930, next: false, dur: 480, hdTime: 660, hdHrs: 210, fdHrs: 450, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 660, 690]]},
  {code: "C82", loc: "DEHRADUN-C8", start: 480, end: 990, next: false, dur: 480, hdTime: 660, hdHrs: 210, fdHrs: 450, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 660, 690]]},
  {code: "C83", loc: "DEHRADUN-C8", start: 420, end: 1140, next: false, dur: 690, hdTime: 660, hdHrs: 340, fdHrs: 680, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 660, 690]]},
  {code: "C86", loc: "DEHRADUN-C8", start: 1200, end: 270, next: true, dur: 480, hdTime: 1425, hdHrs: 210, fdHrs: 450, inStart: 60, outEnd: 240, type: "NIGHT", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 1380, 1410]]},
  {code: "C88", loc: "DEHRADUN-C8", start: 1140, end: 420, next: true, dur: 690, hdTime: 1425, hdHrs: 340, fdHrs: 680, inStart: 60, outEnd: 60, type: "NIGHT", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 1380, 1410]]},
  {code: "C90", loc: "DEHRADUN-C8", start: 480, end: 1200, next: false, dur: 690, hdTime: 660, hdHrs: 340, fdHrs: 680, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 720, 750]]},
  {code: "G101", loc: "DEHRADUN-C8", start: 360, end: 870, next: false, dur: 480, hdTime: 600, hdHrs: 225, fdHrs: 450, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 60, otAfter: 60, breaks: []},
  {code: "G102", loc: "DEHRADUN-C8", start: 660, end: 1170, next: false, dur: 480, hdTime: 885, hdHrs: 240, fdHrs: 450, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 60, otAfter: 60, breaks: []},
  {code: "G103", loc: "DEHRADUN-C8", start: 840, end: 1350, next: false, dur: 480, hdTime: 1065, hdHrs: 225, fdHrs: 450, inStart: 30, outEnd: 600, type: "AFTERNOON", flex: false, otBefore: 60, otAfter: 60, breaks: []},
  {code: "G84", loc: "DEHRADUN-C8", start: 540, end: 1050, next: false, dur: 480, hdTime: 780, hdHrs: 210, fdHrs: 450, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 780, 810]]},
  {code: "G85", loc: "DEHRADUN-C8", start: 540, end: 1260, next: false, dur: 690, hdTime: 780, hdHrs: 340, fdHrs: 680, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 780, 810]]},
  {code: "M47", loc: "DEHRADUN-C8", start: 360, end: 840, next: false, dur: 480, hdTime: 630, hdHrs: 225, fdHrs: 450, inStart: 90, outEnd: 600, type: "MORNING", flex: false, otBefore: 30, otAfter: 30, breaks: []},
  {code: "N87", loc: "DEHRADUN-C8", start: 1260, end: 330, next: true, dur: 480, hdTime: 1380, hdHrs: 210, fdHrs: 450, inStart: 60, outEnd: 600, type: "NIGHT", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 1380, 1410]]},
  {code: "N91", loc: "DEHRADUN-C8", start: 1140, end: 210, next: true, dur: 480, hdTime: 1320, hdHrs: 225, fdHrs: 420, inStart: 45, outEnd: 300, type: "NIGHT", flex: false, otBefore: 30, otAfter: 45, breaks: [["Lunch", 1380, 1410]]},
  {code: "N92", loc: "DEHRADUN-C8", start: 1200, end: 480, next: true, dur: 720, hdTime: 1380, hdHrs: 330, fdHrs: 690, inStart: 60, outEnd: 120, type: "NIGHT", flex: false, otBefore: 45, otAfter: 45, breaks: []},
  {code: "N93", loc: "DEHRADUN-C8", start: 1260, end: 540, next: true, dur: 690, hdTime: 1380, hdHrs: 340, fdHrs: 680, inStart: 45, outEnd: 90, type: "NIGHT", flex: false, otBefore: 45, otAfter: 45, breaks: []},
  {code: "NS8", loc: "DEHRADUN-C8", start: 1320, end: 360, next: true, dur: 480, hdTime: 90, hdHrs: 225, fdHrs: 450, inStart: 90, outEnd: 300, type: "NIGHT", flex: false, otBefore: 30, otAfter: 30, breaks: []},
  // DEHRADUN-262 / C3
  {code: "A12", loc: "DEHRADUN-262", start: 420, end: 930, next: false, dur: 480, hdTime: 660, hdHrs: 210, fdHrs: 450, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 660, 690]]},
  {code: "A13", loc: "DEHRADUN-262", start: 480, end: 990, next: false, dur: 480, hdTime: 660, hdHrs: 210, fdHrs: 450, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 720, 750]]},
  {code: "A18", loc: "DEHRADUN-262", start: 420, end: 1140, next: false, dur: 690, hdTime: 660, hdHrs: 340, fdHrs: 680, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 660, 690]]},
  {code: "A20", loc: "DEHRADUN-262", start: 480, end: 1200, next: false, dur: 690, hdTime: 660, hdHrs: 340, fdHrs: 680, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 720, 750]]},
  {code: "AF6", loc: "DEHRADUN-262", start: 840, end: 1320, next: false, dur: 480, hdTime: 1110, hdHrs: 225, fdHrs: 450, inStart: 90, outEnd: 600, type: "AFTERNOON", flex: false, otBefore: 30, otAfter: 30, breaks: []},
  {code: "AF7", loc: "DEHRADUN-C3/1", start: 840, end: 1320, next: false, dur: 480, hdTime: 1110, hdHrs: 225, fdHrs: 450, inStart: 90, outEnd: 600, type: "AFTERNOON", flex: false, otBefore: 30, otAfter: 30, breaks: []},
  {code: "G110", loc: "DEHRADUN-262", start: 360, end: 870, next: false, dur: 480, hdTime: 600, hdHrs: 225, fdHrs: 450, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 60, otAfter: 60, breaks: []},
  {code: "G111", loc: "DEHRADUN-262", start: 660, end: 1170, next: false, dur: 480, hdTime: 885, hdHrs: 240, fdHrs: 450, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 60, otAfter: 60, breaks: []},
  {code: "G112", loc: "DEHRADUN-262", start: 840, end: 1350, next: false, dur: 480, hdTime: 1065, hdHrs: 225, fdHrs: 450, inStart: 30, outEnd: 600, type: "AFTERNOON", flex: false, otBefore: 60, otAfter: 60, breaks: []},
  {code: "G19", loc: "DEHRADUN-262", start: 540, end: 1050, next: false, dur: 480, hdTime: 780, hdHrs: 210, fdHrs: 450, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 780, 810]]},
  {code: "G28", loc: "DEHRADUN-262", start: 540, end: 1260, next: false, dur: 690, hdTime: 780, hdHrs: 340, fdHrs: 680, inStart: 30, outEnd: 600, type: "MORNING", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 780, 810]]},
  {code: "M3", loc: "DEHRADUN-262", start: 1200, end: 270, next: true, dur: 480, hdTime: 1425, hdHrs: 210, fdHrs: 450, inStart: 60, outEnd: 240, type: "NIGHT", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 60, 90]]},
  {code: "M45", loc: "DEHRADUN-262", start: 360, end: 840, next: false, dur: 480, hdTime: 630, hdHrs: 225, fdHrs: 450, inStart: 90, outEnd: 600, type: "MORNING", flex: false, otBefore: 30, otAfter: 30, breaks: []},
  {code: "M46", loc: "DEHRADUN-C3/1", start: 360, end: 840, next: false, dur: 480, hdTime: 630, hdHrs: 225, fdHrs: 450, inStart: 90, outEnd: 600, type: "MORNING", flex: false, otBefore: 30, otAfter: 30, breaks: []},
  {code: "N14", loc: "DEHRADUN-262", start: 1260, end: 330, next: true, dur: 480, hdTime: 1380, hdHrs: 210, fdHrs: 450, inStart: 60, outEnd: 600, type: "NIGHT", flex: false, otBefore: 45, otAfter: 45, breaks: [["Dinner", 1380, 1410]]},
  {code: "N17", loc: "DEHRADUN-262", start: 1200, end: 480, next: true, dur: 720, hdTime: 1380, hdHrs: 330, fdHrs: 690, inStart: 60, outEnd: 120, type: "NIGHT", flex: false, otBefore: 45, otAfter: 45, breaks: []},
  {code: "N18", loc: "DEHRADUN-262", start: 1260, end: 540, next: true, dur: 690, hdTime: 1380, hdHrs: 340, fdHrs: 680, inStart: 45, outEnd: 90, type: "NIGHT", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 1380, 1410]]},
  {code: "NS6", loc: "DEHRADUN-262", start: 1320, end: 360, next: true, dur: 480, hdTime: 90, hdHrs: 225, fdHrs: 450, inStart: 90, outEnd: 300, type: "NIGHT", flex: false, otBefore: 30, otAfter: 30, breaks: []},
  {code: "NS7", loc: "DEHRADUN-C3/1", start: 1320, end: 360, next: true, dur: 480, hdTime: 90, hdHrs: 225, fdHrs: 450, inStart: 90, outEnd: 300, type: "NIGHT", flex: false, otBefore: 30, otAfter: 30, breaks: []},
  {code: "S3", loc: "DEHRADUN-262", start: 1140, end: 420, next: true, dur: 690, hdTime: 1425, hdHrs: 340, fdHrs: 680, inStart: 60, outEnd: 60, type: "NIGHT", flex: false, otBefore: 45, otAfter: 45, breaks: [["Lunch", 1380, 1410]]},
];

/** HR wage rates (21-12-2026, plant: "hr ne jo diya") — ₹ a month */
export const WAGE_SEED = [
  { cat: 'Unskilled', month: 13134 },
  { cat: 'Semiskilled', month: 13567 },
  { cat: 'Skilled', month: 13999 },
  { cat: 'Highly skilled', month: 14727 },
];
export const RULE_DEFAULTS = { days: 30, otX: 2, lateCut: 30, lateEx: 10 };

export const hm = (m) => { if (m == null || !Number.isFinite(m)) return '—'; const v = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; };
export const dur = (m) => (m == null || !Number.isFinite(m) ? '—' : `${Math.floor(Math.abs(m) / 60)}:${String(Math.round(Math.abs(m) % 60)).padStart(2, '0')}`);
/** '8:30', '08:30:00', '8.30' → 510; '' / 'null' → null */
export function toMin(v) {
  const s = String(v ?? '').trim(); if (!s || s === 'null') return null;
  const m = s.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?$/); if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]); return h < 48 && mi < 60 ? h * 60 + mi : null;
}

/** the Zeustech "Shift Mapping" CSV → shifts (the columns of its export) */
export function parseShiftCsv(text) {
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const head = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const col = (re) => head.findIndex((h) => re.test(h));
  const C = { code: col(/^shift code/), loc: col(/^location/), start: col(/^start time/), end: col(/^end time/), next: col(/^ending date/), dur: col(/^duration/),
    hdTime: col(/^half day time/), hdHrs: col(/^half day hrs/), fdHrs: col(/^full day/), inStart: col(/^punch in start/), outEnd: col(/^punch out end/),
    type: col(/^shift type/), flex: col(/^flexible/), otBefore: col(/^ot before/), otAfter: col(/^ot after/) };
  if (C.code < 0 || C.start < 0 || C.end < 0) return [];
  const B = [['Lunch', col(/^lunch/)], ['Dinner', col(/^dinner/)], ['Break I', col(/^break 1/)], ['Break II', col(/^break 2/)], ['Break III', col(/^break 3/)]];
  const out = [];
  for (const l of lines.slice(1)) {
    const c = l.split(',').map((x) => x.trim()); const g = (k) => (C[k] >= 0 ? c[C[k]] : '');
    if (!g('code')) continue;
    const breaks = [];
    for (const [lab, i] of B) {
      if (i < 0 || !c[i]) continue;
      const [a, b] = c[i].split(' - ').map(toMin);
      if (a != null && b != null && !(a === 0 && b === 0)) breaks.push([lab, a, b]);
    }
    out.push({ code: g('code'), loc: g('loc'), start: toMin(g('start')), end: toMin(g('end')), next: g('next') === '1', dur: toMin(g('dur')), hdTime: toMin(g('hdTime')),
      hdHrs: toMin(g('hdHrs')), fdHrs: toMin(g('fdHrs')), inStart: toMin(g('inStart')), outEnd: toMin(g('outEnd')), type: g('type'), flex: g('flex') === '1',
      otBefore: toMin(g('otBefore')), otAfter: toMin(g('otAfter')), breaks });
  }
  return out.filter((s) => s.start != null && s.end != null);
}

/** the shift on one time line: start, end (+1 day for a night shift), its breaks on the same line */
export function shiftLine(s) {
  const S = s.start, E = s.end + (s.next || s.end <= s.start ? 1440 : 0);
  const breaks = (s.breaks || []).map(([lab, a, b]) => { let A = a, Bb = b; if (A < S - 120) A += 1440; if (Bb < A) Bb += 1440; return [lab, A, Bb]; });
  return { S, E, breaks, span: E - S, brk: breaks.reduce((t, [, a, b]) => t + Math.max(0, Math.min(b, E) - Math.max(a, S)), 0) };
}
const halfHrs = (min) => Math.floor((min + 15) / 30) / 2;   // to the nearest half hour, as the sheet

/**
 * one day's punches by a shift → { worked, brk, late, early, status, ot, otBefore, otAfter, steps[] }
 * inT / outT in minutes (outT null = no punch out); off = a weekly off / holiday (every worked hour is OT)
 */
export function evalPunch(s, inT, outT, { off = false, lateCut = RULE_DEFAULTS.lateCut, lateEx = RULE_DEFAULTS.lateEx } = {}) {
  const L = shiftLine(s); const steps = [];
  if (inT == null && outT == null) return { status: off ? 'OFF' : 'A-A', worked: 0, ot: 0, steps: [off ? 'No punch on an off day: OFF.' : 'No punch: absent (A-A).'] };
  if (inT == null) return { status: 'MIS', worked: 0, ot: 0, steps: ['A punch out without a punch in: MIS (miss punch) — the HR corrects it.'] };
  let i = inT;
  if (L.E > 1440 && i < L.S - (s.inStart || 0) - 120) i += 1440;   // a night shift's punch after midnight
  steps.push(`Shift ${s.code}: ${hm(L.S)} – ${hm(L.E)}${L.E > 1440 ? ' (next day)' : ''} · ${dur(L.span)} long${L.brk ? `, less ${dur(L.brk)} of ${L.breaks.map((b) => b[0].toLowerCase()).join(' + ')} = ${dur(L.span - L.brk)}` : ''}.`);
  const open = L.S - (s.inStart || 0);
  if (i < open) steps.push(`In ${hm(i)} is before the punch-in window opens (${hm(open)} = start − ${dur(s.inStart)}): the machine may not take it for this shift.`);
  if (outT == null) return { status: 'MIS', worked: 0, ot: 0, late: Math.max(0, i - L.S), steps: [...steps, `In ${hm(i)}, no punch out: MIS (miss punch) — paid as present until the HR corrects it.`] };
  let o = outT; while (o <= i) o += 1440;
  const close = L.E + (s.outEnd || 0);
  if (o > close) steps.push(`Out ${hm(o)} is after the punch-out window closes (${hm(close)} = end + ${dur(s.outEnd)}).`);
  const brk = L.breaks.reduce((t, [, a, b]) => t + Math.max(0, Math.min(b, o) - Math.max(a, i)), 0);
  const worked = o - i - brk;
  steps.push(`In ${hm(i)}, out ${hm(o)}: ${dur(o - i)} at the plant${brk ? ` − ${dur(brk)} break` : ''} = ${dur(worked)} worked.`);
  const late = Math.max(0, i - L.S), early = Math.max(0, L.E - o);
  if (off) {
    const ot = Math.floor(worked / 30) / 2;
    steps.push(`Off day: every worked hour is OT, down to the half hour = ${ot} h OT.`);
    return { status: 'OFF', worked, brk, late, early, ot, otBefore: 0, otAfter: ot, steps };
  }
  if (late > lateEx && late <= lateCut) steps.push(`Came ${dur(late)} late: after the ${lateEx}-min late excuse, a late mark only (within ${lateCut} min).`);
  let status;
  if (worked < (s.hdHrs || 0)) { status = 'A-A'; steps.push(`Worked ${dur(worked)} < Half day hours ${dur(s.hdHrs)}: absent (A-A).`); }
  else if (late > lateCut) { status = 'A-P'; steps.push(`Came ${dur(late)} late (more than ${lateCut} min): first half absent, second half present (A-P).`); }
  else if (worked >= (s.fdHrs || 0)) { status = 'P-P'; steps.push(`Worked ${dur(worked)} ≥ Full day hours ${dur(s.fdHrs)}: full day (P-P).`); }
  else { status = 'P-A'; steps.push(`Worked ${dur(worked)}: ≥ Half day ${dur(s.hdHrs)} but < Full day ${dur(s.fdHrs)} — left early (P-A).`); }
  const after = o - L.E, before = L.S - i;
  const otAfter = after >= (s.otAfter ?? 45) ? halfHrs(after) : 0;
  // OT before: the sheet never pays coming early (NS8: in 21:30 for 22:00 with OT Before 0:30 → 0 OT on every day), so it is shown, not counted
  const otBefore = 0;
  if (after > 0) steps.push(after >= (s.otAfter ?? 45) ? `Stayed ${dur(after)} after the end (≥ OT After ${dur(s.otAfter)}): ${otAfter} h OT (to the nearest half hour).` : `Stayed ${dur(after)} after the end: under OT After ${dur(s.otAfter)}, no OT.`);
  if (before >= (s.otBefore ?? 45)) steps.push(`Came ${dur(before)} before the start: the sheet pays no OT for coming early.`);
  return { status, worked, brk, late, early, ot: otAfter + otBefore, otBefore, otAfter, steps };
}

/**
 * HR wages → ₹ a day, an hour, an OT hour. HR's figures are the BASIC of the plant's Salary sheet (21-12-2026): wages paid =
 * basic + PF 13 % + ESI 3.25 % + service charge 4 % (13,134 → 15,793.64); OT is paid on basic + ESI + service charge 2 %
 * (13,134 → 13,823.53) ÷ days ÷ 8 × OT ×. These are the budget sheet's own rates (Unskilled 15,794 / 13,824 …).
 */
export const wageRow = (w, days = RULE_DEFAULTS.days, otX = RULE_DEFAULTS.otX, pct = {}) => {
  const b = Number(w.month) || 0, P = (k, d) => (Number(pct[k] ?? d) || 0) / 100;
  const ctc = b * (1 + P('pf', 13) + P('esi', 3.25) + P('scW', 4)), otBase = b * (1 + P('esi', 3.25) + P('scOt', 2));
  const day = ctc / (days || 30), hr = day / 8;
  return { ...w, basic: b, ctc, otBase, day, hr, otHr: (otBase / (days || 30) / 8) * (otX || 2) };
};

/**
 * 26-12-2026 (plant: "shift and wages rules sahi se lgao"): the HR rate of a PERSON — by the CADRE of the attendance sheet, as HR pays
 * (Highly skilled has its own rate; Team Lease people by their own cadre), OT × of the rules (2) for everybody. Before, the actual took the
 * budget sheet's columns: OT × 1 for Skilled / Team Lease and ₹ 0 for a few (Team Lease in DA QA, Skilled in Pantry).
 * A category changed by hand in the people list (Unskilled / Semiskilled) wins over the sheet's cadre.
 */
export function wageClassOf(cat, cadre) {
  const c = String(cadre || '').trim().toUpperCase();
  const by = c.startsWith('HIGH') ? 'Highly skilled' : c.startsWith('SEMI') ? 'Semiskilled' : c.includes('SKILLED') && !c.startsWith('UN') ? 'Skilled' : 'Unskilled';
  if (cat === 'Unskilled' || cat === 'Semiskilled') return cat;
  if (cat === 'Skilled') return by === 'Highly skilled' ? by : 'Skilled';
  return by;   // Team Lease: by its cadre
}
/** the saved rules (or the built-in ones) → (cat, cadre) → a rate column { wage, wDiv, otRate, otDiv, otX }, as the budget plan's columns */
export function hrRates(rules, pct = {}) {
  const days = Number(rules?.days) || RULE_DEFAULTS.days, otX = Number(rules?.otX) || RULE_DEFAULTS.otX;
  const list = rules?.wages?.length ? rules.wages : WAGE_SEED;
  const by = new Map(list.map((w) => { const r = wageRow(w, days, otX, pct); return [String(w.cat).toLowerCase(), { label: w.cat, wage: r.ctc, wDiv: days, otRate: r.otBase, otDiv: days, otX }]; }));
  return (cat, cadre) => by.get(wageClassOf(cat, cadre).toLowerCase()) || by.get('unskilled') || null;
}

/**
 * the sheet's day cells of one shift code → how well the rules give its status / OT; a code not in the master is tried at
 * every half-hour start (8:30 long, lunch 4 h after the start, as A12 / A13 / G19) and the best one is shown as "looks like"
 * cells: [[in, out, status, ot]] (times 'HH:MM')
 */
export function checkCode(cells, shift) {
  const use = cells.filter((c) => ['P-P', 'P-A', 'A-P'].includes(c[2]) && toMin(c[0]) != null && toMin(c[1]) != null);
  const score = (s) => { let st = 0, ot = 0; for (const c of use) { const r = evalPunch(s, toMin(c[0]), toMin(c[1])); if (r.status === c[2]) st += 1; if (Math.abs(r.ot - (Number(c[3]) || 0)) < 1e-6) ot += 1; } return { st, ot, n: use.length }; };
  if (!use.length) return { n: 0, shift: shift || null, inMaster: !!shift };
  if (shift) return { ...score(shift), shift, inMaster: true };
  let best = null;
  const sample = use.length > 1500 ? use.filter((_, k) => k % Math.ceil(use.length / 1500) === 0) : use;
  for (let st = 300; st <= 1320; st += 30) {
    const s = { code: '?', start: st, end: (st + 510) % 1440, next: st + 510 >= 1440, hdHrs: 210, fdHrs: 450, inStart: 90, outEnd: 600, otBefore: 45, otAfter: 45, breaks: [['Lunch', (st + 240) % 1440, (st + 270) % 1440]] };
    let a = 0; for (const c of sample) { const r = evalPunch(s, toMin(c[0]), toMin(c[1])); if (r.status === c[2]) a += 1; if (Math.abs(r.ot - (Number(c[3]) || 0)) < 1e-6) a += 1; }
    if (!best || a > best.a) best = { a, s };
  }
  return { ...score(best.s), shift: best.s, inMaster: false };
}

/**
 * 21-12-2026 (plant: "rules sheet sb hai, november ki sheet punch hai sb lga kr tb budget vs actual do … jo rules se ot change
 * hoga"): the attendance worked out again from every person's punches by the shift rules — status (P-P / ½ / A-A / MIS) and OT
 * from in / out, not the sheet's own STATUS and OT columns. Same shape as parseMuster's groups, so attVsBudget takes it as is.
 *   shift of a day: the shift master by its code, else the start that fits the code's punches best (checkCode)
 *   off day: the sheet says OFF / WO, or A-A with punches and OT (a Sunday / holiday worked): every worked hour is OT
 * → { att, diff: { days, stSame, otSheet, otRules, rows: [{ c, n, d, s, cat, date, shift, in, out, sheet:[st, ot], rules:[st, ot] }] } }
 */
export function rulesAtt(att, persons, shifts = SHIFT_SEED, opts = {}) {
  if (!att || !persons?.length) return null;
  const byCode = new Map(shifts.map((s) => [s.code, s]));
  const cells = new Map();
  for (const p of persons) for (const v of Object.values(p.x || {})) { const k = v[0] || ''; if (!cells.has(k)) cells.set(k, []); cells.get(k).push([v[1], v[2], v[4], v[5]]); }
  // a code not in the master: its shift as its punches fit best, used only when that fits the sheet's own OT on 90 % of its days
  const shiftOf = new Map(); const fit = new Map();
  for (const [k, cs] of cells) {
    if (byCode.has(k)) { shiftOf.set(k, byCode.get(k)); fit.set(k, { inMaster: true }); continue; }
    const r = k ? checkCode(cs) : null;
    const ok = r && r.n >= 10 && r.ot / r.n >= 0.9;
    shiftOf.set(k, ok ? r.shift : null); fit.set(k, r ? { inMaster: false, n: r.n, ot: r.n ? r.ot / r.n : 0, used: !!ok, shift: r.shift } : { used: false });
  }
  const out = [];   // the same people with the status / OT of the rules in every day
  const groups = {}; const diff = { days: 0, stSame: 0, otSheet: 0, otRules: 0, otUp: 0, otDown: 0, rows: [] };
  for (const p of persons) {
    const key = `${p.d}|${p.s}`; const cat = p.cat; const px = {}; out.push({ ...p, x: px });
    const g = groups[key] || (groups[key] = { dept: p.d, sub: p.s, heads: 0, cats: {}, days: {} });
    if (!p.part) { g.heads += 1; g.cats[cat] = (g.cats[cat] || 0) + 1; }   // a person moved in the month: one head
    for (const [date, v] of Object.entries(p.x || {})) {
      if (opts.range && (date < opts.range.from || date > opts.range.to)) continue;   // 26-12-2026: a date range (the shift codes are still found from the whole month)
      const [code, tin, tout, , st0, ot0] = v; const st = String(st0 || '').toUpperCase(); const otS = Number(ot0) || 0;
      const sh = shiftOf.get(code || '');
      const i = toMin(tin), o = toMin(tout);
      const hol = st === 'HD' || st === 'H' || st === 'HLD';   // a holiday: the sheet's status stays, worked hours are OT
      const offDay = hol || st === 'OFF' || st === 'WO' || st === 'WOFF' || (st === 'A-A' && i != null && o != null && otS > 0);
      let rs = st, ot = otS;
      if (sh && (i != null || o != null)) { const r = evalPunch(sh, i, o, { off: offDay, ...opts }); rs = hol ? st : offDay && r.status === 'MIS' ? 'OFF' : r.status;   // one punch on an off day: no day's pay (HR's sheet says OFF)
        ot = r.ot || 0; }
      else if (offDay && !hol) rs = 'OFF';
      const day = g.days[date] || (g.days[date] = {});
      const x = day[cat] || (day[cat] = { h: 0, p: 0, mis: 0, a: 0, off: 0, hrs: 0, ot: 0, wo: 0 }); const p0 = x.p;
      if (rs === 'P-P') x.p += 1;
      else if (rs === 'P-A' || rs === 'A-P') { x.p += 0.5; x.a += 0.5; }
      else if (rs === 'MIS') { x.p += 1; x.mis += 1; }
      else if (rs === 'OFF') { x.off += 1; if (ot > 0) x.wo += 1; }
      else x.a += 1;
      if (x.p > p0) x.h += 1; x.ot += ot; addCost(x, p.rt, x.p - p0, ot, p.mc ? p.mc[date] || { w: 0, o: 0 } : null);
      px[date] = [code, tin, tout, v[3], rs, ot];
      diff.days += 1; if (rs === (offDay && st === 'A-A' ? 'OFF' : st)) diff.stSame += 1;
      if (!sh) diff.noShift = (diff.noShift || 0) + 1;
      diff.otSheet += otS; diff.otRules += ot; if (ot > otS) diff.otUp += ot - otS; else diff.otDown += otS - ot;
      if (Math.abs(ot - otS) > 1e-6 || (rs !== st && !(offDay && rs === 'OFF')))
        diff.rows.push({ c: p.c, n: p.n, d: p.d, s: p.dn || p.s, cat, date, shift: code, in: tin, out: tout, sheet: [st, otS], rules: [rs, ot] });
    }
  }
  diff.rows.sort((a, b) => Math.abs(b.rules[1] - b.sheet[1]) - Math.abs(a.rules[1] - a.sheet[1]));
  return { att: { ...att, groups }, persons: out, diff, shiftOf, fit };
}

/** the people with every punched day's status and OT by the shift rules (a day without punches keeps the sheet's) */
export const rulesPersons = (persons, rules) => rulesAtt({ groups: {} }, persons, rules?.shifts?.length ? rules.shifts : SHIFT_SEED)?.persons || persons || [];
