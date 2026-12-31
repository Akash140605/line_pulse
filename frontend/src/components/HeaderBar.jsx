import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SlidersHorizontal, ChevronDown } from 'lucide-react';
import useMediaQuery from '../hooks/useMediaQuery';

/*
 * One standard for the filters of every page: on a wide screen (≥ 1280 px) they sit in the top bar, in the same
 * row as the page title (Header.jsx #lp-header-slot); on a narrow screen they show at the top of the page.
 * The pieces below give every page the same buttons: lines (navy when chosen), periods (blue), arrows, dates, selects.
 */
export function useHeaderSlot() {
  const [el, setEl] = useState(null);
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1280px)').matches);
  useEffect(() => {
    setEl(document.getElementById('lp-header-slot'));
    const mq = window.matchMedia?.('(min-width: 1280px)'); if (!mq) return undefined;
    const on = () => setWide(mq.matches); mq.addEventListener?.('change', on); return () => mq.removeEventListener?.('change', on);
  }, []);
  return wide ? el : null;
}

/** 24-11-2026: the right side of the strip (beside Refresh) — page actions that should not push the filters to a second line */
export function useHeaderActionsSlot() {
  const [el, setEl] = useState(null);
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1280px)').matches);
  useEffect(() => {
    setEl(document.getElementById('lp-header-actions'));
    const mq = window.matchMedia?.('(min-width: 1280px)'); if (!mq) return undefined;
    const on = () => setWide(mq.matches); mq.addEventListener?.('change', on); return () => mq.removeEventListener?.('change', on);
  }, []);
  return wide ? el : null;
}

export const segGroup = 'lp-seg flex shrink-0 overflow-hidden rounded-md border border-slate-300';
export const segBtn = (on, tone = 'blue') => `lp-segbtn inline-flex h-8 items-center whitespace-nowrap border-r border-slate-300 px-2.5 text-fs-13 font-semibold last:border-r-0 ${on ? (tone === 'navy' ? 'bg-dixon-navy text-white' : 'bg-blue-600 text-white') : 'bg-white text-slate-700 hover:bg-slate-100'}`;
export const arrowBtn = 'lp-arrow grid h-8 w-8 shrink-0 place-items-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-white';
export const fieldCls = 'lp-field h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500';

/** The page's filters: in the top bar on a wide screen, else a slim bar at the top of the page (a phone: FilterShell). */
export default function HeaderBar({ label = 'Filters', children }) {
  const slot = useHeaderSlot();
  const row = <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label={label}>{children}</div>;
  if (slot) return createPortal(row, slot);
  return <FilterShell className="lp-filterbar rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm" label={label}>{row}</FilterShell>;
}

/** what the filters are set to, in words, read from the filters themselves ("Overall · Today · 12-12-2026") */
export function filterSummary(el) {
  if (!el) return '';
  const out = [];
  const add = (t) => { t = String(t || '').replace(/\s+/g, ' ').trim(); if (t && t.length <= 28 && !out.includes(t)) out.push(t); };
  el.querySelectorAll('[aria-pressed="true"], [aria-selected="true"], [aria-checked="true"], button.bg-dixon-navy, button.bg-blue-600').forEach((b) => add(b.textContent));
  el.querySelectorAll('select').forEach((x) => add(x.options?.[x.selectedIndex]?.text));
  const dates = [...el.querySelectorAll('input[type="date"]')].map((i) => i.value).filter(Boolean).map((v) => `${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)}`);
  if (dates.length) add(dates.length === 2 && dates[0] !== dates[1] ? `${dates[0]} → ${dates[1]}` : dates[0]);
  return out.slice(0, 5).join(' · ');
}

/*
 * 12-12-2026 (plant: "upar wala jo filter hai isko hatao, proper clean look do jaise app hote hain"): on a phone the filters
 * are one slim button — what is chosen, in words — and open in a sheet from the bottom (Done / tap outside closes it), like a
 * shopping app's Filter. The filters stay mounted (closed sheet off the screen), so the page keeps its choices.
 * Computers and TVs: the filter bar as before.
 */
export function FilterShell({ className = '', label = 'Filters', summary = '', children }) {
  const phone = useMediaQuery('(max-width: 767px)');
  const [open, setOpen] = useState(false);
  const [sum, setSum] = useState('');
  const box = useRef(null);
  useEffect(() => {
    if (!phone) return undefined;
    const el = box.current; if (!el) return undefined;
    const read = () => setSum(filterSummary(el));
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { subtree: true, attributes: true, childList: true, characterData: true });
    el.addEventListener('change', read, true);
    return () => { mo.disconnect(); el.removeEventListener('change', read, true); };
  }, [phone]);
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);
  if (!phone) return <div className={className}>{children}</div>;
  return (
    <>
      <button type="button" className="lp-fsum" onClick={() => setOpen(true)} aria-expanded={open} aria-label={`${label}: ${summary || sum || 'choose'} — change`} data-testid="filter-sum">
        <SlidersHorizontal size={16} aria-hidden /><span className="lp-fsum-t">{summary || sum || 'Filters'}</span><ChevronDown size={16} aria-hidden />
      </button>
      {open && <div className="lp-fsheet-back" onClick={() => setOpen(false)} aria-hidden />}
      <div ref={box} className={`lp-fsheet${open ? ' lp-open' : ''}`} role="dialog" aria-modal={open} aria-label={label} aria-hidden={!open} data-testid="filter-sheet">
        <div className="lp-fsheet-grip" aria-hidden />
        <div className="lp-fsheet-head"><b>{label === 'Filters' ? 'Filters' : label}</b><button type="button" onClick={() => setOpen(false)} data-testid="filter-done">Done</button></div>
        <div className="lp-fsheet-body">{children}</div>
      </div>
    </>
  );
}

/** 11-12-2026: page buttons (Print …) on the right of the strip beside Refresh, so the filters stay in one row */
export function HeaderActions({ children }) {
  const slot = useHeaderActionsSlot();
  return slot ? createPortal(children, slot) : children;
}
