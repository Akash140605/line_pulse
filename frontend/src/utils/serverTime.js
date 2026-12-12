import { api } from '../api';

let offset = 0;          // DB wall-clock minus browser clock (ms)
let synced = false;
let inflight = null;
let source = '';         // which server's clock (server_time.php 'source')
let skew = 0;            // the server clock minus this PC's clock (ms), even when it is not used
/** A server clock further off than this (a wrong date, hours) is not used: this PC's clock is (the warning still shows). */
const MAX_SKEW = 2 * 3600 * 1000;
// 09-12-2026 (plant: a rework PC with its clock at 01-01-2011 could not stay logged in): a PC clock before 2025 is surely
// wrong (the software did not exist) — then the server's clock is used, however far off
const pcClockWrong = () => new Date().getFullYear() < 2025;
const pick = (sk) => (Math.abs(sk) > MAX_SKEW && !pcClockWrong() ? 0 : sk);
/*
 * 12-12-2026 (plant: a TV showed "03:56 AM" at 14:26 and no targets — its time zone was set to US Eastern): the plant runs on
 * India time. Every "now" of the dashboard is read with the local getters (getHours …), so the browser's own time zone is
 * taken out: tzMs = India time minus this browser's local time (0 on a PC set to India). The skew kept is the real clock error.
 */
const PLANT_TZ_MIN = 330;   // Asia/Kolkata, UTC+05:30, no summer time
export const tzMs = (d = new Date()) => (PLANT_TZ_MIN + d.getTimezoneOffset()) * 60000;
const subs = new Set();
// the last offset read is kept in this browser: the next start uses it at once (no wait for the server clock)
const SAVED = 'ems.clock.v1';
try {
  const k = JSON.parse(localStorage.getItem(SAVED) || 'null');
  if (k && Date.now() - k.at < 12 * 3600 * 1000 && Number.isFinite(k.skew) && k.tz === 1) { skew = k.skew; offset = pick(skew); source = String(k.source || ''); }
} catch { /* storage blocked */ }
/** A clock offset from an earlier visit (12 h) is in use: the screen can be drawn before the server answers. */
export const hasSavedClock = () => { try { const k = JSON.parse(localStorage.getItem(SAVED) || 'null'); return !!k && Date.now() - k.at < 12 * 3600 * 1000; } catch { return false; } };
/** The clock in use: offset to this PC (ms), its source, and whether it was read. */
export const clockInfo = () => ({ offset, skew, source, synced, now: new Date(Date.now() + skew + tzMs()) });
export const subscribeClock = (f) => { subs.add(f); return () => subs.delete(f); };
const pad = (n) => String(n).padStart(2, '0');

/** DB server ka abhi ka time (Date; local getters = DB ka wall clock). */
export const serverNow = () => new Date(Date.now() + offset + tzMs());
export const serverToday = () => { const d = serverNow(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const isServerTimeSynced = () => synced;

export function syncServerTime() {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const t0 = Date.now();
      const j = await api.serverTime();
      const t1 = Date.now();
      const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(j?.now || '');
      if (m) {
        const wall = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
        skew = wall + (t1 - t0) / 2 - t1 - tzMs();   // network delay ka half compensate; the time-zone difference is not a clock error
        offset = pick(skew);   // line server ki ghadi bahut galat: is PC ki ghadi chalegi (PC ki ghadi 2025 se pehle: server ki)
        synced = true; source = String(j?.source ?? '');
        try { localStorage.setItem(SAVED, JSON.stringify({ at: Date.now(), skew, source, tz: 1 })); } catch { /* storage blocked */ }
        subs.forEach((f) => { try { f(clockInfo()); } catch { /* */ } });
      }
    } catch { /* server nahi mila: purana offset chalega */ }
    inflight = null;
  })();
  return inflight;
}