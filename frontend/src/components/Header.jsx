import React, { useEffect, useState } from 'react';
import { liveTitle, HeaderTotalChip } from './LiveBanner';
import DixonLogo from './DixonLogo';
import { createPortal } from 'react-dom';
import { RefreshCw, Search } from 'lucide-react';
import { PALETTE_EVENT } from './CommandPalette';
import { UserMenu } from './AuthGate';
import NotificationBell from './NotificationBell';
import SecurityAlertWatch from './SecurityAlertWatch';
import { pathOf } from './Sidebar';
import { LINE_IDS, subscribeBusy } from '../api';
import { getAuth } from '../auth';
import { serverNow, subscribeClock } from '../utils/serverTime';
import { getBackupState, subscribeBackup } from '../utils/backup';

/*
 * The top of every screen in the look of the Dixon MES (Production Management System, C8 overall dashboard), 19-11-2026:
 *   navy bar   — page title (20 px) with its path below (PLANT › GROUP › PAGE), then PLANT · SHIFT · LINK, the clock and the user
 *   light strip — the page's own filters (#lp-header-slot), "Up to date" and Refresh
 *   status bar — fixed at the bottom (PC): system online, plant | page, last updated · live data
 * TV screens have their own stage and never show this header.
 */
const PLANT_OF = { 1: 'C8', 2: 'C8', 3: 'C3', 4: 'C2' };   // same as OleParts PLANT_OF
// 02-12-2026 (plant: "Live lines [4]: the header says what it shows"): a page that shows other lines than the login's scope
// (Live lines [4] / [2]) sets them here; the Plant / Lines boxes and the status bar follow while it is open
let HDR_LINES = null;
const HDR_EVENT = 'ems:hdr-lines';
export function setHeaderLines(ids) { HDR_LINES = ids && ids.length ? ids.map(String) : null; try { window.dispatchEvent(new Event(HDR_EVENT)); } catch { /* no window */ } }
function useHdrLines() {
  const [, set] = useState(0);
  useEffect(() => { const on = () => set((x) => x + 1); window.addEventListener(HDR_EVENT, on); return () => window.removeEventListener(HDR_EVENT, on); }, []);
  return HDR_LINES;
}
const scopeLines = () => {
  if (HDR_LINES) return HDR_LINES;
  const a = getAuth();
  return a?.role === 'management' && a.lines?.length ? a.lines : LINE_IDS;
};
const plantCodes = () => [...new Set(scopeLines().map((l) => PLANT_OF[Number(l)]).filter(Boolean))];
const p2 = (n) => String(n).padStart(2, '0');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const clock = (d) => { const h = d.getHours(); return `${p2(((h + 11) % 12) + 1)}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${h < 12 ? 'AM' : 'PM'}`; };
const dayText = (d) => `${DAYS[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;

/** the server clock, every second (only this small part redraws) */
function useNow() {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 1000);
    const off = subscribeClock(() => setNow(serverNow()));
    return () => { clearInterval(id); off(); };
  }, []);
  return now;
}
/** lines answered from the backup copy (offline) */
function useOffline() {
  const [st, setSt] = useState(() => getBackupState());
  useEffect(() => subscribeBackup(setSt), []);
  return Object.keys(st || {}).sort();
}
/** the app is reading from the server; the time of the last finished read */
function useBusy() {
  const [busy, setBusy] = useState(0);
  const [at, setAt] = useState(() => serverNow());
  useEffect(() => { let was = 0; return subscribeBusy((n) => { setBusy(n); if (was > 0 && n === 0) setAt(serverNow()); was = n; }); }, []);
  return [busy > 0, at];
}

function Clock() {
  const now = useNow();
  return (
    <div className="lp-top-box hidden flex-col items-end justify-center px-3 leading-tight md:flex" aria-label="Server time">
      <b className="text-[14px] font-bold tabular-nums text-white">{clock(now)}</b>
      <span className="text-[11px] font-semibold text-[#BDD7EE]">{dayText(now)}</span>
    </div>
  );
}

function InfoBox() {
  useHdrLines();
  const off = useOffline();
  const plants = plantCodes();
  const cell = 'flex flex-col justify-center px-3 leading-tight';
  const cap = 'text-[11px] font-bold lp-caps tracking-[0.1em] text-[#8FB4DA]';
  return (
    <div className="lp-top-box hidden items-stretch divide-x divide-white/15 lg:flex" aria-label="Plant and link">
      <div className={cell}><span className={cap}>Plant</span><b className="max-w-[9rem] truncate text-[14px] font-bold text-white" title={plants.join(' · ')}>{plants.join(' · ') || '—'}</b></div>
      <div className={cell}><span className={cap}>Lines</span><b className="text-[14px] font-bold text-white">{scopeLines().length}</b></div>
      {/* 17-12-2026 (plant: "LINK LIVE hata do"): only a line answered from the backup copy is shown here */}
      {off.length > 0 && (
        <div className={cell}>
          <span className={cap}>Link</span>
          <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-[#FFEB9C] px-2 py-px text-[11px] font-extrabold text-[#9C5700]" title={`Line ${off.join(', ')} answered from the backup copy`}><i className="h-1.5 w-1.5 rounded-full bg-[#C65911]" />BACKUP L{off.join(",")}</span>
        </div>
      )}
    </div>
  );
}

function StatusBar({ title }) {
  useHdrLines();
  const off = useOffline();
  const [, at] = useBusy();
  const plants = plantCodes();
  return createPortal(
    <footer className="lp-status fixed inset-x-0 bottom-0 z-30 hidden h-7 items-center bg-[#1F3864] text-[12px] font-semibold text-white md:flex" aria-label="Status">
      <div className="lp-status-side flex h-full shrink-0 items-center gap-2 border-r border-white/15 px-3 whitespace-nowrap overflow-hidden">
        <i className={`h-2 w-2 rounded-full ${off.length ? 'bg-[#FFC000]' : 'bg-[#22C55E]'}`} />{off.length ? `Line ${off.join(", ")} on backup copy` : 'System online · live'}
      </div>
      <div className="min-w-0 flex-1 truncate px-4">Dixon – {plants.length ? plants.join(' · ') : 'MES'} {plants.length > 1 ? 'Plants' : 'Plant'}</div>   {/* 30-11-2026: the page name is in the header already */}
      <div className="shrink-0 px-4 tabular-nums">Last Updated: {dayText(at).replace(/^\w+, /, '')}, {clock(at).toLowerCase()} <span className="ml-1 font-bold">● Live Data</span></div>
    </footer>,
    document.body,
  );
}

// 17-12-2026: pages still under development (their menu names)
const DEV_TITLES = new Set(['fpa / lpa audit', 'skill compliance', 'coe skill compliance', 'escalation matrix', 'breakdown escalation']);

/** a page can ask for the "Under development" tag beside its title (event 'ems:dev-tag', detail true / false) */
export const setDevTag = (on) => { try { window.dispatchEvent(new CustomEvent('ems:dev-tag', { detail: !!on })); } catch { /* old browser */ } };

export default function Header({ onRefresh, loading, title, extra, stripOptional = false, logo = false }) {
  const [devOn, setDevOn] = useState(false);
  useEffect(() => { const f = (e) => setDevOn(!!e.detail); window.addEventListener('ems:dev-tag', f); return () => window.removeEventListener('ems:dev-tag', f); }, []);
  const [busy] = useBusy();
  const plants = plantCodes();
  const base = String(title || 'Dixon MES').split(' · ')[0];
  // the plant efficiency page reads as the plant's own heading: "C8 Plant Efficiency — Assembly Lines"
  useHdrLines();   // Live lines [4] / [2] set the lines they show
  const isLive = /^live lines\s*\[\d+\]$/i.test(base.trim());   // 18-12-2026: "Dixon MES Assembly Line 1, Line 2, Line 3 & 4" + LIVE
  const name = isLive ? liveTitle(scopeLines()) : base === 'Plant Efficiency' ? `${plants.length === 1 ? `${plants[0]}  ` : ''}Plant Efficiency (PE) — Assembly Lines` : title || 'Dixon MES';   // 18-12-2026: "(PE)", more room after the plant
  const path = [plants.length === 1 ? `${plants[0]} Plant` : 'Dixon MES', pathOf(base), base].filter(Boolean);
  const refreshing = loading || busy;
  useEffect(() => { document.body.classList.add('lp-has-status'); return () => document.body.classList.remove('lp-has-status'); }, []);
  // 01-12-2026: the page's filter bar (narrow screens, or zoomed in) stays frozen just under this header — its height as a CSS variable
  useEffect(() => {
    const h = document.querySelector('header.lp-top'); if (!h || typeof ResizeObserver === 'undefined') return undefined;
    const put = () => document.documentElement.style.setProperty('--lp-top-h', `${h.getBoundingClientRect().height}px`);
    put(); const ro = new ResizeObserver(put); ro.observe(h); return () => ro.disconnect();
  }, []);
  return (
    <header className="lp-top sticky top-0 z-30">
      {/* 1 — the navy bar: title and its path | plant · lines · link | clock | user */}
      <div className="lp-top-row flex w-full items-center gap-3 px-3 py-1.5 lg:px-4">
        {/* phones have no sidebar: the Dixon logo sits here; wider screens show it in the sidebar */}
        <DixonLogo white word className="lp-top-logo shrink-0 md:hidden" style={{ height: 14, filter: 'none' }} />
        {/* 26-12-2026: a login without the side menu (KPI only) had no logo at all — the white panel of the Live bar */}
        {logo && <span className="hidden shrink-0 items-center self-stretch bg-white md:flex" style={{ padding: '3px 12px', margin: '-3px 0' }} data-testid="hdr-logo"><DixonLogo className="block" style={{ height: 40 }} /></span>}
        <div className={isLive ? "min-w-0 shrink-0" : "min-w-0 flex-1"}>
          {/* 17-12-2026 (plant: "under development andar top par likho"): pages still being built carry a tag beside the title */}
          <div className="flex min-w-0 items-center gap-2">
            <h1 className={`lp-top-title ${isLive ? 'shrink-0 whitespace-nowrap' : 'truncate'} text-fs-18 font-bold text-dixon-ink`} title={name} style={isLive ? { fontSize: 'clamp(15px, 1.3vw, 20px)' } : undefined}>{isLive ? <span className="inline-flex items-center" style={{ gap: '.5em' }} aria-label="Dixon MES Assembly">MES Assembly</span> : base === 'Plant Efficiency' && plants.length === 1 ? <><span style={{ marginRight: 14 }}>{plants[0]}</span>Plant Efficiency (PE) — Assembly Lines</> : name}</h1>
            {/* 22-12-2026: the LIVE now sits in the live page's own row (every login), beside the shifts */}
            {(devOn || DEV_TITLES.has(base.trim().toLowerCase())) && <span data-testid="dev-tag" className="shrink-0 rounded-full bg-[#FFEB9C] px-2 py-px text-[11px] font-extrabold text-[#9C5700]">Under development</span>}
          </div>
          {isLive ? <div className="mt-0.5 hidden min-w-0 items-center gap-2 sm:flex" data-testid="live-hdr-sub"><span className="whitespace-nowrap text-fs-13 font-bold text-white">{name.replace(/^Dixon MES Assembly /, '')}</span></div> : (
          <nav aria-label="Path" className="lp-top-path hidden min-w-0 items-center gap-1.5 truncate sm:flex">
            {path.map((p, i) => (
              <React.Fragment key={`${p}-${i}`}>
                {i > 0 && <span aria-hidden className="opacity-60">›</span>}
                <span className={i === path.length - 1 ? 'lp-top-path-now' : ''}>{p}</span>
              </React.Fragment>
            ))}
          </nav>)}
        </div>
        {/* 18-12-2026 (plant: "target actual bilkul center mein bada bada"): the live totals in the middle of the bar */}
        {isLive && <div className="hidden min-w-0 flex-1 sm:flex" style={{ justifyContent: 'safe center', overflow: 'hidden' }} data-testid="live-hdr-totals"><HeaderTotalChip /></div>}
        {/* 22-12-2026 (plant: "management login pr shift time … live bhi lga do"): the live page puts its lines' shifts and LIVE here */}
        {isLive && <div id="lp-header-live" className="hidden shrink-0 items-center gap-1.5 sm:flex" />}
        <div className="flex shrink-0 items-center gap-2">
          {/* 25-11-2026: go to any page by name (Ctrl+K) */}
          <button type="button" data-testid="palette-open" onClick={() => { try { window.dispatchEvent(new Event(PALETTE_EVENT)); } catch { /* old browser */ } }} title="Go to a page (Ctrl+K)" aria-label="Go to a page (Ctrl+K)"
            style={isLive ? { display: 'none' } : undefined}
            className="lp-top-search items-center gap-2 rounded-md border border-white/25 bg-white/10 px-2.5 py-1.5 text-fs-13 font-semibold text-white/90 hover:bg-white/20">
            <Search size={14} aria-hidden /> Search <kbd className="lp-kbd lp-kbd-dark">Ctrl K</kbd>
          </button>
          {!isLive && <InfoBox />}
          <Clock />
          <SecurityAlertWatch />
          <NotificationBell />
          <UserMenu top />
        </div>
      </div>
      {/* 15-12-2026 (plant: "yeh unnecessary space hai, isko hata do"): a page with no filters in the strip (FPA / LPA, CAPA,
          skill matrix …) has no strip — the page starts right under the navy bar; F5 refreshes it */}
      <style>{'.lp-strip-opt:has(#lp-header-slot:empty):has(#lp-header-actions:empty){display:none}'}</style>
      {/* 2 — the light strip: the page's filters, then Up to date and Refresh */}
      {/* 18-12-2026 (plant: "Live lines par yeh extra space hata do"): the live pages' strip only when it has a day to pick */}
      {isLive && <style>{'.lp-strip-live:not(:has([data-daypick])){display:none}'}</style>}
      <div className={`lp-top-strip${stripOptional ? ' lp-strip-opt' : ''}${isLive ? ' lp-strip-live' : ''} flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 lg:px-4`}>
        <div id="lp-header-slot" className="flex min-w-0 flex-1 flex-wrap items-center gap-2" />
        <div className="ml-auto flex min-w-0 max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
          <div id="lp-header-actions" className="flex shrink-0 items-center gap-1.5" />
          {extra}
          <span className={`lp-uptodate inline-flex shrink-0 items-center gap-1.5 rounded-[3px] border px-2.5 py-1 text-fs-13 font-semibold ${refreshing ? 'border-[#FFE699] bg-[#FFF8E1] text-[#9C5700]' : 'border-[#BDD7EE] bg-[#EAF2FB] text-[#1F4E79]'}`} aria-live="polite" title={refreshing ? 'Refreshing…' : 'Up to date'}>
            <i className={`h-2 w-2 rounded-full ${refreshing ? 'animate-pulse bg-[#FFC000]' : 'bg-[#2E75B6]'}`} /><span className="lp-wide-text">{refreshing ? 'Refreshing…' : 'Up to date'}</span>
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Refresh now"
            aria-label="Refresh now"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-[3px] border border-[#BFBFBF] bg-white px-2.5 py-1 text-fs-13 font-semibold text-[#1F3864] shadow-sm transition-colors hover:border-[#2E75B6] hover:bg-[#EAF2FB] disabled:cursor-wait disabled:opacity-60"
          >
            <RefreshCw size={13} strokeWidth={2.5} className={loading ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">{loading ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </div>
      </div>
      <StatusBar title={base} />
    </header>
  );
}
