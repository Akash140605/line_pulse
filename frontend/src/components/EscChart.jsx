import React from 'react';
import { LEVEL_COLORS, fmtMin } from '../utils/escalation';

/**
 * The escalation chart (09-12-2026): Machine stop at the bottom, L1 … Ln above it, the people of each level in boxes,
 * the time of each breakdown type on the right. `told` (levels reached) and `current` light the path of a live breakdown.
 */
export default function EscChart({ levels = [], types = [], told = null, current = 0, typeOn = null, compact = false }) {
  const rows = [...levels].sort((a, b) => b.level - a.level);
  const lit = (lv) => told == null || told.includes(lv);
  return (
    <div className="flex flex-col items-stretch gap-0" data-testid="esc-chart" aria-label="Escalation chart">
      {rows.map((l) => {
        const on = lit(l.level), cur = current === l.level;
        const col = LEVEL_COLORS[Math.min(LEVEL_COLORS.length - 1, l.level - 1)];
        return (
          <div key={l.level} className="flex flex-col items-stretch">
            <div className={`grid items-center gap-3 ${compact ? 'py-1' : 'py-1.5'}`} style={{ gridTemplateColumns: '56px 1fr auto' }}>
              <span className="inline-flex h-8 w-12 items-center justify-center rounded text-fs-13 font-extrabold text-white" style={{ background: col, opacity: on ? 1 : 0.35 }}>L{l.level}</span>
              <div className="flex flex-wrap justify-center gap-2">
                {l.boxes.map((b, i) => (
                  <div key={i} className={`min-w-[180px] rounded border-2 bg-white px-3 py-1.5 text-center shadow-sm ${cur ? 'ring-4 ring-amber-300' : ''}`}
                    style={{ borderColor: on ? col : '#CBD5E1', opacity: on ? 1 : 0.55, background: l.level === Math.max(...levels.map((x) => x.level)) ? '#FFF7F2' : '#FFFFFF' }}>
                    <p className="text-fs-14 font-extrabold text-slate-900">{b.role}</p>
                    {(b.name || b.phone) && <p className="text-fs-12 font-semibold text-slate-600">{[b.name, b.phone].filter(Boolean).join(' · ')}</p>}
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-1.5">
                {l.atOnce ? <span className="rounded border border-slate-300 bg-white px-2 py-0.5 text-fs-12 font-semibold text-slate-700">Report at once</span>
                  : types.filter((t) => !typeOn || t.code === typeOn).map((t) => (
                    <span key={t.code} className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-fs-12 font-bold text-slate-800">
                      <span className="rounded px-1 text-fs-11 font-extrabold text-white" style={{ background: t.color }}>{t.code}</span>{fmtMin(l.times?.[t.code])}
                    </span>
                  ))}
              </div>
            </div>
            <div className="mx-auto h-3 w-0.5 bg-slate-300" aria-hidden />
          </div>
        );
      })}
      <div className="mx-auto rounded bg-slate-800 px-4 py-1.5 text-fs-14 font-extrabold text-white"><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-red-500" aria-hidden />Machine stop</div>
    </div>
  );
}
