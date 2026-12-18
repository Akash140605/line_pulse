import React, { useEffect, useState } from 'react';

// 18-12-2026 (plant: "Dixon MES Assembly Line 1, Line 2, Line 3 & 4 aur jaise news channel par flicker karta hua LIVE aata hai"):
// the title of the live pages (header and TV) and a red news-style LIVE badge that blinks.
// The Tailwind CSS is not rebuilt, so the badge's look and blink are put in a small <style> once.

/** "Dixon MES Assembly Line 1, Line 2, Line 3 & Line 4" for the lines shown */
export function liveTitle(ids) {
  const n = [...new Set((ids || []).map(String))].sort((a, b) => Number(a) - Number(b));
  if (!n.length) return 'Dixon MES Assembly Lines';
  if (n.length === 1) return `Dixon MES Assembly Line ${n[0]}`;
  return `Dixon MES Assembly ${n.slice(0, -1).map((x) => `Line ${x}`).join(', ')} & Line ${n[n.length - 1]}`;   // 18-12-2026: "& Line 4"
}

const CSS = `
.lp-newslive{position:relative;overflow:hidden;display:inline-flex;align-items:center;gap:.45em;flex-shrink:0;white-space:nowrap;
  background:linear-gradient(180deg,#FF3B3B 0%,#D90000 55%,#B00000 100%);color:#fff;font-weight:900;letter-spacing:.14em;text-transform:uppercase;
  line-height:1;border-radius:3px;padding:.38em .75em .38em .6em;border:1px solid rgba(255,255,255,.55);text-shadow:0 1px 1px rgba(0,0,0,.35);
  animation:lpNewsGlow 1.4s ease-out infinite, lpNewsFlick 2.6s linear infinite}
.lp-newslive::after{content:'';position:absolute;top:0;bottom:0;left:-60%;width:45%;transform:skewX(-20deg);
  background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.55),rgba(255,255,255,0));animation:lpNewsShine 2.2s ease-in-out infinite}
.lp-newslive i{position:relative;display:inline-block;width:.62em;height:.62em;border-radius:9999px;background:#fff;box-shadow:0 0 .5em #fff;animation:lpNewsDot .9s steps(1,end) infinite}
.lp-newslive i::after{content:'';position:absolute;inset:0;border-radius:9999px;border:2px solid #fff;animation:lpNewsRing .9s ease-out infinite}
.lp-newslive.lp-paused{background:#64748B;border-color:#94A3B8;animation:none}
.lp-newslive.lp-paused::after,.lp-newslive.lp-paused i::after{display:none}
.lp-newslive.lp-paused i{animation:none;opacity:.6;box-shadow:none}
@keyframes lpNewsDot{0%{opacity:1}50%{opacity:.1}}
@keyframes lpNewsRing{0%{transform:scale(1);opacity:.9}100%{transform:scale(2.6);opacity:0}}
@keyframes lpNewsShine{0%{left:-60%}55%,100%{left:130%}}
@keyframes lpNewsFlick{0%,100%{filter:brightness(1)}8%{filter:brightness(1.35)}10%{filter:brightness(.85)}12%{filter:brightness(1.3)}14%{filter:brightness(1)}60%{filter:brightness(1)}62%{filter:brightness(1.25)}64%{filter:brightness(1)}}
@keyframes lpNewsGlow{0%{box-shadow:0 0 0 0 rgba(255,40,40,.75),0 0 10px rgba(255,0,0,.55)}70%{box-shadow:0 0 0 .6em rgba(255,40,40,0),0 0 16px rgba(255,0,0,.35)}100%{box-shadow:0 0 0 0 rgba(255,40,40,0),0 0 10px rgba(255,0,0,.55)}}
`;
function ensureCss() {
  if (typeof document === 'undefined' || document.getElementById('lp-newslive-css')) return;
  const s = document.createElement('style'); s.id = 'lp-newslive-css'; s.textContent = CSS; document.head.appendChild(s);
}

/** the blinking red LIVE badge (grey "Paused" when the live update is paused) */
export function LiveBadge({ paused = false, size = 12 }) {
  ensureCss();
  return (
    <span className={`lp-newslive ${paused ? 'lp-paused' : ''}`} style={{ fontSize: size }} data-testid="news-live" role="status" aria-label={paused ? 'Paused' : 'Live'}>
      <i aria-hidden />{paused ? 'Paused' : 'Live'}
    </span>
  );
}

// 18-12-2026: the live page's "All lines" total, shown in the header beside the title (the page sets it, the header shows it)
let TOTAL = null; let SUB = null;
const EV = 'ems:hdr-total';
/** the page side: puts the total in the header while it is open */
export function HeaderTotal({ value, sub = null }) {
  useEffect(() => { TOTAL = value; SUB = value == null ? null : sub; try { window.dispatchEvent(new Event(EV)); } catch { /* no window */ } }, [value, sub]);
  useEffect(() => () => { TOTAL = null; SUB = null; try { window.dispatchEvent(new Event(EV)); } catch { /* no window */ } }, []);
  return null;
}
/** the header side */
export function HeaderTotalChip({ compact = false }) {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((x) => x + 1); window.addEventListener(EV, f); return () => window.removeEventListener(EV, f); }, []);
  if (TOTAL == null) return null;
  return (
    <span data-testid="hdr-all-lines" className="lp-nopill inline-flex shrink-0 items-baseline gap-1.5 whitespace-nowrap rounded-md px-2 py-0" style={{ background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.3)', color: '#fff', lineHeight: 1.35 }}>
      <span style={{ fontSize: compact ? 10.5 : 12, fontWeight: 700, opacity: 0.85 }}>All lines</span>
      <b style={{ fontSize: compact ? 13 : 17, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{Number(TOTAL).toLocaleString('en-IN')}</b>
      {SUB && <span data-testid="live-day-hour-hdr" style={{ fontSize: compact ? 10.5 : 12, fontWeight: 600, opacity: 0.85, marginLeft: 6, paddingLeft: 8, borderLeft: '1px solid rgba(255,255,255,.35)' }}>{SUB}</span>}
    </span>
  );
}
