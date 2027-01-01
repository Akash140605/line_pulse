import { useEffect, useState } from 'react';
import { api, LINE_IDS } from '../api';
import { AUTH_EVENT } from '../auth';
import { lineTargets, lineCfg, linePeriods, sameCfg, setMasterRows, masterLoadedAt, masterReady, setFallbackRule, masterBounds, setLineModels, lineModelsReady } from '../utils/targetMethods';
import { normalizeRule, normalizeUi, ruleKeyOf, ruleStart, ruleEnd } from '../utils/uiSettings';
import { serverToday, syncServerTime, isServerTimeSynced } from '../utils/serverTime';

/**
 * Automatic targets: every model's target cycle = the method chosen for its line (Line target method page: A most common,
 * B % rule, C average) + that line's allowance, worked out from its scans since the rule's start date
 * (default 1 Aug 2026, gaps 1–22 s, at least 20 of them). Default: Method A + 3 s on every line.
 * The rule is set on the Target rule & check page (ui_settings.json → targetRule) and is the same for every screen.
 * Every screen (Main, All lines, Plant overview, line pages, loss) uses these through useLineSettings / useAllLineSettings.
 * A model with too few scans keeps its saved target; a target the admin locked ("manual") wins — except on a Method D line, where
 * the Model master always counts (01-01-2027) and a typed lock only fills in for a model the master has no cycle for.
 *
 * Worked out once and shared by every view on the page; kept in the browser for 6 h (or until the rule changes).
 * "Today" = DB server ki date (serverToday), browser ka clock nahi.
 */
const KEY = 'ems.autoTargets.v3';
const TTL_MS = 6 * 3600 * 1000;
// a partial set (master / a line's model list missing) is worked out again in a minute; with every line on Method D
// (light: the master + the lines' model lists) every 10 minutes, so a model new on a line gets its target the same shift
const ttlOf = (m) => (m?.partial ? (m.onlyD ? 45 : 300) * 1000 : m?.onlyD ? 10 * 60 * 1000 : TTL_MS);
export const AUTO_EVENT = 'ems:auto-targets';
const UI_EVENT = 'ems:ui-settings';

let mem = null;
let inflight = null;
const subs = new Set();
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// 19-11-2026: the last non-empty Method D targets of every line, kept apart from the rule-keyed cache. A Line 3 / 4
// server that answers slowly (or a first load still running) never leaves the line with no target at all.
const GOOD_KEY = 'ems.autoTargets.goodD';
let goodMem = null;
const readGood = () => { if (!goodMem) { try { goodMem = JSON.parse(localStorage.getItem(GOOD_KEY) || 'null') || {}; } catch { goodMem = {}; } } return goodMem; };
/** The last good Method D targets of one line ({} when none yet). */
export const goodD = (line) => readGood()[String(line)] || {};
const keepGood = (byLine, dLines) => {
  const g = { ...readGood() }; let changed = false;
  for (const l of dLines) if (Object.keys(byLine[l] || {}).length) { g[String(l)] = byLine[l]; changed = true; }
  if (changed) { goodMem = g; try { localStorage.setItem(GOOD_KEY, JSON.stringify(g)); } catch { /* storage blocked */ } }
};
// 26-11-2026: the targets are worked out for the lines of the login (a management login may see only Line 1 & 2):
// a copy made for other lines (another login in this browser) is never used — Line 3 / 4 had no target after such a switch
const scopeKey = () => LINE_IDS.join(',');
const fits = (m) => !!m && m.lines === scopeKey();
const readLocal = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
/** The rule in force: from the screen setup the app keeps in the browser (useUiSettings), else the default. */
export function currentRule() {
  try { return normalizeRule(JSON.parse(localStorage.getItem('ems.ui') || 'null')?.targetRule); } catch { return normalizeRule(null); }
}
const ruleKey = ruleKeyOf;
/** Method options of a rule (utils/targetMethods.js). */
export const ruleOpts = (r) => ({ capA: r.cap, lowA: r.low ?? 1, addA: r.add, minPieces: r.min });

/**
 * A model that has too few clean gaps on its own line (new on that line, or the line runs slower than the gap limit)
 * gets the target the same model (same company + name) has on another line, marked `from: 'Line N'`.
 */
export function fillFromOtherLines(byLine, models, skip = []) {
  const key = (t) => `${String(t.company || '').trim().toUpperCase()}|${String(t.model || '').trim().toUpperCase()}`;
  const known = new Map();
  for (const [l, ts] of Object.entries(byLine)) for (const t of Object.values(ts)) if (t?.cycle > 0 && !known.has(key(t))) known.set(key(t), { ...t, line: l });
  for (const m of models || []) {
    const l = String(m.line); const id = String(m.mmId);
    if (!byLine[l] || byLine[l][id] || skip.includes(l)) continue;   // a Method D line takes only the master
    const o = known.get(key(m));
    if (o && o.line !== l) byLine[l][id] = { cycle: o.cycle, model: m.model, company: m.company || '', method: o.method, from: `Line ${o.line}` };
  }
  return byLine;
}

/** Method D: the model master is read (again) before the targets; its save time is part of the cache key. */
let masterAskedAt = 0;
// 11-12-2026: the model names + model codes of the 4 line databases (models.php, kept 10 min on the server and here):
// a name the Model master does not know takes the cycle time of a name with the same company + model code (targetMethods)
let lineModelsAt = 0;
async function loadLineModels() {
  if (Date.now() - lineModelsAt < 600_000 && lineModelsReady()) return;
  lineModelsAt = Date.now();
  const all = []; let ok = 0;
  await Promise.all(LINE_IDS.map((l) => api.lineModels(String(l), { ttl: 600_000 }).then((r) => { if (Array.isArray(r)) { all.push(...r); ok += 1; } }).catch(() => {})));
  if (ok) setLineModels(all); else lineModelsAt = 0;
}
export async function loadMaster() {
  // asked at most once a minute (the 30 s target check of every screen read it each time: ~2 reads a minute a PC)
  if (Date.now() - masterAskedAt < 60_000 && masterLoadedAt()) return masterLoadedAt();
  masterAskedAt = Date.now();
  try { const j = await api.modelMaster(); setMasterRows(j?.rows || [], j?.updatedAt || null); } catch { return masterLoadedAt(); }
  try { await loadLineModels(); } catch { /* the names only: the master works without */ }
  return masterLoadedAt();
}
// 20-11-2026: every method period of a line counts (target method by date): a line on Method D now that used Method A
// before still needs the scans for its Method A days
const usesD = (rule) => LINE_IDS.some((l) => linePeriods(rule, l).some((p) => p.method === 'D'));
const onlyD = (rule) => LINE_IDS.every((l) => linePeriods(rule, l).every((p) => p.method === 'D'));
const dated = (rule) => (rule?.plan || []).length > 0;

/**
 * The target rule from the SERVER: every login (admin, management, TV) works its targets out with the rule
 * the admin saved — never with an old copy in this browser or the default (a TV login never opened the setup, so its
 * browser had no rule and fell back to Method A). The server copy is kept here too; offline: the kept copy.
 */
let ruleAt = 0;
async function serverRule() {
  if (Date.now() - ruleAt < 60_000) return currentRule();
  try {
    const j = await api.uiSettings();
    if (j) {
      const n = normalizeUi(j);
      try { localStorage.setItem('ems.ui', JSON.stringify(n)); } catch { /* storage blocked */ }
      ruleAt = Date.now();
      return normalizeRule(n.targetRule);
    }
  } catch { /* server not reachable: the kept rule */ }
  return currentRule();
}

/** Is this line on Method D (by the targets worked out, else by the rule in force)? */
export const isLineD = (auto, line) => (auto?.methods?.[String(line)]?.method ?? lineCfg(currentRule(), line).method) === 'D';

export function loadAutoTargets(force = false) {
  if (!mem) mem = readLocal();
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const rule = await serverRule();
      setFallbackRule(rule);   // Method D: a model missing from a line's set takes the master's cycle (utils/ole.js)
      const key = ruleKey(rule);
      // no line on Method D: the cached targets are used while the rule is the same (6 h)
      const sameDay = (m) => !dated(rule) || m?.day === serverToday();   // a dated change can start today
      if (!force && !usesD(rule) && fits(mem) && mem.rule === key && sameDay(mem) && Date.now() - mem.at < ttlOf(mem)) { inflight = null; return mem; }
      // Method D: the master is read first
      const mAt = usesD(rule) ? await loadMaster() : null;
      if (!force && fits(mem) && mem.rule === key && sameDay(mem) && (mem.masterAt || null) === (mAt || null) && Date.now() - mem.at < ttlOf(mem)) { inflight = null; return mem; }
      if (!isServerTimeSynced()) await syncServerTime();
      const today = serverToday();
      const to = ruleEnd(rule, today);   // fixed window (e.g. 01-08 → 31-10): later months do not change the targets
      const from = ruleStart(rule, today);
      // every line on Method D: the targets come from the master and the lines' model lists only — the heavy read of
      // every scan since the start date is not needed (targets ready in a second, on every screen and TV)
      const j = onlyD(rule) ? { models: [] } : await api.controlDataAll(from, to, { cap: Math.max(60, rule.cap) });
      // every line with its own method (Line target method page): A / B / C + that line's allowance
      // Method D lines: the line's whole model list (a model of the master with no scans in the window still gets its target)
      const dLines = LINE_IDS.filter((l) => lineCfg(rule, l).method === 'D');
      // lines that use Method D on some days (target method by date): their model lists are needed too
      const dAny = LINE_IDS.filter((l) => linePeriods(rule, l).some((p) => p.method === 'D'));
      // a line server that does not answer at once is asked once more (Line 3 / 4 sit on their own servers)
      const listOf = (l) => api.lineModels(l).catch(() => new Promise((ok) => setTimeout(ok, 1500)).then(() => api.lineModels(l)).catch(() => null));
      const lists = await Promise.all(dAny.map(listOf));
      const lm = Object.fromEntries(dAny.map((l, i) => [l, Array.isArray(lists[i]) ? lists[i] : (lists[i]?.models || null)]));
      const missed = [];
      const byLine = Object.fromEntries(LINE_IDS.map((l) => {
        // a D line whose model list did not come: its last targets of the same rule stay (nothing old of another rule)
        // the same when the master could not be read (no master in this browser yet): never an empty set for hours
        const kept0 = fits(mem) && mem.rule === key ? (mem.byLine?.[l] || {}) : {};
        const kept = dLines.includes(l) && !Object.keys(kept0).length ? goodD(l) : kept0;
        if (dLines.includes(l) && ((!lm[l] && onlyD(rule)) || !masterReady())) return [l, kept];
        const t = lineTargets(j?.models, rule, l, null, lm[l]);
        // 19-11-2026: a line whose server did not answer this time (its data missing: no target at all) keeps its last
        // targets of the same rule — Line 3 / 4 targets no longer vanish now and then
        // (a D line whose model list came back empty counts as not answered too: its last good set stays)
        if (!Object.keys(t).length && (Object.keys(kept0).length || (dLines.includes(l) && !(lm[l] || []).length))) { missed.push(l); return [l, kept]; }
        // a D line without its model list: the models of the data window, plus the last targets of the models not in it
        return [l, dLines.includes(l) && !lm[l] ? { ...kept, ...t } : t];
      }));
      // part of the targets could not be worked out (master or a line's model list missing): try again in a minute, not in 6 h
      const partial = missed.length > 0 || (dLines.length > 0 && (!masterReady() || dLines.some((l) => !lm[l])));
      fillFromOtherLines(byLine, j?.models, dLines);
      keepGood(byLine, dLines);
      const methods = Object.fromEntries(LINE_IDS.map((l) => [l, lineCfg(rule, l)]));
      // 20-11-2026: target method by date — the targets of every method period of a line (the period of today = byLine);
      // a day is counted against the targets of the method in force that day (utils/targetPeriods.js)
      const periods = {};
      // 09-12-2026: Model master revisions — a Method D period is cut at every revision day, each part with the master as
      // it was then (a revision counts from its day on; the days before keep the old cycles)
      const B = masterBounds();
      const prevDay = (d) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); };
      for (const l of LINE_IDS) {
        const P = linePeriods(rule, l);
        const cuts = (p) => (p.method === 'D' ? B.filter((b) => (!p.from || b > p.from) && (!p.to || b <= p.to)) : []);
        if (P.length < 2 && !cuts(P[0]).length) continue;
        const parts = [];
        for (const p of P) {
          let from = p.from;
          for (const b of cuts(p)) { parts.push({ ...p, from, to: prevDay(b), asOf: prevDay(b) }); from = b; }
          parts.push({ ...p, from, to: p.to, asOf: p.to && p.to < today ? p.to : null });
        }
        periods[l] = parts.map((p) => ({ from: p.from, to: p.to, method: p.method, add: p.add, pct: p.pct,
          targets: !p.asOf && sameCfg(p, methods[l]) ? byLine[l] : lineTargets(j?.models, rule, l, { method: p.method, add: p.add, pct: p.pct }, lm[l], p.asOf) }));
      }
      mem = { at: Date.now(), lines: scopeKey(), day: today, partial, onlyD: onlyD(rule), rule: key, masterAt: mAt || null, from, to, add: rule.add, cap: rule.cap, low: rule.low, min: rule.min, methods, byLine, periods };
      try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* storage blocked */ }
      subs.forEach((f) => f(mem));
      try { window.dispatchEvent(new Event(AUTO_EVENT)); } catch { /* old browser */ }
    } catch { /* server not reachable: keep the last known targets */ }
    inflight = null;
    return mem;
  })();
  return inflight;
}

/** { at, from, to, add, cap, min, byLine: { [line]: { [mmId]: { cycle, model, company } } } } or null while loading. */
export default function useAutoTargets() {
  setFallbackRule(currentRule());
  // a kept copy is shown at once only when it was made with the rule in force (never targets of another method)
  const [v, setV] = useState(() => { const k = mem || readLocal(); return fits(k) && k.rule === ruleKey(currentRule()) ? k : null; });
  useEffect(() => {
    subs.add(setV);
    const go = () => loadAutoTargets().then((x) => { if (x) setV(x); });
    // the targets are worked out from every scan since the rule's start date — a heavy read. When the kept copy is
    // still good it is used at once; otherwise the page's own numbers are read first and the targets a little later.
    const kept = mem || readLocal();
    const good = fits(kept) && kept.rule === ruleKey(currentRule()) && Date.now() - kept.at < ttlOf(kept);
    const t0 = setTimeout(go, good || onlyD(currentRule()) ? 0 : kept ? 12000 : 4000);   // Method D everywhere: light, at once
    window.addEventListener(UI_EVENT, go);          // the rule was changed on the Target rule & check page
    const goNow = () => loadAutoTargets(true).then((x) => (x && !fits(x) ? loadAutoTargets(true) : x)).then((x) => { if (x) setV(x); });
    window.addEventListener(AUTH_EVENT, goNow);   // another login (other lines): its own targets at once
    window.addEventListener('ems:target-rule', goNow);   // the server's rule differs from the kept one (useUiSettings)
    const id = setInterval(() => { if (!document.hidden) loadAutoTargets(); }, 30 * 60 * 1000);
    // a partial set or Method D everywhere: checked every 30 s (loadAutoTargets reads again only when its time is up)
    const id2 = setInterval(() => { if (!document.hidden && (mem?.partial || mem?.onlyD)) loadAutoTargets().then((x) => { if (x) setV(x); }); }, 30 * 1000);
    return () => { subs.delete(setV); window.removeEventListener(UI_EVENT, go); window.removeEventListener('ems:target-rule', goNow); window.removeEventListener(AUTH_EVENT, goNow); clearInterval(id); clearInterval(id2); clearTimeout(t0); };
  }, []);
  return v;
}

/**
 * Target in force per model: the saved target, replaced by the automatic one (Method A + allowance),
 * except a target the admin locked (manual: true), which wins — but never over the Model master on a Method D line.
 */
export function mergeTargets(saved, auto, onlyAuto = false) {
  // Method D line (onlyAuto): only the master's targets (and targets the admin locked) — a model not in the master has none
  if (onlyAuto) {
    const o = { ...(auto || {}) };
    // a target locked from the master counts only while the master still has a cycle for it
    // 26-12-2026 (plant, 21-12: "jo naya model master dala, wahi sab jgh use kro"): … and it is the master's cycle of NOW — the
    // value kept with the lock is the master of the day it was locked (RMSA705NNNHMA on Line 4 stayed on the old 20.57 s
    // while the master says 20 s, so its target was another one when the line's model list did not come).
    // 01-01-2027 (plant: "Model master jo liya tha wahi std cycle me use ho"): … and the typed lock too only fills in for a model the
    // master has no cycle for — the Std CT of a model is the Model master's on every page
    for (const [id, t] of Object.entries(saved || {})) if (t?.manual && t.source !== 'master' && !(Number(o[id]?.cycle) > 0)) o[id] = t;
    return o;
  }
  const out = { ...(saved || {}), ...(auto || {}) };
  // a saved target of this line beats one borrowed from another line; a locked ("manual") one always wins
  for (const [id, t] of Object.entries(saved || {})) if (t?.manual || (t?.cycle > 0 && auto?.[id]?.from)) out[id] = t;
  return out;
}

/** Where the target in force of one model comes from: 'master' | 'manual' | 'auto' | 'saved' | null. onlyAuto = the line is on Method D. */
export function targetSource(saved, auto, id, onlyAuto = false) {
  const s = saved?.[id], a = auto?.[id];
  if (onlyAuto && Number(a?.cycle) > 0) return 'master';   // 01-01-2027: a lock never stands over the Model master
  if (s?.manual) return s.source === 'master' ? 'master' : 'manual';
  if (a) return 'auto';
  return s ? 'saved' : null;
}