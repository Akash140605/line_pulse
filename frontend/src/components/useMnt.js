import { useEffect, useMemo, useState } from 'react';
import { serverToday } from '../utils/serverTime';
import { useOleData, useOleLines } from './OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { oleRange } from '../utils/ole';
import { reworkRate, stdMpOf } from '../utils/lossCost';
import useUiSettings from '../hooks/useUiSettings';
import useKpiSetup from '../hooks/useKpiSetup';
import { api } from '../api';
import { addDays } from '../utils/mainFilter';
import { useSharedState } from '../utils/sharedFilter';
import { useLastScans } from '../hooks/useLastScans';
import { buildKpiContext, computeKpis } from '../utils/kpiCalc';

/**
 * 28-12-2026: the figures of the maintenance pages (moved out of KPI · Maintenance so every page of the folder Maintenance shows the same
 * numbers): the lines and period picked, the KPIs of them (V), the KPIs line by line (VL) and the entries they are made from.
 */
export default function useMnt() {
  const ALL = useOleLines();
  const today = serverToday();
  const [range, setRange] = useSharedState('range', { start: `${today.slice(0, 8)}01`, end: today }, (r) => r.end <= today);
  const [sel, setSel] = useSharedState('line', 'all', (v) => v === 'all' || ALL.includes(v));
  const IDS = useMemo(() => (sel === 'all' ? ALL : [sel]), [sel, ALL.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const settings = useAllLineSettings(ALL);
  const D = useOleData({ start: range.start, end: range.end, ids: ALL, pollEntries: true });
  const tick = String(D.updatedAt || '');
  const rangeOf = (ids, lastScans) => oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start: range.start, end: range.end, today, nowMin: D.endMin, ids, lastScans });
  const R0 = useMemo(() => (D.al ? rangeOf(IDS) : null), [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, range.start, range.end, today, D.endMin, IDS]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastScans = useLastScans({ R: R0, ids: IDS, today });
  const R = useMemo(() => (R0 && Object.keys(lastScans).length ? rangeOf(IDS, lastScans) : R0), [R0, lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const RL = useMemo(() => (D.al ? Object.fromEntries(ALL.map((l) => [l, rangeOf([l], lastScans)])) : null), [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, range.start, range.end, today, D.endMin, ALL.join(), lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const K = useKpiSetup();
  const setup = K.setup || {};
  const [recs, setRecs] = useState({}); const [seen, setSeen] = useState(0);
  useEffect(() => { const f = () => setSeen((n) => n + 1); window.addEventListener('ems:mnt', f); return () => window.removeEventListener('ems:mnt', f); }, []);
  useEffect(() => { let off = false; api.kpiRecs(['breakdown', 'pm', 'spares'], addDays(range.start, -400), today).then((j) => { if (!off) setRecs(j?.rows || {}); }).catch(() => { if (!off) setRecs({}); }); return () => { off = true; }; }, [range.start, today, tick, seen]);   // 28-12-2026: a PM may be done before / after its month, a stock counted before it
  const [cost, setCost] = useState(null);
  useEffect(() => { let off = false; api.oleCost().then((r) => { if (!off) setCost(r?.cost || {}); }).catch(() => { if (!off) setCost({}); }); return () => { off = true; }; }, []);
  const { ui } = useUiSettings();
  const ctxOf = (Rx, ids) => buildKpiContext({
    R: Rx, lines: D.al?.lines || [], ent: D.ent, ids, start: range.start, end: range.end, recs, setup, plans: {},
    rate: Number(ui?.hpr?.rate ?? 65), otFrom: ui?.hpr?.otFrom || '18:00', reworkRs: reworkRate(cost), stdMp: Object.fromEntries(ids.map((l) => [l, stdMpOf(cost, l)])),
  });
  const X = useMemo(() => (R ? ctxOf(R, IDS) : null), [R, D.ent, IDS, recs, setup, cost]); // eslint-disable-line react-hooks/exhaustive-deps
  const V = useMemo(() => { try { return X ? computeKpis(X) : null; } catch { return null; } }, [X]);
  const VL = useMemo(() => {
    if (!RL) return null;
    const o = {};
    for (const l of ALL) { try { const x = ctxOf(RL[l], [l]); o[l] = { V: computeKpis(x), planned: x.plannedMin, actual: x.actualMin }; } catch { o[l] = null; } }
    return o;
  }, [RL, D.ent, recs, setup, cost]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ALL, today, range, setRange, sel, setSel, IDS, D, R, V, VL, X, K, setup, recs };
}
