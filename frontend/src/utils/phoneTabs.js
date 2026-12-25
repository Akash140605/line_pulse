/*
 * 26-12-2026 (plant: "mobile pr mobile app ke according puri design end to end"): the phone's bottom bar.
 *
 *   · four pages and Menu. Each person chooses the four (Menu → Edit bar); nothing chosen = the first four of the menu;
 *   · every tab has its own short name — "Live lines [4]" and "Live lines [2]" were both "Live", "Dashboard" and
 *     "OLE dashboard" both "Dashboard";
 *   · Menu also keeps the pages opened last ("Recent"), so a page deep in a folder is two taps away.
 *
 * Kept in this browser (localStorage) — a phone is one person's.
 */
export const TABS_KEY = 'ems.phoneTabs';
export const RECENT_KEY = 'ems.phoneRecent';
export const TAB_MAX = 4;
export const RECENT_MAX = 8;

const words = (label) => String(label || '').replace(/[·•|/]+/g, ' ').split(/\s+/).filter(Boolean);
const cap = (w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : '');

/** the short name of one page for a tab: "Plant overview" → "Overview", "Live lines [4]" → "Lines 1–4" */
export function shortName(label) {
  const t = String(label || '').trim();
  const live = /^live lines\s*\[(\d+)\]$/i.exec(t);
  if (live) return `Lines 1–${live[1]}`;
  const w = words(t);
  if (!w.length) return '';
  // a word that tells little goes: "Plant overview" → "Overview", "OLE calendar" → "Calendar"; but "Loss entry" → "Loss" and
  // "OLE dashboard" → "OLE" (entry / dashboard / analysis … name the kind of page, not the page)
  const weakFirst = w.length > 1 && w[1] !== '&' && /^(OLE|Plant|Line|Loss|Model|Target|Daily|Cycle)$/i.test(w[0]);
  const kind = w.length > 1 && /^(dashboard|entry|analysis|view|page|report|reports|setup|master|list|summary|register|search)$/i.test(w[1]);
  return cap(weakFirst && !kind ? w[1] : w[0]);
}

/** short names for a set of tabs, no two alike: pages that clash take their other telling word ("Loss analysis" and
 *  "Loss entry" → "Analysis" and "Entry"), else the whole name (the bar cuts it with …) */
export function tabNames(tabs) {
  const lower = (x) => String(x).toLowerCase();
  const out = tabs.map((p) => shortName(p.label));
  const groups = new Map();
  out.forEach((x, i) => { const k = lower(x); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); });
  for (const idx of groups.values()) {
    if (idx.length < 2) continue;
    const alts = idx.map((i) => words(tabs[i].label).map(cap).find((x) => lower(x) !== lower(out[i]) && x.length > 1 && !/^(the|a|an|of|and|vs|by|in|to)$/i.test(x)) || null);
    const taken = new Set(out.filter((_, j) => !idx.includes(j)).map(lower));
    const allOk = alts.every((a) => a && !taken.has(lower(a))) && new Set(alts.map(lower)).size === alts.length;
    idx.forEach((i, k) => { if (alts[k] && !taken.has(lower(alts[k])) && (allOk || k > 0)) out[i] = alts[k]; });
  }
  const clash = (i) => out.some((x, j) => j !== i && lower(x) === lower(out[i]));
  for (let i = 0; i < tabs.length; i++) if (clash(i)) out[i] = String(tabs[i].label);
  return out;
}

/** the tabs to show: the chosen pages that this login still has (their order kept), filled up from the menu */
export function tabsFor(pages, chosen, max = TAB_MAX) {
  const by = new Map(pages.map((p) => [p.id, p]));
  const out = [];
  for (const id of Array.isArray(chosen) ? chosen : []) { const p = by.get(id); if (p && !out.includes(p) && out.length < max) out.push(p); }
  if (!Array.isArray(chosen) || !chosen.length) for (const p of pages) { if (out.length >= max) break; if (!out.includes(p)) out.push(p); }
  return out;
}

/** tick / untick one page in the chosen list (at most `max`; null when the bar is full) */
export function toggleTab(chosen, id, max = TAB_MAX) {
  const cur = Array.isArray(chosen) ? chosen : [];
  if (cur.includes(id)) return cur.filter((x) => x !== id);
  if (cur.length >= max) return null;
  return [...cur, id];
}

/** the list of pages opened last, newest first (a page once) */
export function pushRecent(list, id, max = RECENT_MAX) {
  if (!id) return Array.isArray(list) ? list : [];
  return [id, ...(Array.isArray(list) ? list : []).filter((x) => x !== id)].slice(0, max);
}

const read = (key) => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 20) : null; } catch { return null; } };
const write = (key, v) => { try { if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch { /* private window */ } };
export const loadTabs = () => read(TABS_KEY);
export const saveTabs = (ids) => write(TABS_KEY, ids && ids.length ? ids : null);
export const loadRecent = () => read(RECENT_KEY) || [];
export const saveRecent = (ids) => write(RECENT_KEY, ids);
