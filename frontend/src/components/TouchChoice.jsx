import React from 'react';
import { Check } from 'lucide-react';

/**
 * TouchChoice (08-12-2026, plant: "touch screen ki tarah radio button wala aaye — touch monitor denge") — a choice as big
 * tiles instead of a drop-down: one tap chooses, the chosen tile is filled with a tick. Keyboard: the tiles are a radio
 * group (arrow keys move, Space / Enter choose). `options` = [value] or [[value, label]]; `allowNone` adds a "—" tile.
 */
export default function TouchChoice({ label, value, onChange, options, cols = 3, tone = 'blue', allowNone = false, noneLabel = 'None', size = 'md' }) {
  const list = [...(allowNone ? [['', noneLabel]] : []), ...(options || []).map((o) => (Array.isArray(o) ? o : [o, o]))];
  const on = { blue: 'border-blue-700 bg-blue-700 text-white', red: 'border-red-700 bg-red-700 text-white', amber: 'border-amber-600 bg-amber-600 text-white' }[tone];
  const h = size === 'lg' ? 'min-h-[64px] text-fs-18' : 'min-h-[52px] text-fs-15';
  const grid = { 2: 'grid-cols-2', 3: 'grid-cols-2 sm:grid-cols-3', 4: 'grid-cols-2 sm:grid-cols-4', 5: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5' }[cols] || 'grid-cols-2 sm:grid-cols-3';
  const move = (e, i) => {
    const k = e.key;
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(k)) return;
    e.preventDefault();
    const n = (i + (k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
    onChange(list[n][0]);
    e.currentTarget.parentElement?.children[n]?.focus();
  };
  const cur = list.findIndex(([v]) => v === value);
  return (
    <div className="flex flex-col gap-1.5">
      {label && <span className="text-fs-14 font-extrabold text-slate-800">{label}</span>}
      <div role="radiogroup" aria-label={label} className={`grid gap-2 ${grid}`}>
        {list.map(([v, l], i) => {
          const sel = v === value;
          return (
            <button key={v || '_none'} type="button" role="radio" aria-checked={sel} tabIndex={sel || (cur < 0 && i === 0) ? 0 : -1}
              onClick={() => onChange(v)} onKeyDown={(e) => move(e, i)}
              className={`lp-touch relative flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2 text-center font-extrabold leading-tight shadow-sm transition-colors active:scale-[0.98] ${h} ${sel ? on : 'border-slate-300 bg-white text-slate-800 hover:border-blue-400 hover:bg-blue-50'}`}>
              {sel && <Check size={20} strokeWidth={3} aria-hidden className="shrink-0" />}
              <span className="min-w-0 break-words">{l}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
