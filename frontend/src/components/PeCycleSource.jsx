import { useEffect, useMemo } from 'react';
import { usePeCycles } from '../hooks/usePeCycles';

/**
 * 26-12-2026 (plant: "cycle time sab jagah same ho — Plant Efficiency wala"): reads the Plant Efficiency cycles of ONE line
 * and period only while it is mounted (a one-line page that names a model's cycle: Cycle time vs takt, Dixon AI) and hands
 * the finder to the page: onFind(find | null). find(line, model, mmId) → the Plant Efficiency row (utils/peCycle).
 * 01-01-2027: + the whole answer (R) and its state, for the day's target and Std CT (utils/peCycle peDay):
 * onRead({ find, R, state: 'loading' | 'ok' | 'error' })
 */
export default function PeCycleSource({ start, end, line, onFind = null, onRead = null }) {
  const ids = useMemo(() => [String(line)], [line]);
  const PE = usePeCycles({ start, end, ids });
  const state = PE.find ? 'ok' : PE.D?.err ? 'error' : 'loading';
  useEffect(() => { onFind?.(PE.find || null); onRead?.({ find: PE.find || null, R: PE.R || null, state }); }, [PE.find, PE.R, state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { onFind?.(null); onRead?.(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
