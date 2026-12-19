import React from 'react';
import { LEVEL_COLORS, fmtMin } from '../utils/escalation';

/**
 * The escalation chart. 18-12-2026 (plant: "same isi style mein, point chalta hua"): the flat chart of the plant's other
 * system — the level tag on the left with a dashed guide across, the boxes in the middle (a coloured top edge), thin
 * connectors with a dot, a branch over a level of several boxes, the time of each breakdown type on the right and
 * "Machine stop" at the foot. A bright point runs up the connectors from the machine stop, level after level.
 * `told` (levels reached) and `current` light the path of a live breakdown (the point then runs up to the current level).
 * `whoFor(role)` → { people:[{display, phone}], fallback } — the logins of that position (admin when nobody holds it).
 * `motion = false` (or the PC's "reduce motion" setting) shows it still.
 */
const BOX_W = 196, GAP = 16, CONN = 26;

const CSS = `
.escf-dot{position:absolute;left:50%;width:12px;height:12px;margin-left:-6px;border-radius:9999px;background:#FDE047;
  box-shadow:0 0 0 3px rgba(46,117,182,.35),0 0 12px 4px rgba(250,204,21,.85);animation:escf-run var(--escf-t,6s) linear infinite}
.escf-dot::after{content:'';position:absolute;left:50%;top:100%;width:4px;height:26px;margin-left:-2px;border-radius:4px;
  background:linear-gradient(180deg,rgba(250,204,21,.85),rgba(250,204,21,0))}
@keyframes escf-run{0%{top:calc(100% - 8px);opacity:0}6%{opacity:1}88%{opacity:1}100%{top:-4px;opacity:0}}
.escf-cur{animation:escf-pulse 1.4s ease-in-out infinite}
@keyframes escf-pulse{0%,100%{box-shadow:0 0 0 0 rgba(245,158,11,.75)}50%{box-shadow:0 0 0 8px rgba(245,158,11,0)}}
.escf-beacon{animation:escf-blink 1s steps(2,end) infinite}
@keyframes escf-blink{50%{opacity:.25}}
.escf-box{transition:transform .2s ease, box-shadow .2s ease}
.escf-box:hover{transform:translateY(-2px);box-shadow:0 6px 14px rgba(15,23,42,.14)}
@media (prefers-reduced-motion: reduce){.escf-dot{display:none}.escf-cur,.escf-beacon{animation:none!important}}
.escf-still .escf-dot{display:none}.escf-still .escf-cur,.escf-still .escf-beacon{animation:none!important}
`;

export default function EscChart({ levels = [], types = [], told = null, current = 0, typeOn = null, compact = false, whoFor = null, motion = true }) {
  const rows = [...levels].sort((a, b) => b.level - a.level);
  const n = rows.length;
  const top = n ? Math.max(...levels.map((x) => x.level)) : 0;
  const lit = (lv) => told == null || told.includes(lv);
  const shown = types.filter((t) => !typeOn || t.code === typeOn);
  // grid rows: level 1 … connector … level … connector … machine stop (row 2n+1)
  const curIdx = current ? rows.findIndex((l) => l.level === current) : -1;
  const runFrom = told != null && curIdx >= 0 ? 2 * curIdx + 1 : 1;
  const runLevels = told != null && curIdx >= 0 ? n - curIdx : n;
  const branch = (k) => (k > 1 ? ((k - 1) * (BOX_W + GAP)) : 0);   // the width between the first and the last box centre
  return (
    <div className={`relative ${motion ? '' : 'escf-still'}`} data-testid="esc-chart" aria-label="Escalation chart">
      <style>{CSS}</style>
      {!compact && shown.length > 0 && (
        <div className="mb-1 flex flex-wrap items-center justify-end gap-2" data-testid="esc-legend">
          <span className="text-fs-13 font-bold" style={{ color: '#C55A11' }}>Escalate if not fixed in the time shown for each level</span>
          {shown.map((t) => (
            <span key={t.code} className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-fs-12 font-semibold text-slate-700">
              <span className="rounded px-1 text-fs-11 font-extrabold text-white" style={{ background: t.color }}>{t.code}</span>{t.name || t.label || ''}
            </span>
          ))}
        </div>
      )}
      <div className="grid items-center" style={{ gridTemplateColumns: '64px minmax(0,1fr) 210px', gridTemplateRows: `${rows.map(() => `auto ${CONN}px`).join(' ')} auto` }}>
        {/* the bright point: from the machine stop up the connectors (to the current level of a live breakdown) */}
        {motion && n > 0 && (
          <div aria-hidden className="pointer-events-none relative h-full" style={{ gridColumn: 2, gridRow: `${runFrom} / -1`, zIndex: 3 }}>
            <span className="escf-dot" style={{ '--escf-t': `${Math.max(3, runLevels * 0.9 + 0.8)}s` }} />
          </div>
        )}
        {rows.map((l, idx) => {
          const on = lit(l.level), cur = current === l.level;
          const col = LEVEL_COLORS[Math.min(LEVEL_COLORS.length - 1, l.level - 1)];
          const r = 2 * idx + 1;
          const below = rows[idx + 1];   // the level under this one (its boxes hang from the connector under this row)
          const k = l.boxes.length;
          return (
            <React.Fragment key={l.level}>
              {/* the dashed guide across the row */}
              <div aria-hidden style={{ gridColumn: '1 / -1', gridRow: r, alignSelf: 'center', borderTop: '1px dashed #CBD5E1', height: 0, zIndex: 0 }} />
              <span data-level={l.level} className={`relative inline-flex h-8 w-11 items-center justify-center rounded-[3px] text-fs-13 font-extrabold text-white ${cur ? 'escf-cur' : ''}`}
                style={{ gridColumn: 1, gridRow: r, background: col, opacity: on ? 1 : 0.35, zIndex: 1 }}>L{l.level}</span>
              <div className="relative flex flex-wrap justify-center" style={{ gridColumn: 2, gridRow: r, gap: GAP, zIndex: 1, paddingTop: compact ? 2 : 4, paddingBottom: compact ? 2 : 4 }}>
                {l.boxes.map((b, i) => {
                  const who = whoFor ? whoFor(b.role) : null;
                  return (
                    <div key={i} className={`escf-box flex flex-col justify-center rounded-[2px] border border-[#BFC9D6] px-3 text-center ${cur ? 'ring-4 ring-amber-300' : ''}`}
                      style={{ width: BOX_W, borderTop: `2px solid ${on ? col : '#CBD5E1'}`, opacity: on ? 1 : 0.55, background: l.level === top ? '#FFF3E8' : '#fff',
                        paddingTop: compact ? 4 : 7, paddingBottom: compact ? 4 : 7, boxShadow: l.level === top ? '0 0 0 4px #FFF8F1' : undefined }}>
                      <p className="text-fs-14 font-extrabold leading-tight text-slate-900">{b.role}</p>
                      {(b.name || b.phone) && <p className="text-fs-12 font-semibold text-slate-600">{[b.name, b.phone].filter(Boolean).join(' · ')}</p>}
                      {/* 18-12-2026 (plant: "admin · no login yet mat dikhao"): only the real people of a role */}
                      {who && !who.fallback && who.people.length > 0 && <p className="text-fs-12 font-bold text-blue-800">{who.people.map((p) => (p.phone ? `${p.display} · ${p.phone}` : p.display)).join(', ')}</p>}
                    </div>
                  );
                })}
              </div>
              <div className="relative flex flex-wrap justify-start gap-1.5 pl-2" style={{ gridColumn: 3, gridRow: r, zIndex: 1 }}>
                {l.atOnce ? <span className="rounded border border-slate-300 bg-white px-2 py-0.5 text-fs-12 font-semibold text-slate-700">Report at once</span>
                  : shown.map((t) => (
                    <span key={t.code} className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-fs-12 font-bold text-[#1F3864]">
                      <span className="rounded px-1 text-fs-11 font-extrabold text-white" style={{ background: t.color }}>{t.code}</span>{fmtMin(l.times?.[t.code])}
                    </span>
                  ))}
              </div>
              {/* the connector under this level: a line down the middle with a dot; over a level of several boxes, a branch to each */}
              <div aria-hidden className="relative h-full" style={{ gridColumn: 2, gridRow: r + 1 }}>
                <span className="absolute left-1/2 w-px -translate-x-1/2" style={{ background: '#7A8CA8', top: k > 1 ? '50%' : 0, height: k > 1 && !(below && below.boxes.length > 1) ? '50%' : k > 1 ? 0 : '100%' }} />
                <span className="absolute left-1/2 top-1/2 h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: '#2E75B6' }} />
                {below && below.boxes.length > 1 && (() => {
                  const w = branch(below.boxes.length);
                  return (
                    <>
                      <span className="absolute left-1/2 -translate-x-1/2" style={{ top: '50%', width: w, height: 1, background: '#7A8CA8' }} />
                      {below.boxes.map((_, i) => (
                        <span key={i} className="absolute" style={{ left: `calc(50% - ${w / 2}px + ${i * (BOX_W + GAP)}px)`, top: '50%', width: 1, height: '50%', background: '#7A8CA8' }} />
                      ))}
                      <span className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `calc(50% - ${w / 2}px)`, top: '50%', background: '#2E75B6' }} />
                    </>
                  );
                })()}
                {k > 1 && (() => {   // 19-12-2026: a level of several boxes joins into the line under it
                  const w = branch(k);
                  return (
                    <>
                      {l.boxes.map((_, i) => (
                        <span key={i} className="absolute" style={{ left: `calc(50% - ${w / 2}px + ${i * (BOX_W + GAP)}px)`, top: 0, width: 1, height: '50%', background: '#7A8CA8' }} />
                      ))}
                      <span className="absolute left-1/2 -translate-x-1/2" style={{ top: '50%', width: w, height: 1, background: '#7A8CA8' }} />
                    </>
                  );
                })()}
              </div>
            </React.Fragment>
          );
        })}
        <div className="mx-auto flex items-center gap-2 rounded-[3px] px-8 py-2 text-fs-14 font-extrabold text-white" style={{ gridColumn: 2, gridRow: 2 * n + 1, background: '#3A4150', zIndex: 1 }}>
          <span className="escf-beacon inline-block h-2.5 w-2.5 rounded-[2px] bg-red-500" aria-hidden />Line stop
        </div>
      </div>
    </div>
  );
}
