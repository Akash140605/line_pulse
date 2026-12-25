/*
 * 26-12-2026 (plant: "mobile pr mobile app ke according puri design end to end"): small things an app does.
 *
 *   · iPhone / iPad: a tap on a field no longer zooms the whole page in (the fields are under 16 px). Only there —
 *     Android keeps its pinch-zoom for the wide tables.
 *   · the network is gone (Wi-Fi off, out of range): a small note on top, "No network — showing the last numbers";
 *     "Back online" for a moment when it returns. Not on a TV screen (it has its own offline cards).
 *   · <html> says where it runs — lp-app (opened as the installed app), lp-ios / lp-android, lp-touch — for the CSS.
 */
export const isIos = (ua = (typeof navigator !== 'undefined' ? navigator.userAgent : ''), touch = (typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0)) =>
  /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touch > 1);

/** the viewport text for this device (iOS: no zoom-in on a field) — pure, for the tests */
export function viewportFor(current, ios) {
  const base = String(current || 'width=device-width, initial-scale=1').split(',').map((x) => x.trim()).filter((x) => x && !/^maximum-scale/i.test(x));
  if (ios) base.push('maximum-scale=1');
  return base.join(', ');
}

/** a row of tabs that scrolls sideways (phones, tablets) shows its chosen tab — it could sit off-screen to the right */
export function revealTabs(root = (typeof document !== 'undefined' ? document : null)) {
  if (!root) return;
  for (const list of root.querySelectorAll('main [role="tablist"], main .lp-seg, .lp-top-strip .lp-seg, .lp-bdtabs')) {
    if (list.scrollWidth <= list.clientWidth + 4) continue;
    const on = list.querySelector('[aria-selected="true"], [aria-pressed="true"], [aria-current="page"]');
    if (!on) continue;
    const a = list.getBoundingClientRect(), b = on.getBoundingClientRect();
    if (b.left < a.left + 4) list.scrollLeft -= (a.left - b.left) + 12;
    else if (b.right > a.right - 4) list.scrollLeft += (b.right - a.right) + 12;
  }
}
const narrow = () => { try { return window.matchMedia('(max-width: 1023px)').matches; } catch { return false; } };
/** after a page opens (its file may still be loading) and after a tap */
export function revealTabsSoon() {
  if (typeof window === 'undefined' || !narrow()) return;
  for (const ms of [300, 1300]) setTimeout(() => { try { revealTabs(); } catch { /* the page changed */ } }, ms);
}

const isTv = () => { try { return !!window.__LP_TV__ || /[?&]tv=/.test(window.location.search); } catch { return false; } };

function netNote() {
  let el = null, hideT = 0;
  const show = (text, ok) => {
    if (isTv()) return;
    if (!el) {
      el = document.createElement('div');
      el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); el.setAttribute('data-testid', 'net-note');
      el.className = 'lp-netnote';
      document.body.appendChild(el);
    }
    el.textContent = text; el.classList.toggle('is-ok', !!ok);
    clearTimeout(hideT);
    if (ok) hideT = setTimeout(() => { if (el) { el.remove(); el = null; } }, 2500);
  };
  window.addEventListener('offline', () => show('No network — showing the last numbers', false));
  window.addEventListener('online', () => { if (el) show('Back online', true); });
  if (navigator.onLine === false) show('No network — showing the last numbers', false);
}

export function startAppShell() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  try {
    const h = document.documentElement, ua = navigator.userAgent || '';
    const ios = isIos();
    if (ios) h.classList.add('lp-ios'); else if (/Android/i.test(ua)) h.classList.add('lp-android');
    if (navigator.maxTouchPoints > 0) h.classList.add('lp-touch');
    let app = false;
    try { app = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch { /* old browser */ }
    if (app) h.classList.add('lp-app');
    if (ios) { const m = document.querySelector('meta[name="viewport"]'); if (m) m.setAttribute('content', viewportFor(m.getAttribute('content'), true)); }
  } catch { /* an old web view: the page works without these */ }
  try { netNote(); } catch { /* no events */ }
  try { window.addEventListener('click', () => { if (narrow()) setTimeout(() => { try { revealTabs(); } catch { /* */ } }, 280); }, { capture: true, passive: true }); } catch { /* */ }
}
