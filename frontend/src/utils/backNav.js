/*
 * 26-12-2026 (plant: "mobile pr mobile app ke according puri design end to end"): the Back button like in an app.
 *
 *   · every page opened is one step of the browser's history, so Back (the phone's back key or edge swipe, the
 *     browser's Back button on a PC) shows the page opened before and Forward the next one — it no longer leaves
 *     the dashboard on the first press;
 *   · phones and tablets: a box that is open (a dialog, a drawer, the filter sheet, the Menu) closes first;
 *   · the address never changes and nothing is reloaded.
 *
 * A page that changes by itself (the review slideshow, a timer) takes the place of the step instead of adding one,
 * so Back never walks through pages nobody opened.
 */

/** the next history action for a page change — pure, for the tests
 *  → 'none' | 'replace' | 'push'  (prev: the page before, hasStep: this document already has a page step,
 *  fromPop: the change came from Back / Forward, guard: a box's step is on top, user: a click / key just happened) */
export function stepFor({ prev, page, hasStep, fromPop, guard, user }) {
  if (prev === page) return 'none';
  if (fromPop) return 'none';
  if (prev == null || !hasStep) return 'replace';
  if (guard) return 'replace';          // the Menu (a box) was open and a page was picked: its step becomes the page
  return user ? 'push' : 'replace';
}

/** a close button's name (its aria-label / title): "Close", "Close details", "Close the menu" … (never "Closed breakdowns") */
export const isCloseName = (t) => /^close(\s|$|\()/i.test(String(t || '').trim());
/** a close button by its own text: only the bare word (or ×) — "Close CAPA" could be an action, it is never pressed for the user */
export const isCloseText = (t) => /^(close|×|✕|✖)$/i.test(String(t || '').trim());

const S = { page: null, ids: [], go: null, fromPop: false, guard: false, skip: 0, started: false, t1: 0, t2: 0 };
const touchDevice = () => { try { return navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches; } catch { return false; } };
const userActive = () => { try { const a = navigator.userActivation; return a ? a.isActive : true; } catch { return true; } };

function zOf(el) {
  let z = 0;
  for (let a = el; a && a !== document.body; a = a.parentElement) {
    const cs = getComputedStyle(a);
    if (cs.position !== 'static') { const n = parseInt(cs.zIndex, 10); if (Number.isFinite(n)) z = Math.max(z, n); }
  }
  return z;
}
/** the boxes open now, the top one last */
export function openBoxes(doc = document) {
  const list = [...doc.querySelectorAll('[role="dialog"], [data-back-box]')].filter((el) => {
    if (el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('data-back-skip')) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  });
  return list.map((el, i) => [el, zOf(el), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map((x) => x[0]);
}
const gone = (el) => !el.isConnected || el.getAttribute('aria-hidden') === 'true' || el.getBoundingClientRect().width < 2;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** close one box the way a person would: its Done / Close button, then Esc, then a tap beside it */
export async function closeBox(el) {
  const tryClick = (b) => { try { b.click(); } catch { /* detached */ } };
  const own = el.querySelector('[data-back-close]');
  if (own) { tryClick(own); await wait(40); if (gone(el)) return true; }
  if (el.classList.contains('lp-fsheet')) { const done = el.querySelector('.lp-fsheet-head button'); if (done) { tryClick(done); await wait(40); if (gone(el)) return true; } }
  const btn = [...el.querySelectorAll('button')].find((b) => !b.disabled && (isCloseName(b.getAttribute('aria-label')) || isCloseName(b.getAttribute('title')) || isCloseText(b.textContent)));
  if (btn) { tryClick(btn); await wait(40); if (gone(el)) return true; }
  for (const t of [document.activeElement && el.contains(document.activeElement) ? document.activeElement : el, document]) {
    try { t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true })); } catch { /* old browser */ }
    await wait(40); if (gone(el)) return true;
  }
  // a tap on the dark area around the box (the box itself when it is the dark area, else its parent)
  for (const back of [el, el.parentElement]) {
    if (!back || back === document.body) continue;
    const cs = getComputedStyle(back);
    if (cs.position !== 'fixed') continue;
    for (const type of ['mousedown', 'mouseup', 'click']) { try { back.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window })); } catch { /* */ } }
    await wait(40); if (gone(el)) return true;
  }
  return gone(el);
}

function sync() {
  if (!S.started) return;
  let open = false;
  try { open = openBoxes().length > 0; } catch { return; }
  try {
    if (open && !S.guard) { window.history.pushState({ lp: S.page, box: 1 }, ''); S.guard = true; }
    else if (!open && S.guard) { S.guard = false; S.skip += 1; window.history.back(); }
  } catch { /* history blocked (an embedded view) */ }
}
function later() { clearTimeout(S.t1); clearTimeout(S.t2); S.t1 = setTimeout(sync, 90); S.t2 = setTimeout(sync, 480); }

function onPop(e) {
  if (S.skip > 0) { S.skip -= 1; return; }
  if (S.guard) {
    S.guard = false;                                   // the box's step was just left
    let boxes = [];
    try { boxes = openBoxes(); } catch { /* */ }
    const back = () => { try { window.history.back(); } catch { /* */ } };
    if (boxes.length) {
      const top = boxes[boxes.length - 1];
      // a box that cannot be closed from here is left alone from now on, and this Back goes to the page before (never a trap)
      closeBox(top).then((ok) => { if (ok) later(); else { try { top.setAttribute('data-back-skip', '1'); } catch { /* */ } back(); } }, back);
      return;
    }
    back();                                            // nothing was open any more: this Back was for the page before
    return;
  }
  const p = e.state && e.state.lp;
  if (p && p !== S.page && S.ids.includes(p) && S.go) {
    S.fromPop = true; S.go(p);
    setTimeout(() => { S.fromPop = false; }, 500);     // the view did not open it: the next page change is a new step again
  }
}

function start() {
  if (S.started || typeof window === 'undefined' || !window.history || !window.history.pushState) return;
  S.started = true;
  try { window.history.scrollRestoration = 'manual'; } catch { /* old browser */ }
  window.addEventListener('popstate', onPop);
  if (touchDevice()) for (const ev of ['click', 'keyup', 'change']) window.addEventListener(ev, later, { capture: true, passive: true });
}

/** the menu tells which page is open (every render of a page change), its pages and how to open one */
export function notePage(page, ids, go) {
  if (typeof window === 'undefined' || !page) return;
  start();
  if (!S.started) return;
  S.ids = ids || []; S.go = go;
  const prev = S.page;
  let hasStep = false;
  try { hasStep = !!(window.history.state && window.history.state.lp); } catch { /* */ }
  const act = stepFor({ prev, page, hasStep, fromPop: S.fromPop, guard: S.guard, user: userActive() });
  S.page = page; S.fromPop = false;
  try {
    if (act === 'push') window.history.pushState({ lp: page }, '');
    else if (act === 'replace') { window.history.replaceState({ lp: page }, ''); S.guard = false; }
  } catch { /* history blocked */ }
}
/** the menu is gone (another view takes over): the next menu starts its own first step */
export function forgetPage() { S.page = null; S.go = null; S.ids = []; }
/** a box opened or closed without a tap (a timer): look again */
export const boxChanged = () => { if (S.started && touchDevice()) later(); };
