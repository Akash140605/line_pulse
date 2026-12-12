import React from 'react';

/*
 * Phone home (12-12-2026, plant: "phone ke according hi feature do jaise apps hote hain"): on a phone the live screen starts
 * with one small card per line — today's made / target / %, this hour, the running model — like an app's home screen.
 * A tap on a card scrolls to that line's full live card below. rows: [{ line, name, color, offline, made, target,
 * hourMade, hourTarget, model, company }]
 */
const nf = (n) => (n == null || !Number.isFinite(Number(n)) ? '—' : Math.round(Number(n)).toLocaleString('en-IN'));
export const pctOf = (made, target) => (target > 0 && made != null ? Math.round((made / target) * 1000) / 10 : null);
export const toneOf = (p) => (p == null ? '#64748B' : p >= 100 ? '#059669' : p >= 85 ? '#D97706' : '#DC2626');

export default function PhoneLineCards({ rows = [], grand = null, onOpen, day = null, live = false }) {
  if (!rows.length) return null;
  const allMade = rows.reduce((t, r) => t + (r.offline ? 0 : Number(r.made) || 0), 0);
  const allTarget = rows.reduce((t, r) => t + (r.offline ? 0 : Number(r.target) || 0), 0);
  const allP = pctOf(allMade, allTarget);
  return (
    <section className="lp-phone-home rounded-2xl p-3 text-white shadow-md" style={{ background: 'linear-gradient(135deg,#0F2554,#1F3864)' }} aria-label="Today, all lines" data-testid="phone-home">
      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-fs-12 font-bold uppercase tracking-wide" style={{ color: '#BAE6FD' }}>
            {live && <i className="h-2 w-2 animate-pulse rounded-full" style={{ background: '#34D399' }} aria-label="Live" />}
            {day ? `${day.slice(8, 10)}-${day.slice(5, 7)}-${day.slice(0, 4)}` : 'Today'} · all lines</div>
          <div className="font-mono text-fs-28 font-extrabold leading-none" style={{ color: '#FFFFFF' }}>{nf(grand ?? allMade)}</div>
        </div>
        {allP != null && <div className="text-right">
          <div className="text-fs-12" style={{ color: '#BAE6FD' }}>of {nf(allTarget)} target</div>
          <div className="font-mono text-fs-20 font-extrabold" style={{ color: allP >= 100 ? '#6EE7B7' : allP >= 85 ? '#FCD34D' : '#FCA5A5' }}>{allP}%</div>
        </div>}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {rows.map((r) => {
          const p = r.offline ? null : pctOf(r.made, r.target);
          const hp = r.offline ? null : pctOf(r.hourMade, r.hourTarget);
          return (
            <button key={r.line} type="button" onClick={() => onOpen?.(r.line)} data-testid={`phone-line-${r.line}`}
              className="min-w-0 rounded-xl bg-white p-2.5 text-left text-slate-900 shadow-sm active:scale-[0.98]"
              style={{ borderTop: `4px solid ${r.color || '#1F3864'}` }} aria-label={`${r.name}: ${r.offline ? 'offline' : `${nf(r.made)} made${r.target ? ` of ${nf(r.target)}` : ''}`}`}>
              <div className="flex items-center justify-between gap-1">
                <b className="truncate text-fs-14">{r.name}</b>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.offline ? '#DC2626' : '#10B981' }} aria-hidden />
              </div>
              {r.offline ? <div className="mt-2 text-fs-15 font-extrabold text-red-700">Offline</div> : (<>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="font-mono text-fs-24 font-extrabold leading-none">{nf(r.made)}</span>
                  {r.target > 0 && <span className="text-fs-12 text-slate-500">/ {nf(r.target)}</span>}
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden><div className="h-full rounded-full" style={{ width: `${Math.min(100, p || 0)}%`, background: toneOf(p) }} /></div>
                <div className="mt-1 flex items-center justify-between text-fs-12">
                  <span className="font-mono font-extrabold" style={{ color: toneOf(p) }}>{p != null ? `${p}%` : 'no target'}</span>
                  <span className="text-slate-600">Hr <b className="font-mono" style={{ color: toneOf(hp) }}>{nf(r.hourMade)}</b>{r.hourTarget ? `/${nf(r.hourTarget)}` : ''}</span>
                </div>
                {r.model && <div className="mt-1 truncate text-fs-11 text-slate-500" title={r.model}>{r.company ? `${r.company} · ` : ''}{r.model}</div>}
              </>)}
            </button>
          );
        })}
      </div>
    </section>
  );
}
