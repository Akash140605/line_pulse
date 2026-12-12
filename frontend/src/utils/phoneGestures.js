/*
 * Phone gestures (12-12-2026, plant: "phone ke according hi feature do jaise apps hote hain"):
 *  - swipe left / right on the page → the next / previous production line (the Overall · Line 1 … tabs at the top);
 *  - pull the page down at the very top → refresh (the header's Refresh), with a small round arrow that follows the finger.
 * Phones only (narrow screen + touch). A swipe that starts on something that scrolls sideways (a table, the hour chart),
 * on a field, a chart or a dialog is left alone.
 */
const PHONE = '(max-width: 767px)';
export const SWIPE_MIN = 70;          // px sideways
export const SWIPE_MAX_SLANT = 0.6;   // |dy| / |dx| at most
export const PULL_FIRE = 110;         // px pulled down

/** which way a finger move is: 'left' | 'right' | null */
export function swipeOf(dx, dy, ms) {
  if (ms > 700 || Math.abs(dx) < SWIPE_MIN || Math.abs(dy) > Math.abs(dx) * SWIPE_MAX_SLANT) return null;
  return dx < 0 ? 'left' : 'right';
}
/** the tab to open after a swipe: index in tabs, or -1 (no tabs / at the end) */
export function nextTab(count, cur, dir) {
  if (count < 2 || cur < 0) return -1;
  const n = dir === 'left' ? cur + 1 : cur - 1;
  return n >= 0 && n < count ? n : -1;
}

function lineTabs() {
  const list = document.querySelector('.lp-top-strip [role="tablist"][aria-label="Production line"]') || document.querySelector('[role="tablist"][aria-label="Production line"]');
  if (!list) return null;
  const tabs = [...list.querySelectorAll('[role="tab"]')].filter((b) => !b.disabled);
  return { tabs, cur: tabs.findIndex((b) => b.getAttribute('aria-selected') === 'true') };
}
function leaveAlone(el) {
  for (let p = el; p && p !== document.body; p = p.parentElement) {
    if (p.matches?.('input, select, textarea, [contenteditable="true"], [role="dialog"], .recharts-wrapper, svg, [data-noswipe]')) return true;
    const cs = getComputedStyle(p);
    if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && p.scrollWidth > p.clientWidth + 4) return true;
  }
  return false;
}
function refreshBtn() { return document.querySelector('button[aria-label="Refresh now"]'); }

export function startPhoneGestures() {
  if (typeof window === 'undefined' || !window.matchMedia) return;
  let s = null, pull = null, ring = null;
  const isPhone = () => window.matchMedia(PHONE).matches && navigator.maxTouchPoints > 0;
  const showRing = (d) => {
    if (!ring) {
      ring = document.createElement('div');
      ring.setAttribute('aria-hidden', 'true');
      ring.style.cssText = 'position:fixed;left:50%;top:0;z-index:95;width:38px;height:38px;margin-left:-19px;border-radius:50%;background:#fff;box-shadow:0 2px 10px rgba(15,37,84,.3);display:grid;place-items:center;color:#1F3864;font:900 20px system-ui;transition:opacity .2s;pointer-events:none';
      ring.textContent = '⟳';
      document.body.appendChild(ring);
    }
    const y = Math.min(d / 1.6, 90);
    ring.style.opacity = String(Math.min(1, d / PULL_FIRE));
    ring.style.transform = `translateY(${y + 60}px) rotate(${d * 2}deg)`;
    ring.style.color = d >= PULL_FIRE ? '#059669' : '#1F3864';
  };
  const hideRing = () => { if (ring) { const r = ring; ring = null; r.style.opacity = '0'; setTimeout(() => r.remove(), 250); } };

  window.addEventListener('touchstart', (e) => {
    if (!isPhone() || e.touches.length !== 1) { s = null; return; }
    const t = e.touches[0];
    s = { x: t.clientX, y: t.clientY, at: Date.now(), alone: leaveAlone(e.target) };
    pull = window.scrollY <= 0 && !s.alone ? 0 : null;
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (!s || pull == null) return;
    const d = e.touches[0].clientY - s.y;
    if (d > 8 && window.scrollY <= 0) { pull = d; showRing(d); } else if (d <= 0) { pull = 0; hideRing(); }
  }, { passive: true });
  window.addEventListener('touchend', (e) => {
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x, dy = t.clientY - s.y, ms = Date.now() - s.at;
    if (pull != null && pull >= PULL_FIRE) {
      const b = refreshBtn();
      if (b) b.click();
      if (navigator.vibrate) try { navigator.vibrate(15); } catch { /* */ }
    }
    hideRing();
    if (!s.alone && (pull == null || pull < 20)) {
      const dir = swipeOf(dx, dy, ms);
      const lt = dir ? lineTabs() : null;
      const k = lt ? nextTab(lt.tabs.length, lt.cur, dir) : -1;
      if (k >= 0) { lt.tabs[k].click(); if (navigator.vibrate) try { navigator.vibrate(10); } catch { /* */ } }
    }
    s = null; pull = null;
  }, { passive: true });
}
