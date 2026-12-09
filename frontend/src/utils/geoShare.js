/**
 * 09-12-2026 (plant: "current latitude longitude ke according bana do"): this PC tells the server where its browser says
 * it is (api/geo.php) for the admin's PC & IP map (real map). The browser asks the user first, and only on https (the
 * remote link) or localhost — a plant PC on http://192.168… cannot (the browser does not allow it there).
 */
import { api } from '../api';

export const geoPossible = () => {
  try { return typeof window !== 'undefined' && !!window.isSecureContext && !!navigator.geolocation; } catch { return false; }
};
export const geoWhyNot = () => (typeof window !== 'undefined' && !window.isSecureContext
  ? 'This page is open over http (the plant network): the browser gives its location only on the https link or on the server PC itself (localhost).'
  : 'This browser cannot give its location.');

/** ask the browser (prompts the first time) and send it → { ok, lat, lon, acc } | { ok: false, why } */
export function shareGeo({ timeout = 15000 } = {}) {
  if (!geoPossible()) return Promise.resolve({ ok: false, why: geoWhyNot() });
  return new Promise((res) => {
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const g = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy };
        api.sendGeo(g).then(() => res({ ok: true, ...g })).catch((e) => res({ ok: false, why: e?.message || 'Could not send the location' }));
      },
      (e) => res({ ok: false, why: e?.code === 1 ? 'Location not allowed in this browser (allow it in the address bar, then try again).' : e?.message || 'The browser could not find its location.' }),
      { enableHighAccuracy: true, timeout, maximumAge: 60000 },
    );
  });
}

let started = false;
/** once allowed on this browser: sent again by itself every 10 minutes while a page is open (never asks) */
export function autoGeo() {
  if (started || !geoPossible() || !navigator.permissions?.query) return;
  started = true;
  const tick = () => navigator.permissions.query({ name: 'geolocation' }).then((s) => { if (s.state === 'granted' && !document.hidden) shareGeo(); }).catch(() => {});
  tick(); setInterval(tick, 10 * 60 * 1000);
}
