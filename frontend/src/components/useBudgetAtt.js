import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { BUDGET_SEED } from '../utils/budget';
import { attVsBudget, attOfPersons, placePersons, unpackPersons, cutAtt, cutPersons, workDaysOf } from '../utils/attendance';
import { rulesAtt, hrRates, SHIFT_SEED } from '../utils/shiftRules';

/**
 * The budget pages' shared data (19-12-2026, plant: "ek dashboard bnao … tabs or bada do"): the month (the same on every
 * budget page, kept in this browser), the plan in force for it, the attendance sheet, its figures against the plan, and —
 * when asked — every person's punches.
 */
const KEY = 'bdMonth';
const readMonth = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };

/** the last day of a month 'YYYY-MM' */
export const monthEnd = (m) => { const [y, mm] = m.split('-').map(Number); return `${m}-${String(new Date(y, mm, 0).getDate()).padStart(2, '0')}`; };
/** a range inside the month, in order; the whole month (or nothing) = null */
export function rangeIn(month, r) {
  if (!r?.from || !r?.to || !month) return null;
  const a = `${month}-01`, b = monthEnd(month); let [f, t] = [r.from, r.to].sort();
  if (t < a || f > b) return null;
  f = f < a ? a : f; t = t > b ? b : t;
  return f === a && t === b ? null : { from: f, to: t };
}
/**
 * 26-12-2026 (plant: "isme date ka filter bhi do … date range ka"): the days shown on the budget pages — one range for Dashboard, Budget vs
 * actual and People & punches, kept in this browser. → [range | null = the whole month, setRange]
 */
const RKEY = 'bdRange';
export function useBdRange(month) {
  const [r, setR] = useState(() => { try { return JSON.parse(localStorage.getItem(RKEY) || 'null'); } catch { return null; } });
  const range = useMemo(() => rangeIn(month, r), [month, r]);
  const set = (x) => { const v = rangeIn(month, x); setR(v); try { if (v) localStorage.setItem(RKEY, JSON.stringify(v)); else localStorage.removeItem(RKEY); } catch { /* private mode */ } };
  return [range, set];
}

/** Budget vs actual switched to "Sheet status / OT" in this browser */
export const srcIsSheet = () => { try { return localStorage.getItem('bdAttSrc') === 'sheet'; } catch { return false; } };

export function planFor(doc, month) {
  const ms = doc?.months || {};
  if (ms[month]) return ms[month];
  const k = Object.keys(ms).filter((x) => x <= month).sort().pop();
  return k ? { ...ms[k], month } : { ...BUDGET_SEED, month };
}

export default function useBudgetAtt({ ranged = false, sheet = false } = {}) {   // sheet: the sheet's own status / OT (the rules page checks against it)
// ranged: the page shows the days of the date range
  const today = serverToday();
  const [month, setMonthS] = useState(() => readMonth() || today.slice(0, 7));
  const [attMonths, setAttMonths] = useState([]);
  const [doc, setDoc] = useState(null);
  const [att, setAtt] = useState(undefined);
  const [raw, setRaw] = useState(null);         // every person's punches of the sheet
  const [people, setPeople] = useState(null);   // the people list: who is in which department (26-12-2026)
  const [rules, setRules] = useState(undefined);   // the saved shift master + HR wages (null = built in)
  const [err, setErr] = useState('');
  const setMonth = (m) => { setMonthS(m); try { localStorage.setItem(KEY, m); } catch { /* private mode */ } };
  useEffect(() => {
    api.budget().then((j) => setDoc(j.doc || { months: {} })).catch((e) => { setDoc({ months: {} }); setErr(e.message || String(e)); });
    api.budgetPeople().then((j) => setPeople(j?.people || {})).catch(() => setPeople({}));
    api.budgetRules().then((j) => setRules(j?.rules || null)).catch(() => setRules(null));
    api.budgetAttMonths().then((j) => {
      const ms = j?.months || []; setAttMonths(ms);
      if (!readMonth() && ms.length) setMonthS(ms[ms.length - 1]);   // first visit: the latest sheet
    }).catch(() => {});
  }, []);
  const reload = () => {
    setAtt(undefined);
    api.budgetAtt(month).then((j) => setAtt(j?.att || null)).catch((e) => { setAtt(null); setErr(e.message || String(e)); });
    setRaw(null); api.budgetAttP(month).then((j) => setRaw(unpackPersons(j.rows, j.dates))).catch(() => setRaw([]));
  };
  useEffect(reload, [month]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = useMemo(() => (doc ? planFor(doc, month) : null), [doc, month]);
  const personsAll = useMemo(() => (raw && people && plan ? placePersons(raw, people, plan, hrRates(rules, plan.pct)) : null), [raw, people, plan, rules]);
  // 26-12-2026: the same actual on every budget page — the punches by the shift rules, unless Budget vs actual is set to the sheet's status
  const RA = useMemo(() => (att && personsAll?.length && rules !== undefined && !sheet && !srcIsSheet() ? rulesAtt(att, personsAll, rules?.shifts?.length ? rules.shifts : SHIFT_SEED) : null), [att, personsAll, rules, sheet]);
  const personsR = RA ? RA.persons : personsAll;
  const [range0, setRange] = useBdRange(month); const range = ranged ? range0 : null;
  const persons = useMemo(() => cutPersons(personsR, range), [personsR, range]);
  const R = useMemo(() => (att && plan && personsAll ? attVsBudget(cutAtt(!personsAll.length ? att : RA ? { ...RA.att, placed: true, workDays: workDaysOf(attOfPersons(att, personsAll)) } : attOfPersons(att, personsAll), range), plan) : null), [att, plan, personsAll, RA, range]);
  const months = useMemo(() => [...new Set([today.slice(0, 7), month, ...attMonths, ...Object.keys(doc?.months || {}), BUDGET_SEED.month])].sort().reverse(), [today, month, attMonths, doc]);
  return { range, setRange, month, setMonth, months, attMonths, plan, att, setAtt, R, persons, err, reload, loading: att === undefined || !doc || rules === undefined || (!!att && !persons) };
}

/** opens another page of the app (the sidebar's page event) */
export const openPage = (page) => window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page } }));
