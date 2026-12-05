import { useEffect, useState } from 'react';
import { api } from '../api';

/**
 * 05-12-2026: the KPI setup of the admin (targets, masters, model mapping, entry rules) and the schema of the KPI
 * entries — read once and shared by the KPI pages, KPI setup and the entry pages (backend api/kpi.php).
 * Returns { setup, schema, can, err } (setup null while it is read).
 */
let CACHE = null;
let ERR = '';
let LOADING = null;
const subs = new Set();
const tell = () => subs.forEach((f) => f({ ...(CACHE || {}), err: ERR }));

export function loadKpiSetup() {
  if (LOADING) return LOADING;
  LOADING = api.kpiSetup()
    .then((j) => { CACHE = j || {}; ERR = ''; tell(); return CACHE; })
    .catch((e) => { ERR = e?.message || 'The KPI setup could not be read.'; tell(); return null; })
    .finally(() => { LOADING = null; });
  return LOADING;
}

/** after a save: the setup the server answered */
export function putKpiSetup(setup) { CACHE = { ...(CACHE || {}), setup }; ERR = ''; tell(); }

export default function useKpiSetup() {
  const [s, setS] = useState(() => ({ ...(CACHE || {}), err: ERR }));
  useEffect(() => {
    subs.add(setS);
    if (!CACHE) loadKpiSetup();
    return () => { subs.delete(setS); };
  }, []);
  return s;
}
