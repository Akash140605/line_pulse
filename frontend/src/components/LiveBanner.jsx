import React, { useEffect, useState } from 'react';

// 18-12-2026 (plant: "Dixon MES Assembly Line 1, Line 2, Line 3 & 4 aur jaise news channel par flicker karta hua LIVE aata hai"):
// the title of the live pages (header and TV) and a red news-style LIVE badge that blinks.
// The Tailwind CSS is not rebuilt, so the badge's look and blink are put in a small <style> once.

/** "Dixon MES Assembly Line 1, Line 2, Line 3 & Line 4" for the lines shown */
export function liveTitle(ids) {
  const n = [...new Set((ids || []).map(String))].sort((a, b) => Number(a) - Number(b));
  if (!n.length) return 'Dixon MES Assembly Lines';
  if (n.length === 1) return `Dixon MES Assembly Line ${n[0]}`;
  return `Dixon MES Assembly ${n.map((x) => `Line ${x}`).join(', ')}`;   // 18-12-2026: no "&" (plant)   // 18-12-2026: "& Line 4"
}

// 18-12-2026: the TV look stops every animation ([data-tv-look] * { animation: none !important }) — the badge's own
// rules are stronger (two ids in :not) and !important, so it blinks on the TV as on the page
const P = 'html body:not(#lp-n1):not(#lp-n2) ';
const CSS = `
${P}.lp-newslive{position:relative;overflow:hidden;display:inline-flex;align-items:center;gap:.45em;flex-shrink:0;white-space:nowrap;
  background:linear-gradient(180deg,#FF3B3B 0%,#D90000 55%,#B00000 100%);color:#fff;font-weight:900;letter-spacing:.14em;text-transform:uppercase;
  line-height:1;border-radius:3px;padding:.38em .75em .38em .6em;border:1px solid rgba(255,255,255,.55);text-shadow:0 1px 1px rgba(0,0,0,.35);
  animation:lpNewsGlow 1.4s ease-out infinite, lpNewsBlink 1.6s ease-in-out infinite !important}
${P}.lp-newslive::after{content:'';position:absolute;top:0;bottom:0;left:-60%;width:45%;transform:skewX(-20deg);
  background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.55),rgba(255,255,255,0));animation:lpNewsShine 2.2s ease-in-out infinite !important}
${P}.lp-newslive i{position:relative;display:inline-block;width:.62em;height:.62em;border-radius:9999px;background:#fff;box-shadow:0 0 .5em #fff;animation:lpNewsDot .9s steps(1,end) infinite !important}
${P}.lp-newslive i::after{content:'';position:absolute;inset:0;border-radius:9999px;border:2px solid #fff;animation:lpNewsRing .9s ease-out infinite !important}
${P}.lp-newslive.lp-paused{background:#64748B;border-color:#94A3B8;animation:none !important}
${P}.lp-newslive.lp-paused::after,${P}.lp-newslive.lp-paused i::after{display:none}
${P}.lp-newslive.lp-paused i{animation:none !important;opacity:.6;box-shadow:none}
@keyframes lpNewsDot{0%{opacity:1}50%{opacity:.1}}
@keyframes lpNewsRing{0%{transform:scale(1);opacity:.9}100%{transform:scale(2.6);opacity:0}}
@keyframes lpNewsShine{0%{left:-60%}55%,100%{left:130%}}
@keyframes lpNewsBlink{0%,100%{opacity:1;filter:brightness(1)}45%{opacity:1;filter:brightness(1.15)}60%{opacity:.45;filter:brightness(.9)}75%{opacity:1}}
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
let TOTAL = null; let SUB = null; let TGT = null; let PLAN = null;
const EV = 'ems:hdr-total';
/** the page side: puts the total in the header while it is open */
export function HeaderTotal({ value, sub = null, rows = null }) {
  useEffect(() => {
    // 18-12-2026 (plant: "total target actual bada bada"): the target so far of the lines shown (their cards' Today target)
    const t = value == null || !rows ? null : rows.filter((r) => !r.offline && Number(r.target) > 0).reduce((a, r) => a + Number(r.target), 0);
    TOTAL = value; SUB = value == null ? null : sub; TGT = t > 0 ? Math.round(t) : null;
    const pl = value == null || !rows ? 0 : rows.filter((r) => !r.offline && Number(r.plan) > 0).reduce((a, r) => a + Number(r.plan), 0);
    PLAN = pl > 0 ? Math.round(pl) : null; try { window.dispatchEvent(new Event(EV)); } catch { /* no window */ } });
  useEffect(() => () => { TOTAL = null; SUB = null; TGT = null; PLAN = null; try { window.dispatchEvent(new Event(EV)); } catch { /* no window */ } }, []);
  return null;
}
/** the header side */
export function HeaderTotalChip({ compact = false, only = null }) {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((x) => x + 1); window.addEventListener(EV, f); return () => window.removeEventListener(EV, f); }, []);
  if (TOTAL == null) return null;
  if (only === 'sub') return SUB ? <span data-testid="live-day-hour-hdr" style={{ fontSize: 12, fontWeight: 600, color: '#fff', opacity: 0.85, whiteSpace: 'nowrap' }}>{SUB}</span> : null;
  const pct = TGT > 0 ? (TOTAL / TGT) * 100 : null;
  const pc = pct == null ? null : pct >= 100 ? '#16A34A' : pct >= 85 ? '#D97706' : '#DC2626';
  const box = { display: 'inline-flex', alignItems: 'baseline', gap: 6, whiteSpace: 'nowrap', padding: compact ? '1px 10px' : '2px 14px', borderRadius: 6, background: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.28)', color: '#fff' };
  const lab = { fontSize: compact ? 11 : 12, fontWeight: 700, opacity: 0.85, letterSpacing: '.04em', textTransform: 'uppercase' };
  const num = { fontSize: compact ? 17 : 22, fontWeight: 800, fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 };
  return (
    <span data-testid="hdr-all-lines" className="lp-nopill inline-flex shrink-0 flex-wrap items-center gap-2" style={{ textTransform: 'none', letterSpacing: 'normal' }}>
      {/* 18-12-2026 (plant: "plan bhi ek box mein, target / actual"): the day's plan, then target so far / actual */}
      {PLAN != null && <span style={box} data-testid="hdr-plan"><span style={lab}>Plan</span><b style={num}>{PLAN.toLocaleString('en-IN')}</b></span>}
      <span style={box} data-testid="hdr-target"><span style={lab}>Target / Actual</span><b style={num}>{TGT != null ? TGT.toLocaleString('en-IN') : '—'}<span style={{ opacity: 0.6, margin: '0 6px' }}>/</span>{Number(TOTAL).toLocaleString('en-IN')}</b></span>
      {pct != null && <span style={{ ...box, background: pc, borderColor: pc }} data-testid="hdr-ach"><b style={num}>{pct.toFixed(1)}%</b></span>}
      {SUB && compact && <span data-testid="live-day-hour-hdr" style={{ fontSize: compact ? 12 : 13, fontWeight: 600, color: '#fff', opacity: 0.85 }}>{SUB}</span>}
    </span>
  );
}

