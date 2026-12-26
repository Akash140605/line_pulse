import { useEffect, useMemo } from 'react';
import { usePeCycles } from '../hooks/usePeCycles';

/**
 * 26-12-2026 (plant: "cycle time sab jagah same ho — Plant Efficiency wala"): reads the Plant Efficiency cycles of ONE line
 * and period only while it is mounted (a one-line page that names a model's cycle: Cycle time vs takt, Dixon AI) and hands
 * the finder to the page: onFind(find | null). find(line, model, mmId) → the Plant Efficiency row (utils/peCycle).
 */
export default function PeCycleSource({ start, end, line, onFind }) {
  const ids = useMemo(() => [String(line)], [line]);
  const PE = usePeCycles({ start, end, ids });
  useEffect(() => { onFind(PE.find || null); }, [PE.find]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onFind(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
