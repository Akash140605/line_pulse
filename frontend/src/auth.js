/**
 * Login state of this browser: { token, exp, user, role, display } in localStorage.
 * The token goes with every API request (X-EMS-Auth header). A 401 answer means the login ended:
 * the stored login is removed and the app shows the login page again.
 */
const KEY = 'ems.auth';
export const AUTH_EVENT = 'ems:auth';

// 09-12-2026 (plant: a PC with its clock at 01-01-2011 logged in, and was sent straight back to the login page): the token's
// expiry is the server's time — on a PC with a wrong clock it looked years away (an "old TV link") or already over. Every
// token is kept with its own end in THIS PC's clock (lx = when it was received + 7 days), and that is what is checked.
const TTL_MS = 7 * 86400 * 1000;   // backend AUTH_TTL
// 16-12-2026 (plant: "TV me ek bar login ho jaye to chalta rhy, bar bar login na mange"): a TV login lasts a year (backend AUTH_TTL_TV)
const TTL_TV_MS = 365 * 86400 * 1000;
let MEM = null;                    // the login also in memory (a full or blocked storage still logs in)
export function getAuth() {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) || 'null') || MEM;
    if (a && a.token && a.lx) return a.lx > Date.now() ? a : null;   // checked on this PC's own clock
    if (fromOldLink(a)) { localStorage.removeItem(KEY); return null; }   // an old TV link: log in again
    if (a && a.token && a.exp * 1000 > Date.now()) return a;
  } catch { return MEM && MEM.lx > Date.now() ? MEM : null; }
  return null;
}
export function setAuth(a0) {
  let a = a0;
  if (a && a.token) {
    let prev = null; try { prev = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { prev = MEM; }
    a = { ...a, lx: prev && prev.token === a.token && prev.lx ? prev.lx : Date.now() + (a.role === 'tv' ? TTL_TV_MS : TTL_MS) };   // a new token: 7 days from now on this PC
  }
  MEM = a || null;
  try { if (a) localStorage.setItem(KEY, JSON.stringify(a)); else localStorage.removeItem(KEY); } catch { /* storage blocked / full: kept in memory */ }
  try { window.dispatchEvent(new Event(AUTH_EVENT)); } catch { /* old browser */ }
}
export const clearAuth = () => setAuth(null);
/**
 * 16-12-2026: a "login ended" answer. A TV screen is not sent to the login page at the first one — a server that was
 * restarted or could not read the settings for a moment answers so too; it keeps its login and logs out only when the
 * answer stays for 30 minutes (the admin switched the TV login off or changed its password). Other logins: at once.
 */
let lostSince = 0;
export function authLost() {
  const a = getAuth();
  if (a?.role !== 'tv') { clearAuth(); return; }
  const now = Date.now();
  if (!lostSince) lostSince = now;
  if (now - lostSince > 30 * 60 * 1000) { lostSince = 0; clearAuth(); }
}
export const authOk = () => { lostSince = 0; };

/**
 * no screen opens without a login any more — the old TV links (?tv=3&key=…) and the TV address without a
 * login (?tv=3) are switched off. A TV logs in once with its TV login (user ID + password); ?tv=3 then still opens Line 3.
 * A login kept from an old TV link (a key that lasts years) is dropped, so that TV shows the login page.
 */
const LOGIN_DAYS = 8;   // a normal login lasts 7 days (backend AUTH_TTL)
const fromOldLink = (a) => !!a && a.exp * 1000 > Date.now() + (a.role === 'tv' ? 370 : LOGIN_DAYS) * 86400 * 1000;
export const authHeader = () => { const a = getAuth(); return a ? { 'X-EMS-Auth': a.token } : {}; };
export const isAdmin = (a = getAuth()) => a?.role === 'admin';
