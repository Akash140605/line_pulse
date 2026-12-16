import React, { useMemo } from 'react';
import HourlyMatrix from './HourlyMatrix';
import { useOleData } from './OleParts';
import { useAllLineSettings } from '../hooks/useLineSettings';
import { useLastScans } from '../hooks/useLastScans';
import { serverToday } from '../utils/serverTime';
import { oleRange } from '../utils/ole';

/**
 * 16-12-2026 (plant: "yahan bhi target wahi dikhe, or loss ka indicate ho jis hour me aaye, click krne pr reason aside bar me
 * dikh jaye"): Hourly Analysis with the hours Plant Efficiency works out for the same line and days — each hour's target
 * for its run time (idle minutes out) and its Loss entry reasons. One line, no company / model filter (Plant Efficiency
 * counts every model); otherwise the matrix as before.
 */
export default function HourlyMatrixOle({ line, start, end, filtered = false, ...props }) {
  const on = !!line && line !== 'all' && !!start && !!end && !filtered;
  const ids = useMemo(() => (on ? [String(line)] : []), [on, line]);
  const settings = useAllLineSettings(ids);
  const D = useOleData({ start: start || '', end: end || '', ids, paused: !on, prod: on });
  const today = serverToday();
  const R0 = useMemo(() => (on && D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start, end, today, nowMin: D.endMin, ids }) : null),
    [on, D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, start, end, today, D.endMin, ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastScans = useLastScans({ R: R0, ids, today, maxDays: 31 });
  const R = useMemo(() => (R0 && Object.keys(lastScans).length ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start, end, today, nowMin: D.endMin, ids, lastScans }) : R0), [R0, lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const ole = useMemo(() => {
    if (!R) return null;
    const out = {};
    for (const d of R.days) {
      for (const r of d.byLine[String(line)]?.rows || []) {
        if (r.future) continue;
        const e = r.e || {};
        const reasons = [
          ...(e.losses || []).map((x) => ({ ...x, kind: '' })),
          ...(e.stops || []).map((x) => ({ ...x, kind: 'Stop' })),
        ].filter((x) => Number(x.min) > 0).map((x) => ({ reason: x.reason || '', dept: x.dept || '', model: x.model || '', min: Math.round(Number(x.min) || 0), kind: x.kind })).sort((a, b) => b.min - a.min);
        out[`${d.date}|${r.hour}`] = {
          plannedMin: r.plannedMin || 0, idleMin: Math.max(0, Number(r.lossMin) || 0) + Math.max(0, Number(r.stopMin) || 0), runMin: r.actualMin || 0,
          runPlan: Number(r.planQty) || 0, shiftPlan: Number(r.shiftPlanQty) || 0, qty: r.qty || 0, reasons, note: e.note || '',
        };
      }
    }
    return out;
  }, [R, line]);
  return <HourlyMatrix {...props} ole={ole} />;
}
