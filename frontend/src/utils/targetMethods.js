/**
 * Two ways to set a model's target cycle from its own scan history (model_control.php gaps between pieces):
 *
 *   Method A — "most common cycle":   gaps above A.cap seconds (default 22 s: stops, changeovers, breaks) are left out;
 *              the target is the whole second in which the most pieces were made (the mode).
 *              Covered = pieces made at that speed or faster (their share of the pieces kept).
 *   Method C — "control chart":       the centre line of the control chart = mean of the gaps from 1 s up to A.cap seconds
 *              (same window as Control charts, default 1–22 s), to 0.1 s. Covered = pieces made at that speed or faster.
 *   Method B — "70 % rule":           the same valid scans as Method A and Control charts (gaps 1 s up to A.cap, default 22 s);
 *              the target is the smallest whole second within which B.pct % (default 70 %) of those pieces were made
 *              (= "70 % of valid cycles by …" on the Control charts page).
 *
 * Valid scans of every method = gaps from lowA (default 1 s: double scans / glitches below are eliminated) up to capA.
 * Method A target cycle = A second + addA (default 3 s allowance); B and C targets = their own cycle.
 * Target pieces per hour = 3600 ÷ target cycle. A is usually the strictest, B the most reachable, C (the average running speed) in between.
 */
import { achievedCycle } from './spc';
import { lossMatrix, sumLoss } from './money';
import { serverNow, serverToday } from './serverTime';

export const METHOD_DEFAULTS = { capA: 22, pctB: 70, minPieces: 20, addA: 3, lowA: 1 };

/** Smallest whole second S with share(ceil(gap) ≤ S) ≥ pct. */
export function percentileSecond(gaps, pct) {
  if (!gaps?.length) return null;
  const counts = new Map();
  for (const g of gaps) { const s = Math.max(0, Math.ceil(g)); counts.set(s, (counts.get(s) || 0) + 1); }
  const keys = [...counts.keys()].sort((a, b) => a - b);
  const need = (pct / 100) * gaps.length;
  let cum = 0;
  for (const k of keys) { cum += counts.get(k); if (cum >= need - 1e-9) return { sec: k, upTo: cum, share: (cum / gaps.length) * 100 }; }
  const k = keys[keys.length - 1];
  return { sec: k, upTo: gaps.length, share: 100 };
}

/** Both methods for one model of model_control.php. */
export function modelMethods(m, opts = {}) {
  const o = { ...METHOD_DEFAULTS, ...opts };
  const all = [];
  let qty = 0, days = 0;
  for (const d of Object.values(m.days || {})) { qty += Number(d.q) || 0; if ((Number(d.q) || 0) > 0) days++; for (const g of d.g || []) all.push(g); }
  const low = Number.isFinite(Number(o.lowA)) ? Number(o.lowA) : 1;
  const a = all.filter((g) => g >= low && g <= o.capA);
  const b = a;   // Method B uses the same valid scans (gaps lowA..capA) as Method A and Control charts
  const out = { mmId: m.mmId, model: m.model, modelCode: m.modelCode, company: m.company, line: m.line, qty, days, gaps: all.length,
    low, cap: o.capA, belowLow: all.filter((g) => g < low).length, aboveCap: all.filter((g) => g > o.capA).length, valid: a.length };
  out.avg = a.length ? a.reduce((s, g) => s + g, 0) / a.length : null;           // average running cycle (gaps ≤ cap)
  out.avgPph = out.avg ? 3600 / out.avg : null;
  if (a.length < o.minPieces) { out.A = null; out.B = null; out.C = null; out.tooFew = true; return out; }
  const ach = achievedCycle(a);
  const tA = ach.sec > 0 ? ach.sec + (Number(o.addA) || 0) : null;   // target cycle = A + allowance
  out.A = { sec: ach.sec, target: tA, add: Number(o.addA) || 0, pph: tA ? 3600 / tA : null, upTo: ach.upTo, share: ach.upToShare, kept: a.length, removed: all.length - a.length };
  const p = percentileSecond(b, o.pctB);
  out.B = p ? { sec: p.sec, pph: p.sec > 0 ? 3600 / p.sec : null, upTo: p.upTo, share: p.share, kept: b.length } : null;
  const cSec = Math.round(out.avg * 10) / 10;
  const cUp = a.filter((g) => g <= cSec).length;
  out.C = cSec > 0 ? { sec: cSec, pph: 3600 / cSec, upTo: cUp, share: (cUp / a.length) * 100, kept: a.length } : null;
  out.diffPct = out.A?.pph && out.B?.pph ? ((out.A.pph - out.B.pph) / out.B.pph) * 100 : null;   // how much stricter A is
  return out;
}

/** All models: rows sorted by quantity. models = controlData(All) models (mmId may be "L2-123"). */
export function methodRows(models, opts = {}) {
  return (models || []).map((m) => modelMethods({ ...m, mmId: String(m.mmId).replace(/^L\d+-/, '') }, opts)).sort((x, y) => y.qty - x.qty);
}

/** Targets object {mmId: {cycle}} of one line from a method ('A' | 'B' | 'C'). */
export function targetsOf(rows, line, method) {
  const t = {};
  for (const r of rows) if (String(r.line) === String(line) && r[method]?.sec > 0) t[String(r.mmId)] = { cycle: method === 'A' ? (r.A.target ?? r.A.sec) : r[method].sec, model: r.model, company: r.company || '' };
  return t;
}

/*
 * Method D = the cycle time of the Model master (Setup → Masters / Model master) + allowance (normally 0).
 * A model is found in the master by its material code (ModelCode), else company + model name, else model name.
 * A model that is not in the master (or has no cycle time there) has NO target on a Method D line (shown as "—").
 */
const an = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');                 // letters and digits only
const baseOf = (s) => an(String(s || '').split(/[/\\(]|\s{1,}(?=[A-Z]{2,}\b)/)[0]);          // the part before "/", "\\", "(" …
let MASTER = null;
let MASTER_AT = null;
/** The model master rows used by Method D (loaded by useAutoTargets / the target pages). */
let MASTER_ALL = null;   // every row, with or without a cycle time (details of a model: segment, "in the master without a cycle")
function indexOf(rows, needCycle) {
  const list = []; const byCode = new Map(); const byA = new Map(); const byLive = new Map();
  for (const r of rows || []) {
    if (needCycle && !(Number(r?.cycle) > 0)) continue;
    if (!r?.model) continue;
    for (const n of r.live || []) if (an(n) && !byLive.has(an(n))) byLive.set(an(n), r);   // 10-12-2026: linked by hand (Live DB master page)
    const x = { r, comp: an(r.company), a: an(r.model), base: baseOf(r.model) };
    list.push(x);
    if (r.code && !byCode.has(an(r.code))) byCode.set(an(r.code), r);
    if (!byA.has(x.a)) byA.set(x.a, []); byA.get(x.a).push(x);
  }
  return { list, byCode, byA, byLive, memo: new Map() };
}
/**
 * 09-12-2026: Model master revisions (backend lib/mmaster.php) — a row keeps hist [{from, cycle}] and active / inactiveFrom,
 * so a day is counted with the cycle the row had THAT day: a revision counts from its date on, the days before keep the old
 * cycle; an inactive row has no target from its inactive day on; a model added by a revision has none before it.
 */
export function rowOn(r, day) {
  if (!r) return null;
  if (r.active === false && (!r.inactiveFrom || !day || day >= r.inactiveFrom)) return { ...r, cycle: null };
  const H = r.hist;
  if (!Array.isArray(H) || !H.length || !day) return r;
  let c = null, any = false;
  for (const h of H) if (!h.from || h.from <= day) { c = h.cycle; any = true; }
  const cyc = any && c != null ? Number(c) : null;
  return cyc === (r.cycle == null ? null : Number(r.cycle)) ? r : { ...r, cycle: cyc };
}
let RAW = [];
let BOUNDS = [];   // the days a revision starts (sorted)
let MASTER_DAY = '';   // the day MASTER is for (today)
const ERA = new Map();
export function setMasterRows(rows, updatedAt = null) {
  RAW = rows || [];
  const b = new Set();
  for (const r of RAW) { for (const h of r?.hist || []) if (h.from) b.add(h.from); if (r?.inactiveFrom) b.add(r.inactiveFrom); }
  BOUNDS = [...b].sort();
  ERA.clear();
  const today = serverToday(); MASTER_DAY = today;
  const now = RAW.map((r) => rowOn(r, today));
  MASTER = indexOf(now, true); MASTER_ALL = indexOf(now, false); MASTER_AT = updatedAt;
}
/** the days the master changed (revisions), for the target periods of the lines */
// 21-12-2026 (plant: "jo naya model master dala, wahi sab jgh use kro"): every day — past days too — takes the Model master as
// it is now. The by-date revisions (a day counted with the cycle the row had that day) are off: the old rows of the first
// masters (PCS/HR cycles such as 20.57 s) are inactive and never come back for an older day.
export const MASTER_BY_DATE = false;
export const masterBounds = () => (MASTER_BY_DATE ? BOUNDS : []);
/** the master index as it was on a day (the same for every day between two revisions) */
function indexOn(day) {
  if (!MASTER_BY_DATE || !day || !BOUNDS.length) return MASTER;
  const era = BOUNDS.filter((b) => b <= day).length;
  if (era === BOUNDS.filter((b) => b <= MASTER_DAY).length) return MASTER;   // the same as today's master
  if (!ERA.has(era)) ERA.set(era, indexOf(RAW.map((r) => rowOn(r, day)), true));
  return ERA.get(era);
}
export const masterLoadedAt = () => MASTER_AT;
export const masterReady = () => !!MASTER;
/** most common cycle of the candidates (same company first) */
function pickOf(c, comp) {
  const same = comp ? c.filter((x) => x.comp === comp) : [];
  const use = same.length ? same : c;
  if (!use.length) return null;
  const n = new Map(); for (const x of use) n.set(Number(x.r.cycle) || 0, (n.get(Number(x.r.cycle) || 0) || 0) + 1);
  const cyc = [...n.entries()].sort((p, q) => q[1] - p[1] || q[0] - p[0])[0][0];
  return use.find((x) => (Number(x.r.cycle) || 0) === cyc).r;
}
/**
 * The master row of a line model ({model, company, modelCode}) or null. The names on the line and in the master are
 * often written a little differently (WT11A4260GD ↔ WT11A4260GD/TL, 85DGRG/FLRB5 ↔ WTT85DGRG/FLRB5, "\\" ↔ "/",
 * MWMSA120GDXKG ↔ MWMSA120GDX(KG) BK HGL), so the match goes step by step:
 *   1 material code = line model code · 2 same letters + digits · 3 master name starts with the line name
 *   4 same part before "/" (or one ends with the other) — always the same company when the company is known.
 * Several candidates: the most common cycle time among them.
 */
/**
 * 11-12-2026 (plant: "model code ke base pe cycle time — nomenclature wali dikkat"): the models of the 4 line databases
 * (api models.php: name, model code, company). One product is often written with several names on the lines
 * (80DBLG/FLRS5 · WTT80DBLG/FLRS5 · 80DBLG/FLRS5 M, all code 1200256); a name the master does not know takes the cycle
 * time of another name with the SAME company and model code — only a code of 6 or more letters / digits or a 5-digit number
 * ("SD", "Z6" are shared by different capacities) and only when every such name gives the same cycle time. The row has viaCode.
 */
let LINE_MODELS = { ver: 0, byCode: new Map(), codeOf: new Map() };
export function setLineModels(list) {
  const byCode = new Map(); const codeOf = new Map();
  for (const x of list || []) {
    const code = an(x.modelCode); const comp = an(x.companyTitle || x.company); const a = an(x.model);
    if (!a) continue;
    if (code && !codeOf.has(`${comp}|${a}`)) codeOf.set(`${comp}|${a}`, code);
    if (code && !codeOf.has(`|${a}`)) codeOf.set(`|${a}`, code);
    if (!isProductCode(code)) continue;
    const k = `${comp}|${code}`;
    if (!byCode.has(k)) byCode.set(k, new Map());
    byCode.get(k).set(a, { model: x.model, company: x.companyTitle || x.company, modelCode: x.modelCode });
  }
  LINE_MODELS = { ver: LINE_MODELS.ver + 1, byCode, codeOf };
}
export const lineModelsReady = () => LINE_MODELS.ver > 0;
/** a code that names ONE product: 6 letters / digits or more, or a number of 5 digits (GODREJ 00576; "SD", "Z6" are shared) */
const isProductCode = (code) => code.length >= 6 || /^\d{5}$/.test(code);
function byCodeOf(M, m, a, comp, match) {
  const code = an(m.modelCode) || LINE_MODELS.codeOf.get(`${comp}|${a}`) || LINE_MODELS.codeOf.get(`|${a}`) || '';
  if (!isProductCode(code)) return null;
  const sibs = LINE_MODELS.byCode.get(`${comp}|${code}`) || (comp ? null : [...LINE_MODELS.byCode.entries()].find(([k]) => k.endsWith(`|${code}`))?.[1]);
  if (!sibs) return null;
  const hits = [];
  for (const [sa, sm] of sibs) { if (sa === a) continue; const r = match(M, sm); if (r) hits.push([r, sm.model]); }
  const cyc = new Set(hits.map(([r]) => Number(r.cycle) || 0));
  if (!hits.length || cyc.size !== 1) return null;   // none, or names of this code with different cycle times: no guess
  return { ...hits[0][0], viaCode: hits[0][1], viaCodeNo: code };
}
function matchIn(M, m) {
  if (!M || !m) return null;
  const a = an(m.model); const comp = an(m.company);
  const key = `${an(m.modelCode)}|${comp}|${a}|${LINE_MODELS.ver}`;
  if (M.memo.has(key)) return M.memo.get(key);
  // 31-12-2026: the model code before the family: GODREJ "UNO 1005.0TB3 DX" (code 00576) took 20 s from the 7 kg "UNO …"
  // family although the same code runs on Line 2 as WSEDGERIO100 5.0TB3DXSLGR, a 10 kg model of 24 s
  let hit = matchName(M, m);
  if (!hit && a) hit = byCodeOf(M, m, a, comp, matchName) || matchFamily(M, m) || byCodeOf(M, m, a, comp, (x, y) => matchName(x, y) || matchFamily(x, y));
  M.memo.set(key, hit || null);
  return hit || null;
}
/** the match by the name (and the master's own material code) — steps 1-4 above */
function matchName(M, m) {
  const a = an(m.model); const comp = an(m.company);
  // 10-12-2026: a line model linked by hand to its master row (its SAP code) wins over every guess by the name
  let hit = (a && M.byLive?.get(a)) || (m.modelCode && M.byCode.get(an(m.modelCode))) || null;
  if (!hit && a) hit = pickOf(M.byA.get(a) || [], comp);
  const okComp = (x) => !comp || !x.comp || x.comp === comp || x.comp.startsWith(comp) || comp.startsWith(x.comp);
  if (!hit && a.length >= 6) hit = pickOf(M.list.filter((x) => okComp(x) && x.a.startsWith(a)), comp);
  if (!hit) {
    const b = baseOf(m.model);
    if (b.length >= 5) hit = pickOf(M.list.filter((x) => okComp(x) && x.base.length >= 5 && (x.base === b || x.base.endsWith(b) || b.endsWith(x.base))), comp);
  }
  if (!hit && a.length >= 6) hit = pickOf(M.list.filter((x) => okComp(x) && x.a.length >= 6 && a.startsWith(x.a)), comp);
  return hit || null;
}
/**
 * 17-12-2026 (plant: "iski cycle time aa rahi thi" — WTT90UDXGTD on Line 2, master rows WTT90UDX/BKSSDG5GTD …): the model's
 * family — the master rows of its company that start like it (8 letters at least, the longest such start) — when every row
 * of the family has the same cycle time, that one (a family with different cycle times: no guess)
 */
function matchFamily(M, m) {
  const a = an(m.model); const comp = an(m.company);
  if (a.length < 8) return null;
  const okComp = (x) => !comp || !x.comp || x.comp === comp || x.comp.startsWith(comp) || comp.startsWith(x.comp);
  for (let n = a.length - 1; n >= 8; n--) {
    const fam = M.list.filter((x) => okComp(x) && x.a.startsWith(a.slice(0, n)));
    if (!fam.length) continue;
    const cyc = new Set(fam.map((x) => Number(x.r.cycle) || 0));
    return cyc.size === 1 && [...cyc][0] > 0 ? { ...fam[0].r, viaFamily: a.slice(0, n) } : null;
  }
  return null;
}
/** Method D: the master's cycle + the line's allowance. 01-01-2027: to 0.01 s (it was 0.1 s: a master cycle of 20.57 s became a target of 20.6 s). */
export const dSec = (cycle, add = 0) => Math.round((Number(cycle) + (Number(add) || 0)) * 100) / 100;
/** The master row with a cycle time (Method D target) of a line model, or null. */
export const masterFor = (m, day = null) => matchIn(day ? indexOn(day) : MASTER, m);
/**
 * 21-11-2026: Method D target straight from the master for a model the line's worked-out targets do not have yet
 * (a Line 3 / 4 model list that did not come from its server, a browser with no kept set). The rule in force is handed
 * over by useAutoTargets (setFallbackRule). → cycle s, or null (line not on Method D that day / model not in the master).
 */
let FB_RULE = null;
export const setFallbackRule = (rule) => { FB_RULE = rule || null; };
export function masterTargetOf(line, m, date = null) {
  if (!FB_RULE || !MASTER || !m) return null;
  let cfg; try { cfg = lineCfg(FB_RULE, line, date); } catch { return null; }
  if (cfg?.method !== 'D') return null;
  const r = masterFor({ model: m.model, company: m.companyTitle || m.company, modelCode: m.modelCode }, date);
  return r && Number(r.cycle) > 0 ? dSec(r.cycle, cfg.add) : null;
}
/**
 * 27-11-2026: the live screens — a model running on a Method D line whose target is not in the line's set yet (Line 3 / 4
 * model list late, a browser with an old set) takes its cycle straight from the master, as OLE already does.
 * models = [{ mmId, model, company | companyTitle, modelCode }] → the same targets object when nothing is added.
 */
export function withMasterFallback(targets, line, models, date = null) {   // date: the master of that day (14-12-2026)
  let out = targets || {};
  for (const m of models || []) {
    if (!m || m.mmId == null || Number(out?.[String(m.mmId)]?.cycle) > 0) continue;
    const c = masterTargetOf(line, m, date);
    if (c > 0) { if (out === targets || out === undefined) out = { ...(targets || {}) }; out[String(m.mmId)] = { cycle: c, model: m.model, company: m.companyTitle || m.company || '', method: 'D', source: 'master-fallback' }; }
  }
  return out;
}
/** The master row of a line model even without a cycle time (its details), or null when it is not in the master at all. */
// 21-12-2026: an inactive row (an old duplicate of the first masters) never hides the active row with its cycle time
export const masterAnyFor = (m) => {
  const a = matchIn(MASTER_ALL, m);
  if (a && a.active === false) return matchIn(MASTER, m) || a;
  return a || matchIn(MASTER, m);
};

/** { method, add, pct } of one setting (a line's starting method or a dated change) */
function cfgOf(c, rule) {
  const method = ['A', 'B', 'C', 'D'].includes(c?.method) ? c.method : 'A';
  const add = Number.isFinite(Number(c?.add)) && c?.add !== '' && c?.add != null ? Number(c.add) : (method === 'A' ? Number(rule?.add ?? 3) : 0);
  const pct = Number.isFinite(Number(c?.pct)) && c?.pct ? Number(c.pct) : 70;
  return { method, add, pct };
}
const dayBefore = (s) => { const d = new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)) - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/**
 * 20-11-2026: target method by date. The method periods of one line: [{ from, to, method, add, pct, note }]
 * (from null = since always, to null = from then on). The line's starting method (rule.lines) holds until its first
 * dated change (rule.plan); each change holds until the next change of the same line.
 */
export function linePeriods(rule, line) {
  const l = String(line);
  const changes = (rule?.plan || []).filter((p) => String(p.line) === l).sort((a, b) => a.from.localeCompare(b.from));
  const out = [{ from: null, to: null, ...cfgOf(rule?.lines?.[l] || {}, rule), start: true }];
  for (const p of changes) {
    const last = out[out.length - 1];
    last.to = dayBefore(p.from);
    out.push({ from: p.from, to: null, ...cfgOf(p, rule), ...(p.note ? { note: p.note } : {}) });
  }
  return out;
}
/** Settings of one line from the target rule on a day (default: today): { method: 'A'|'B'|'C'|'D', add, pct }. */
export function lineCfg(rule, line, date = null) {
  const d = date || serverToday();
  const P = linePeriods(rule, line);
  const p = P.find((x) => (!x.from || d >= x.from) && (!x.to || d <= x.to)) || P[P.length - 1];
  return { method: p.method, add: p.add, pct: p.pct };
}
/** same setting? */
export const sameCfg = (a, b) => !!a && !!b && a.method === b.method && Number(a.add) === Number(b.add) && (a.method !== 'B' || Number(a.pct) === Number(b.pct));

/** Method options of one line (gap limit, min gaps from the rule; allowance and B % from the line). */
export const lineOpts = (rule, cfg) => ({ capA: rule?.cap ?? METHOD_DEFAULTS.capA, lowA: rule?.low ?? METHOD_DEFAULTS.lowA, minPieces: rule?.min ?? METHOD_DEFAULTS.minPieces, addA: cfg.add, pctB: cfg.pct });

/** Target cycle of one model row with a method + allowance: A = A second + add, B = B second + add, C = average + add. */
export function cycleBy(r, method, add = 0, day = null) {
  if (method === 'D') {
    const mm = masterFor(r, day);
    return mm ? dSec(mm.cycle, add) : null;   // not in the master: no target
  }
  const m = r?.[method];
  if (!(m?.sec > 0)) return null;
  return Math.round((m.sec + (Number(add) || 0)) * 10) / 10;
}

/**
 * Model rows of one line worked out with that line's own settings (allowance, B %).
 * models = controlData(All) models (each has .line).
 */
export function lineRows(models, rule, line) {
  const cfg = lineCfg(rule, line);
  return methodRows((models || []).filter((m) => String(m.line) === String(line)), lineOpts(rule, cfg));
}

/** Targets {mmId: {cycle, model, company, method}} of one line with its chosen method (or `method` / `add` to try another). */
export function lineTargets(models, rule, line, override = null, lineModels = null, day = null) {   // day: the master as on that day
  const cfg = { ...lineCfg(rule, line), ...(override || {}) };
  const rows = methodRows((models || []).filter((m) => String(m.line) === String(line)), lineOpts(rule, cfg));
  const t = {};
  for (const r of rows) {
    const c = cycleBy(r, cfg.method, cfg.add, day);
    if (c > 0) t[String(r.mmId)] = { cycle: c, model: r.model, company: r.company || '', method: cfg.method };
  }
  // Method D: every model of the line that is in the master gets its target, also one with no scans in the data window
  if (cfg.method === 'D') {
    for (const m of lineModels || []) {
      const id = String(m.mmId); if (t[id]) continue;
      const mm = masterFor({ model: m.model, company: m.companyTitle || m.company, modelCode: m.modelCode }, day);
      if (mm) t[id] = { cycle: dSec(mm.cycle, cfg.add), model: m.model, company: m.companyTitle || m.company || '', method: 'D' };
    }
  }
  return t;
}

/**
 * Period result of every line with three targets side by side: the saved targets, Method A and Method B.
 *   lines = all_lines.php lines (dhm), settings = {line: {shift, targets, money}}, rows = methodRows(...)
 * → [{ line, name, ok, actual, saved:{target,pct,short,rsTotal}, A:{…}, B:{…} }]
 * now = DB server ka time (serverNow), browser ka clock nahi.
 */
export function lineComparison(lines, settings, rows, { now = serverNow(), range = null } = {}) {
  const ok = (lines || []).filter((l) => l.ok);
  const mk = (method) => Object.fromEntries(ok.map((l) => [l.line, { ...(settings?.[l.line] || {}), targets: method ? targetsOf(rows, l.line, method) : (settings?.[l.line]?.targets || {}) }]));
  const pick = (mx, line) => mx.lines.find((x) => x.line === line)?.total || sumLoss([]);
  // saved = the targets in force (each day with the method of that day: target method by date); A … D = one method on every day
  const mS = lossMatrix(ok, mk(null), { now, range });
  const M = ['A', 'B', 'C', 'D'].filter((m) => m !== 'D' || (rows || []).some((r) => r.D));   // D: rows with the Model master cycle (r.D)
  const mx = Object.fromEntries(M.map((m) => [m, lossMatrix(ok, Object.fromEntries(Object.entries(mk(m)).map(([k, v]) => [k, { ...v, targetPeriods: undefined }])), { now, range })]));
  const part = (t) => ({ target: t.target, pct: t.pct, short: t.short, lostSec: t.lostSec, rsTotal: t.rsTotal, actualPlanned: t.actualPlanned });
  const out = ok.map((l) => ({ line: l.line, name: l.name, actual: pick(mS, l.line).actual, saved: part(pick(mS, l.line)), ...Object.fromEntries(M.map((m) => [m, part(pick(mx[m], l.line))])) }));
  const tot = (x) => part(x.grand);
  return { lines: out, methods: M, total: { line: 'all', name: 'All lines', actual: mS.grand.actual, saved: tot(mS), ...Object.fromEntries(M.map((m) => [m, tot(mx[m])])) } };
}