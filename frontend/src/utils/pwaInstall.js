/*
 * The installable app (12-12-2026, plant: "admin se download apk ka bhi button do yrr download krte time name email number
 * le le"). A real Android APK cannot be built on the plant PCs (no Android SDK), so Line Pulse installs as an app from the
 * browser (PWA): its own icon on the home screen, full screen, no address bar. Chrome offers the install only on an https
 * address (the tunnel link) — on the plain LAN address (http://192.168…) the phone can only add a shortcut.
 */
let deferred = null;
const subs = new Set();
const tell = () => subs.forEach((f) => { try { f(); } catch { /* a closed dialog */ } });

export function startPwa() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; tell(); });
  window.addEventListener('appinstalled', () => { deferred = null; try { localStorage.setItem('lp.appInstalled', '1'); } catch { /* */ } tell(); });
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* the app still works as a page */ });
  }
}
export const onPwaChange = (f) => { subs.add(f); return () => subs.delete(f); };

/** the app is already running as the installed app */
export function isStandalone() {
  try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch { return false; }
}
/** the phone / browser, for the steps to show */
export function platformOf(ua = (typeof navigator !== 'undefined' ? navigator.userAgent : '')) {
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}
export const canPrompt = () => !!deferred;
export const secure = () => typeof window !== 'undefined' && !!window.isSecureContext;

/** Chrome's own "Install app" box; 'accepted' | 'dismissed' | 'none' (no box to show) */
export async function promptInstall() {
  if (!deferred) return 'none';
  const e = deferred;
  deferred = null;
  try { await e.prompt(); const r = await e.userChoice; tell(); return r?.outcome || 'dismissed'; } catch { return 'none'; }
}

/** a lead already given on this phone (the form is asked once) */
export function savedLead() { try { return JSON.parse(localStorage.getItem('lp.appLead') || 'null'); } catch { return null; } }
export function keepLead(l) { try { localStorage.setItem('lp.appLead', JSON.stringify(l)); } catch { /* private window */ } }

/** the same checks as the server (backend/lib/appleads.php al_clean) — an error text or null */
export function leadProblem({ name = '', email = '', mobile = '' }) {
  const n = String(name).trim();
  if (n.length < 2 || !/\p{L}/u.test(n)) return 'Please write your name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email).trim())) return 'Please write a correct e-mail';
  const d = String(mobile).replace(/[^0-9+]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '');
  if (!/^[6-9]\d{9}$/.test(d)) return 'Please write a correct 10-digit mobile number';
  return null;
}
