/**
 * 01-12-2026: ready-made options for the Daily CAPA form, so a row is filled with a few clicks —
 *   causes (for the why-why), corrective actions, preventive actions and names (responsibility).
 * Order: what the plant itself wrote for this defect before (its saved RCAs, then the Quality MIS book), then the
 * general options of the chosen 6M category. No repeats; short lists.
 */
import { rcaHint } from './rcaBook';

const t = (s) => String(s ?? '').trim();
export const CAT_CAUSES = {
  Man: ['Operator skipped the step', 'New / untrained operator at the station', 'Operator did not follow the work instruction', 'Handling damage by the operator', 'Operator changed / on leave — replacement not trained'],
  Machine: ['Fixture / jig worn or loose', 'Torque tool not calibrated', 'Machine setting drifted', 'Tool / die worn', 'Breakdown — preventive maintenance not done'],
  Material: ['Part out of specification from the supplier', 'Moulding defect in the part (flash / warpage / short shot)', 'Part damaged in handling or storage', 'Wrong / mixed part issued to the line', 'Part shortage — alternate part used'],
  Method: ['No work instruction / SOP at the station', 'SOP not clear for this model', 'Sequence of work not defined', 'Model change-over not planned', 'No check point after this operation'],
  Measurement: ['Gauge not available / not calibrated', 'Check point missing in the inspection', 'Wrong inspection method', 'Acceptance limit not defined'],
  Environment: ['Power fluctuation', 'Poor lighting at the station', 'Dust / contamination at the station', 'Congested work area'],
};
export const CAT_ACTIONS = {
  Man: ['Operator retrained on the work instruction', 'Skill matrix updated — only a trained operator at the station', 'Operator counselled and the step re-demonstrated'],
  Machine: ['Fixture / jig repaired and verified', 'Torque tool calibrated and setting locked', 'Machine setting corrected and recorded', 'Tool / die replaced'],
  Material: ['Defective lot segregated and returned to the supplier', 'Supplier informed — 8D asked', '100 % sorting of the stock at the line', 'Part replaced and the unit reworked'],
  Method: ['Work instruction made / corrected and displayed', 'Sequence of work defined and the operator trained', 'Check point added after the operation'],
  Measurement: ['Gauge provided / calibrated', 'Check point added in the inspection sheet', 'Inspection method corrected and the inspector trained'],
  Environment: ['Stabiliser / UPS provided at the station', 'Lighting improved at the station', '5S done at the station'],
};
export const PREVENTIVE = ['Added to the start-up check sheet', 'Poka-yoke / fixture provided so it cannot be missed', 'SOP / work instruction updated and displayed', 'One-point lesson displayed at the station', 'Daily audit point added for the line leader', 'Incoming inspection tightened for this part', 'Supplier corrective action (8D) taken and verified', 'Preventive maintenance schedule updated', 'Horizontal deployment on the other lines'];

const uniq = (lists, max) => { const out = [], seen = new Set(); for (const l of lists) for (const x of l || []) { const s = t(x); const k = s.toLowerCase(); if (s && s.length > 2 && !seen.has(k)) { seen.add(k); out.push(s); } } return out.slice(0, max); };

/**
 * reason: the defect / idle reason · cat: the chosen 6M · hist: the saved RCAs ({ key: rec }) to learn from · dept
 * → { causes, actions, preventive, owners }
 */
export function capaOptions({ reason = '', cat = '', hist = {}, dept = '' } = {}) {
  const same = Object.values(hist || {}).filter((x) => x && t(x.reason).toLowerCase() === t(reason).toLowerCase()).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const all = Object.values(hist || {}).filter(Boolean);
  const book = rcaHint(reason);
  return {
    causes: uniq([same.map((x) => x.rootCause), same.flatMap((x) => x.whys || []), book.c, CAT_CAUSES[cat]], 10),
    actions: uniq([same.map((x) => x.action), book.a, CAT_ACTIONS[cat]], 10),
    preventive: uniq([same.map((x) => x.preventive), PREVENTIVE], 9),
    owners: uniq([same.map((x) => x.owner), all.filter((x) => dept && t(x.dept).toLowerCase() === t(dept).toLowerCase()).map((x) => x.owner), all.map((x) => x.owner)], 12),
  };
}
