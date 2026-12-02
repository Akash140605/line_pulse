/**
 * 01-12-2026: one filter for every page (as asked) — the period and the line picked in a page's filter bar stay picked
 * when another page (tab) is opened. 02-12-2026: kept in this browser until it is changed (localStorage) — reloads, new tabs, the next day.
 * A page that has never been changed opens with its own default (today, or this month); once the user picks a period or a
 * line, every page opens with that one. A line this login cannot see falls back to the page's default.
 */
import { useEffect, useState } from 'react';

const KEY = 'ems.shared.filter.v1';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
let store = read();
const subs = new Set();

export function sharedGet(field) { return store[field]; }
export function sharedSet(field, value) {
  store = { ...store, [field]: value };
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private mode: in memory only */ }
  subs.forEach((f) => f(store));
}
export function sharedReset() { store = {}; try { localStorage.removeItem(KEY); } catch { /* */ } subs.forEach((f) => f(store)); }

const okRange = (r) => r && typeof r.start === 'string' && typeof r.end === 'string' && /^\d{4}-\d\d-\d\d$/.test(r.start) && /^\d{4}-\d\d-\d\d$/.test(r.end) && r.start <= r.end;

/** like useState, shared by every page: field 'range' ({ start, end }) or 'line' ('all' or a line id) */
export function useSharedState(field, init, valid = null) {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  const v = store[field];
  const good = v !== undefined && (field !== 'range' || okRange(v)) && (!valid || valid(v));
  const value = good ? v : init;
  const set = (x) => sharedSet(field, typeof x === 'function' ? x(value) : x);
  return [value, set];
}
