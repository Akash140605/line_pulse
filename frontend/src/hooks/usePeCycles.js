/**
 * 26-12-2026 (plant: "cycle time sab jagah same ho — Plant Efficiency wala"): the Plant Efficiency numbers of a period for a
 * page that is not an OLE page itself — the OLE data read the same way as Plant Efficiency reads it (the lines' answer,
 * the entries, the finished days up to their last scan) and the finder of utils/peCycle.
 *   → { find(line, model, mmId?, from?, to?) | null, R, D }      D = useOleData answer (al, ent, loading, err, reload)
 */
import { useMemo } from 'react';
import { useAllLineSettings } from './useLineSettings';
import { useLastScans } from './useLastScans';
import { useOleData } from '../components/OleParts';
import { oleRange } from '../utils/ole';
import { peCycles } from '../utils/peCycle';
import { serverToday } from '../utils/serverTime';

export function usePeCycles({ start, end, ids, paused = false }) {
  const today = serverToday();
  const settings = useAllLineSettings(ids);
  const D = useOleData({ start, end, ids, paused });
  const R0 = useMemo(() => (D.al ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start, end, today, nowMin: D.endMin, ids }) : null),
    [D.al, settings, D.ent.entries, D.ent.days, D.ent.setup, start, end, today, D.endMin, ids]); // eslint-disable-line react-hooks/exhaustive-deps
  // the finished days end at the line's last scan, as on the OLE pages (the same Plan Target Qty, so the same cycle)
  const lastScans = useLastScans({ R: R0, ids, today });
  const R = useMemo(() => (R0 && Object.keys(lastScans).length ? oleRange({ lines: D.al.lines, settings, entries: D.ent.entries, days: D.ent.days, setups: D.ent.setup, start, end, today, nowMin: D.endMin, ids, lastScans }) : R0),
    [R0, lastScans]); // eslint-disable-line react-hooks/exhaustive-deps
  const find = useMemo(() => (R ? peCycles(R, ids) : null), [R, ids]); // eslint-disable-line react-hooks/exhaustive-deps
  return { find, R, D };
}
