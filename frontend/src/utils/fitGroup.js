import { useEffect, useId, useState } from 'react';

/**
 * 01-12-2026: cards shown side by side (Live lines, the TV wall) share their text sizes, so one card never shows big
 * numbers next to another card's small ones (the sizes followed each card's own longest number: "93.1" big, "109.5" small).
 * Each card puts in the size it would use on its own; every card of the group gets the smallest. A card that leaves the
 * screen takes its value with it.
 *   useGroupMin(group, key, value) → the smallest value of `key` in the group (group null: the card's own value)
 *   fitShare(group, id, el, k)     → the after-draw shrink factor (--fit) of one table; every table of the group gets the smallest
 *   fitForget(group, prefix)       → a card that leaves: its tables are forgotten and the others take their own size again
 */
const G = new Map();   // group → { vals: Map("key|id" → number), subs: Set(fn), fit: Map(id → { el, k }) }
const grp = (name) => {
  let g = G.get(name);
  if (!g) { g = { vals: new Map(), subs: new Set(), fit: new Map() }; G.set(name, g); }
  return g;
};
const isNum = (v) => typeof v === 'number' && !Number.isNaN(v);

/** the smallest value of `key` in the group, starting from `value` (pure: the hook below and the tests use it) */
export function groupMin(group, key, value) {
  if (!group || !isNum(value)) return value;
  let m = value;
  for (const [k, v] of grp(group).vals) if (k.startsWith(`${key}|`) && v < m) m = v;
  return m;
}
/** puts one card's value in (null / NaN: takes it out); true when the group changed */
export function groupPut(group, slot, value) {
  const g = grp(group);
  if (!isNum(value)) return g.vals.delete(slot);
  if (g.vals.get(slot) === value) return false;
  g.vals.set(slot, value);
  return true;
}

export function useGroupMin(group, key, value) {
  const id = useId();
  const [, tick] = useState(0);
  const slot = `${key}|${id}`;
  useEffect(() => {
    if (!group) return undefined;
    const g = grp(group);
    const f = () => tick((n) => (n + 1) % 1e9);
    g.subs.add(f);
    return () => { g.subs.delete(f); if (groupPut(group, slot, null)) g.subs.forEach((h) => h()); };
  }, [group, slot]);
  useEffect(() => {
    if (!group) return;
    if (groupPut(group, slot, value)) grp(group).subs.forEach((h) => h());
  }, [group, slot, value]);
  return groupMin(group, key, value);
}

const applyFit = (g) => {
  for (const [i, x] of g.fit) if (!x.el.isConnected) g.fit.delete(i);
  let m = 1;
  for (const x of g.fit.values()) m = Math.min(m, x.k);
  for (const x of g.fit.values()) x.el.style.setProperty('--fit', String(m));
};

export function fitShare(group, id, el, k) {
  if (!el) return;
  if (!group) { el.style.setProperty('--fit', String(k)); return; }
  const g = grp(group);
  g.fit.set(id, { el, k });
  applyFit(g);
}

export function fitForget(group, prefix) {
  if (!group || !G.has(group)) return;
  const g = G.get(group);
  for (const i of [...g.fit.keys()]) if (i.startsWith(prefix)) g.fit.delete(i);
  applyFit(g);
}

/** tests: forget every group */
export const fitGroupsReset = () => G.clear();
