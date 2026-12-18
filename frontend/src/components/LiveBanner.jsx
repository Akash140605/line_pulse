import React from 'react';

// 18-12-2026 (plant: "Dixon MES Assembly Line 1, Line 2, Line 3 & 4 aur jaise news channel par flicker karta hua LIVE aata hai"):
// the title of the live pages (header and TV) and a red news-style LIVE badge that blinks.
// The Tailwind CSS is not rebuilt, so the badge's look and blink are put in a small <style> once.

/** "Dixon MES Assembly Line 1, Line 2, Line 3 & 4" for the lines shown */
export function liveTitle(ids) {
  const n = [...new Set((ids || []).map(String))].sort((a, b) => Number(a) - Number(b));
  if (!n.length) return 'Dixon MES Assembly Lines';
  if (n.length === 1) return `Dixon MES Assembly Line ${n[0]}`;
  return `Dixon MES Assembly ${n.slice(0, -1).map((x) => `Line ${x}`).join(', ')} & ${n[n.length - 1]}`;
}

const CSS = `
.lp-newslive{display:inline-flex;align-items:center;gap:.35em;background:#DC2626;color:#fff;font-weight:900;letter-spacing:.12em;
  text-transform:uppercase;line-height:1;border-radius:4px;padding:.3em .6em .3em .5em;box-shadow:0 0 0 0 rgba(220,38,38,.7);
  animation:lpNewsGlow 1.6s ease-out infinite, lpNewsFlick 1.2s steps(1,end) infinite;white-space:nowrap;flex-shrink:0}
.lp-newslive i{display:inline-block;width:.6em;height:.6em;border-radius:9999px;background:#fff;animation:lpNewsDot 1s steps(1,end) infinite}
.lp-newslive.lp-paused{background:#64748B;animation:none}
.lp-newslive.lp-paused i{animation:none;opacity:.6}
@keyframes lpNewsDot{0%{opacity:1}50%{opacity:.15}}
@keyframes lpNewsFlick{0%{opacity:1}85%{opacity:.7}92%{opacity:1}}
@keyframes lpNewsGlow{0%{box-shadow:0 0 0 0 rgba(220,38,38,.65)}70%{box-shadow:0 0 0 .55em rgba(220,38,38,0)}100%{box-shadow:0 0 0 0 rgba(220,38,38,0)}}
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
