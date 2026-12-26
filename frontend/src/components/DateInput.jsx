import React, { useRef } from 'react';
import { CalendarDays } from 'lucide-react';
import { dmy } from '../utils/fmt';

/** a date box that always reads 26-12-2026 — the browser's own box follows the PC's language (12/26/2026 on the plant's PCs) */
export default function DateInput({ value, onChange, min, max, label, className = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-bold', testid, width = 124 }) {
  const ref = useRef(null);
  const open = () => { const el = ref.current; if (!el) return; try { el.showPicker(); } catch { el.focus(); el.click(); } };
  return (
    <span className="relative inline-block" style={{ width }}>
      <button type="button" onClick={open} aria-label={`${label}: ${dmy(value) || 'not set'}, change`} className={`${className} inline-flex w-full items-center justify-between gap-1 tabular-nums`} style={{ color: '#1F3864' }}>{dmy(value) || '—'} <CalendarDays size={14} aria-hidden /></button>
      <input ref={ref} type="date" tabIndex={-1} aria-hidden="true" value={value || ''} min={min} max={max} onChange={(e) => e.target.value && onChange(e.target.value)} data-testid={testid}
        style={{ position: 'absolute', left: 0, bottom: 0, width: '100%', height: 1, opacity: 0, pointerEvents: 'none', border: 0, padding: 0 }} />
    </span>);
}
