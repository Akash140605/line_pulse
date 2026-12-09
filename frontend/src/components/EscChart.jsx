import React from 'react';
import { LEVEL_COLORS, fmtMin } from '../utils/escalation';

/**
 * The escalation chart (09-12-2026): Line stop at the bottom, L1 … Ln above it, the people of each level in boxes,
 * the time of each breakdown type on the right. `told` (levels reached) and `current` light the path of a live breakdown.
 * 3D and moving (plant: "3D animate chalte hue dikhe"): the levels stand on a tilted stage, rise one after another when
 * the chart opens, and a signal runs up the spine from the line stop through each level that is (or would be) told.
 * `whoFor(role)` → { people:[{display, phone}], fallback } — the logins of that position (admin when nobody holds it).
 * `motion = false` (or the PC's "reduce motion" setting) shows it still.
 */
const shade = (hex, f) => {
  const n = parseInt(String(hex).slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

function css(n) {
  const step = 0.7, T = n * step + 1.6;                    // one run of the signal: every level, then a pause
  const pct = (s) => `${((s / T) * 100).toFixed(2)}%`;
  return `
.esc3d-stage{transform-style:preserve-3d;transform:rotateX(14deg);transform-origin:50% 100%;animation:esc3d-sway 12s ease-in-out infinite}
@keyframes esc3d-sway{0%,100%{transform:rotateX(14deg) rotateY(-3deg)}50%{transform:rotateX(14deg) rotateY(3deg)}}
.esc3d-row{animation:esc3d-rise .7s cubic-bezier(.2,.8,.2,1) both}
@keyframes esc3d-rise{from{opacity:0;transform:translateY(26px) translateZ(-80px) rotateX(-25deg)}to{opacity:1;transform:none}}
.esc3d-box{transition:transform .25s ease, box-shadow .25s ease}
.esc3d-box:hover{transform:translateY(-4px) translateZ(20px)}
.esc3d-dot{position:absolute;left:50%;width:10px;height:10px;margin-left:-5px;border-radius:9999px;opacity:0;animation:esc3d-flow${n} ${T}s linear infinite}
@keyframes esc3d-flow${n}{0%{bottom:-4px;opacity:0}${pct(0.08)}{opacity:1}${pct(step - 0.08)}{opacity:1}${pct(step)}{bottom:calc(100% - 6px);opacity:0}100%{bottom:calc(100% - 6px);opacity:0}}
.esc3d-cur{animation:esc3d-pulse 1.4s ease-in-out infinite}
@keyframes esc3d-pulse{0%,100%{box-shadow:0 0 0 0 rgba(245,158,11,.75)}50%{box-shadow:0 0 0 9px rgba(245,158,11,0)}}
.esc3d-beacon{animation:esc3d-blink 1s steps(2,end) infinite}
@keyframes esc3d-blink{50%{opacity:.25}}
@media (prefers-reduced-motion: reduce){.esc3d-stage,.esc3d-row,.esc3d-dot,.esc3d-cur,.esc3d-beacon{animation:none!important}.esc3d-dot{display:none}}
.esc3d-still .esc3d-stage,.esc3d-still .esc3d-row,.esc3d-still .esc3d-cur,.esc3d-still .esc3d-beacon{animation:none!important}.esc3d-still .esc3d-dot{display:none}
`;
}

export default function EscChart({ levels = [], types = [], told = null, current = 0, typeOn = null, compact = false, whoFor = null, motion = true }) {
  const rows = [...levels].sort((a, b) => b.level - a.level);
  const n = rows.length;
  const top = n ? Math.max(...levels.map((x) => x.level)) : 0;
  const lit = (lv) => told == null || told.includes(lv);
  const step = 0.7;
  return (
    <div className={`relative ${motion ? '' : 'esc3d-still'}`} data-testid="esc-chart" aria-label="Escalation chart" style={{ perspective: '1600px', perspectiveOrigin: '50% 0%' }}>
      <style>{css(n)}</style>
      <div className="esc3d-stage flex flex-col items-stretch rounded-xl px-2 pb-2 pt-1"
        style={{ background: 'linear-gradient(180deg, rgba(241,245,249,0) 0%, rgba(226,232,240,.55) 100%)' }}>
        {rows.map((l, idx) => {
          const on = lit(l.level), cur = current === l.level;
          const col = LEVEL_COLORS[Math.min(LEVEL_COLORS.length - 1, l.level - 1)];
          const delay = `${(n - idx) * 0.08}s`;
          return (
            <div key={l.level} className="esc3d-row flex flex-col items-stretch" style={{ animationDelay: delay }} data-level={l.level}>
              <div className={`grid items-center gap-3 ${compact ? 'py-1' : 'py-1.5'}`} style={{ gridTemplateColumns: '56px 1fr auto' }}>
                <span className={`inline-flex h-9 w-12 items-center justify-center rounded-md text-fs-13 font-extrabold text-white ${cur ? 'esc3d-cur' : ''}`}
                  style={{ background: `linear-gradient(160deg, ${shade(col, 1.25)} 0%, ${col} 55%, ${shade(col, 0.8)} 100%)`, opacity: on ? 1 : 0.35,
                    boxShadow: `0 1px 0 ${shade(col, 0.7)}, 0 2px 0 ${shade(col, 0.65)}, 0 3px 0 ${shade(col, 0.6)}, 0 4px 0 ${shade(col, 0.55)}, 0 8px 12px rgba(15,23,42,.25)` }}>L{l.level}</span>
                <div className="flex flex-wrap justify-center gap-2.5">
                  {l.boxes.map((b, i) => {
                    const who = whoFor ? whoFor(b.role) : null;
                    const edge = on ? col : '#CBD5E1';
                    return (
                      <div key={i} className={`esc3d-box min-w-[180px] rounded-md border-2 px-3 py-1.5 text-center ${cur ? 'ring-4 ring-amber-300' : ''}`}
                        style={{ borderColor: edge, opacity: on ? 1 : 0.55, background: l.level === top ? 'linear-gradient(180deg,#FFFFFF,#FFF4EC)' : 'linear-gradient(180deg,#FFFFFF,#F1F5F9)',
                          boxShadow: `0 1px 0 ${shade(on ? col : '#CBD5E1', 0.85)}, 0 2px 0 ${shade(on ? col : '#CBD5E1', 0.8)}, 0 3px 0 ${shade(on ? col : '#CBD5E1', 0.75)}, 0 4px 0 ${shade(on ? col : '#CBD5E1', 0.7)}, 0 5px 0 ${shade(on ? col : '#CBD5E1', 0.65)}, 0 10px 16px rgba(15,23,42,.18)` }}>
                        <p className="text-fs-14 font-extrabold text-slate-900">{b.role}</p>
                        {(b.name || b.phone) && <p className="text-fs-12 font-semibold text-slate-600">{[b.name, b.phone].filter(Boolean).join(' · ')}</p>}
                        {who && (who.fallback
                          ? <p className="text-fs-11 font-bold text-amber-700" title="No login has this position yet — the admin gets it">→ {who.people.map((p) => p.display).join(', ') || 'Admin'} · no login in this position yet</p>
                          : <p className="text-fs-12 font-bold text-blue-800">{who.people.map((p) => (p.phone ? `${p.display} · ${p.phone}` : p.display)).join(', ')}</p>)}
                      </div>
                    );
                  })}
                </div>
                <div className="flex justify-end gap-1.5">
                  {l.atOnce ? <span className="rounded border border-slate-300 bg-white px-2 py-0.5 text-fs-12 font-semibold text-slate-700 shadow-sm">Report at once</span>
                    : types.filter((t) => !typeOn || t.code === typeOn).map((t) => (
                      <span key={t.code} className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-fs-12 font-bold text-slate-800 shadow-sm">
                        <span className="rounded px-1 text-fs-11 font-extrabold text-white" style={{ background: t.color }}>{t.code}</span>{fmtMin(l.times?.[t.code])}
                      </span>
                    ))}
                </div>
              </div>
              {/* the spine into this level: a signal runs up it, level after level, from the line stop */}
              <div className="relative mx-auto h-4 w-1 rounded-full" aria-hidden style={{ background: on ? `linear-gradient(180deg, ${col}, ${shade(col, 1.3)})` : '#CBD5E1' }}>
                {on && <span className="esc3d-dot" style={{ background: '#FDE047', boxShadow: `0 0 10px 3px ${col}`, animationDelay: `${(l.level - 1) * step}s` }} />}
              </div>
            </div>
          );
        })}
        <div className="esc3d-row mx-auto mt-0.5 flex items-center gap-2 rounded-md px-5 py-2 text-fs-14 font-extrabold text-white" style={{ animationDelay: '0s', background: 'linear-gradient(180deg,#334155,#0F172A)',
          boxShadow: '0 1px 0 #0B1220, 0 2px 0 #0A101C, 0 3px 0 #090E19, 0 4px 0 #080C16, 0 5px 0 #070A13, 0 12px 18px rgba(15,23,42,.35)' }}>
          <span className="esc3d-beacon inline-block h-3 w-3 rounded-full bg-red-500" style={{ boxShadow: '0 0 8px 2px rgba(239,68,68,.8)' }} aria-hidden />Line stop
        </div>
      </div>
    </div>
  );
}
