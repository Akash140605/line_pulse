import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { BUDGET_SEED } from '../utils/budget';
import { attVsBudget, attOfPersons, placePersons, unpackPersons } from '../utils/attendance';

/**
 * The budget pages' shared data (19-12-2026, plant: "ek dashboard bnao … tabs or bada do"): the month (the same on every
 * budget page, kept in this browser), the plan in force for it, the attendance sheet, its figures against the plan, and —
 * when asked — every person's punches.
 */
const KEY = 'bdMonth';
const readMonth = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };

export function planFor(doc, month) {
  const ms = doc?.months || {};
  if (ms[month]) return ms[month];
  const k = Object.keys(ms).filter((x) => x <= month).sort().pop();
  return k ? { ...ms[k], month } : { ...BUDGET_SEED, month };
}

export default function useBudgetAtt() {
  const today = serverToday();
  const [month, setMonthS] = useState(() => readMonth() || today.slice(0, 7));
  const [attMonths, setAttMonths] = useState([]);
  const [doc, setDoc] = useState(null);
  const [att, setAtt] = useState(undefined);
  const [raw, setRaw] = useState(null);         // every person's punches of the sheet
  const [people, setPeople] = useState(null);   // the people list: who is in which department (26-12-2026)
  const [err, setErr] = useState('');
  const setMonth = (m) => { setMonthS(m); try { localStorage.setItem(KEY, m); } catch { /* private mode */ } };
  useEffect(() => {
    api.budget().then((j) => setDoc(j.doc || { months: {} })).catch((e) => { setDoc({ months: {} }); setErr(e.message || String(e)); });
    api.budgetPeople().then((j) => setPeople(j?.people || {})).catch(() => setPeople({}));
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
  const persons = useMemo(() => (raw && people && plan ? placePersons(raw, people, plan) : null), [raw, people, plan]);
  const R = useMemo(() => (att && plan && persons ? attVsBudget(persons.length ? attOfPersons(att, persons) : att, plan) : null), [att, plan, persons]);
  const months = useMemo(() => [...new Set([today.slice(0, 7), month, ...attMonths, ...Object.keys(doc?.months || {}), BUDGET_SEED.month])].sort().reverse(), [today, month, attMonths, doc]);
  return { month, setMonth, months, attMonths, plan, att, setAtt, R, persons, err, reload, loading: att === undefined || !doc || (!!att && !persons) };
}

/** opens another page of the app (the sidebar's page event) */
export const openPage = (page) => window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page } }));
