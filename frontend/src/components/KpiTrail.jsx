import React, { useEffect } from 'react';
import { Boxes, Gauge, ShieldCheck, ScanLine, Users, Wrench, Database, ChevronLeft, ChevronRight } from 'lucide-react';
import { sharedGet, sharedSet, useSharedState } from '../utils/sharedFilter';

/**
 * 15-12-2026 (plant: "KPI ke andar click karne par sub card, phir us par click karne par woh page usi structure me khul
 * jaye"): a KPI opened from the KPI page keeps the KPI frame on top of its page — back to the KPIs, the area › KPI trail,
 * and every KPI of the area as chips (value and status as on the KPI page) to move to the next one without going back.
 */
export const AREA = {
  kpiprod: { icon: Boxes, c1: '#1F3864', c2: '#2E5C9A' },
  kpiline: { icon: Gauge, c1: '#0F4C5C', c2: '#16798F' },
  kpiqual: { icon: ShieldCheck, c1: '#14532D', c2: '#1E7B44' },
  kpitest: { icon: ScanLine, c1: '#4C1D95', c2: '#6D3FC0' },
  kpiman: { icon: Users, c1: '#7C2D12', c2: '#B4541E' },
  kpimnt: { icon: Wrench, c1: '#374151', c2: '#5B6474' },
  kpisap: { icon: Database, c1: '#0C4A6E', c2: '#1A6FA3' },
};
const SK = { good: '#16A34A', watch: '#F59E0B', bad: '#DC2626', none: '#94A3B8' };

/** open a page; with an id, jump to that block of it (a KPI of an area page, kpi-<id>) */
export function openKpi(page, id, prefix = 'kpi-') {
  window.dispatchEvent(new CustomEvent('ems:open-page', { detail: { page } }));
  if (!id) return;
  let n = 0;
  const t = setInterval(() => {
    const el = document.getElementById(`${prefix}${id}`);
    if (el) { clearInterval(t); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('ring-2', 'ring-sky-400'); setTimeout(() => el.classList.remove('ring-2', 'ring-sky-400'), 2200); }
    if (++n > 60) clearInterval(t);
  }, 250);
}

/** open one KPI of an area inside the KPI frame. trail: { area, areaNo, areaName, period, items: [{ id, no, name, page, v, sk }] } */
export function openKpiInFrame(trail, id) {
  const it = trail.items.find((x) => x.id === id); if (!it) return;
  sharedSet('kpiTrail', { ...trail, kpi: id, page: it.page });
  window.scrollTo?.({ top: 0 });
  // 15-12-2026 (plant: "is type ke saare pages hata do"): a KPI without a page of its own does not open the area's cards
  // page — its details open in a small window over the KPI overview
  const detail = () => { sharedSet('kpiTrail', null); sharedSet('kpiDetail', id); openKpi('kpiall'); };
  if (it.page === trail.area) { detail(); return; }
  // 15-12-2026 (plant: "defect-wise analysis me yeh part open ho"): a KPI can open its page at the part that shows it
  if (it.at) openKpi(it.page, it.at, ''); else openKpi(it.page);
  // a page this view does not have (not in this login's menu): the KPI opens on its area page instead, in the same frame
  setTimeout(() => {
    const now = document.querySelector('[data-page]')?.dataset.page;
    if (now && now !== it.page) detail();
  }, 350);
}

const WIDE = '(min-width: 1100px)';
function useWideScreen() {
  const [w, setW] = React.useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(WIDE).matches : true));
  useEffect(() => { if (!window.matchMedia) return undefined; const m = window.matchMedia(WIDE); const f = () => setW(m.matches); m.addEventListener?.('change', f); return () => m.removeEventListener?.('change', f); }, []);
  return w;
}
/** for App: is this page open in the KPI frame, and wide enough for the side panel (the page then makes room on its left) */
export function useKpiFrame(page) {
  const [t] = useSharedState('kpiTrail', null, (v) => v == null || (v && Array.isArray(v.items)));
  const wide = useWideScreen();
  const on = !!t && t.page === page;
  return { on, side: on && wide };
}
export const SIDE_W = 214;   // 15-12-2026 (plant: "side bar patla ho jaye")

/** wide screen: the KPIs of the area in a slim panel on the left, kept under the page header while the page scrolls */
function SidePanel({ t, A, Icon, cur, back }) {
  // 15-12-2026 (plant: "side bar patla ho jaye aur upar ghuse na"): the panel sticks below the app header, never under it
  const [top, setTop] = React.useState(64);
  useEffect(() => {
    const f = () => { const h = document.querySelector('header'); const r = h ? h.getBoundingClientRect() : null; setTop(r && r.bottom > 0 ? Math.round(r.bottom) + 8 : 8); };
    f(); window.addEventListener('scroll', f, { passive: true }); window.addEventListener('resize', f);
    return () => { window.removeEventListener('scroll', f); window.removeEventListener('resize', f); };
  }, []);
  return (
    <div className="absolute bottom-3 left-2 top-3" style={{ width: SIDE_W - 12 }}>
      <nav className="sticky flex flex-col gap-0.5 overflow-y-auto rounded-xl p-1.5" style={{ top, background: '#F1F5F9', maxHeight: `calc(100vh - ${top + 40}px)` }} aria-label="KPI" data-testid="kpi-trail">
        <button type="button" onClick={back} className="inline-flex h-8 items-center gap-1 rounded-lg px-1.5 text-fs-12 font-bold text-slate-600 hover:bg-white" data-testid="kpi-trail-back"><ChevronLeft size={15} aria-hidden />All KPIs</button>
        <button type="button" onClick={back} className="mb-1 flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-white" style={{ background: `linear-gradient(135deg, ${A.c1}, ${A.c2})` }} title="Back to the KPI cards of this area">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/15"><Icon size={14} aria-hidden /></span>
          <span className="min-w-0 leading-tight"><span className="block text-[10px] font-bold uppercase tracking-wider text-white/70">KPI {t.areaNo}</span><b className="block text-fs-13" style={{ textTransform: 'none' }}>{t.areaName}</b></span>
        </button>
        {t.items.map((x) => {
          const on2 = x.id === t.kpi;
          return (
            <button key={x.id} type="button" onClick={() => !on2 && openKpiInFrame(t, x.id)} aria-current={on2 ? 'page' : undefined} data-testid={`kpi-trail-${x.id}`}
              className={`flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left ${on2 ? 'bg-white shadow-sm' : 'hover:bg-white/70'}`}
              style={on2 ? { boxShadow: `inset 3px 0 0 ${A.c2}, 0 1px 3px rgba(15,23,42,.08)` } : undefined}>
              <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: SK[x.sk] || SK.none }} />
              <span className={`min-w-0 flex-1 text-fs-12 leading-tight ${on2 ? 'font-extrabold text-slate-900' : 'font-semibold text-slate-600'}`} style={{ textTransform: 'none' }}>{x.name}</span>
              <span className="shrink-0 font-mono text-[11px] font-extrabold tabular-nums" style={{ color: x.sk === 'none' ? '#1F3864' : SK[x.sk] }}>{x.v || '—'}</span>
            </button>);
        })}
        {cur && <p className="mt-1 px-2 text-[10px] leading-snug text-slate-500">{t.period}{cur.t ? ` · target ${cur.t}` : ''}</p>}
      </nav>
    </div>
  );
}

export default function KpiTrail({ page, nav }) {
  const [t] = useSharedState('kpiTrail', null, (v) => v == null || (v && Array.isArray(v.items)));
  const wide = useWideScreen();
  // the frame belongs to the page opened from the KPI page; any other page opened (menu, search) ends it
  useEffect(() => { if (nav) return; const x = sharedGet('kpiTrail'); if (x && page !== x.page && page !== 'kpiall') sharedSet('kpiTrail', null); }, [page]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = !!t && t.page === page;
  if (nav) return on ? null : nav;   // the KPI bar of the KPI pages gives way to the frame
  if (!on) return null;
  const A = AREA[t.area] || AREA.kpiprod; const Icon = A.icon;
  const cur = t.items.find((x) => x.id === t.kpi);
  const back = () => { sharedSet('kpiArea', t.area); sharedSet('kpiTrail', null); openKpi('kpiall'); };
  if (wide) return <SidePanel t={t} A={A} Icon={Icon} cur={cur} back={back} />;
  return (
    <nav className="overflow-hidden rounded-2xl border bg-white shadow-sm" style={{ borderColor: '#E2E8F0' }} aria-label="KPI" data-testid="kpi-trail">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-white" style={{ background: `linear-gradient(120deg, ${A.c1}, ${A.c2})` }}>
        <button type="button" onClick={back} className="inline-flex h-9 items-center gap-1 rounded-lg bg-white/15 px-3 text-fs-13 font-bold hover:bg-white/25" data-testid="kpi-trail-back"><ChevronLeft size={16} aria-hidden />KPIs</button>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15"><Icon size={16} aria-hidden /></span>
        <button type="button" onClick={back} className="text-fs-13 font-semibold text-white/80 hover:underline">KPI {t.areaNo} · {t.areaName}</button>
        <ChevronRight size={14} className="text-white/60" aria-hidden />
        <b className="text-fs-16 font-extrabold" style={{ textTransform: 'none' }}>{cur ? `${cur.no}. ${cur.name}` : ''}</b>
        {cur?.v && <span className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 font-mono text-fs-15 font-extrabold tabular-nums" style={{ color: cur.sk === 'none' ? A.c1 : SK[cur.sk] }}>{cur.v}{cur.t ? <span className="font-sans text-[11px] font-semibold text-slate-500">/ {cur.t}</span> : null}</span>}
      </div>
      <div className="flex gap-1.5 overflow-x-auto px-2 py-2" style={{ background: '#F8FAFC' }}>
        {t.items.map((x) => {
          const on = x.id === t.kpi;
          return (
            <button key={x.id} type="button" onClick={() => !on && openKpiInFrame(t, x.id)} aria-current={on ? 'page' : undefined} data-testid={`kpi-trail-${x.id}`}
              className={`flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left ${on ? 'text-white' : 'bg-white text-slate-700 hover:border-slate-400'}`}
              style={on ? { background: A.c2, borderColor: A.c2 } : { borderColor: '#E2E8F0' }}>
              <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: SK[x.sk] || SK.none, boxShadow: on ? '0 0 0 2px #fff' : undefined }} />
              <span className="text-fs-12 font-bold leading-tight" style={{ maxWidth: 170, textTransform: 'none' }}>{x.name}</span>
              <span className={`font-mono text-fs-12 font-extrabold tabular-nums ${on ? 'text-white' : ''}`} style={on ? undefined : { color: x.sk === 'none' ? '#1F3864' : SK[x.sk] }}>{x.v || '—'}</span>
            </button>);
        })}
      </div>
    </nav>
  );
}
