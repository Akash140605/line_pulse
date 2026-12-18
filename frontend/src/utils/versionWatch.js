import { clearCaches } from './freshStart';

const DEPLOY = 'ems.lastDeploy';   // the last deploy id this browser ran (dev server)
// New version on the server: every 2 min the build id is read.
//   dist build (index.html sets window.__LP_BUILD__): ./version.json against that id.
//   dev server (npm run dev, :5173 — the screens open 192.168.2.111:5173): src is served live, so the id of the last
//   deploy (/dist/version.json, written with every update) is read once at start and watched for a change (
//   TVs on the dev server never got the new code when Vite's live reload could not reach them).
// A screen nobody has touched for 10 min reloads by itself; a screen in use gets a small "New version — Refresh" bar
// instead (nothing typed is lost). A TV screen (TV mode, the TV login, ?tv=) NEVER reloads by itself (12-12-2026).
export function watchVersion({ everyMs = 2 * 60 * 1000 } = {}) {
  if (typeof window === 'undefined' || window.location.protocol === 'file:') return;
  const built = window.__LP_BUILD__ || null;
  const url = built ? 'version.json' : '/dist/version.json';
  let base = built;
  let tvBase = null;   // 18-12-2026: the TV refresh id first seen (version.json "tvReload")
  let shown = false;
  let lastUse = Date.now();
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, () => { lastUse = Date.now(); }, { passive: true, capture: true });
  const bar = () => {
    if (shown) return; shown = true;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'lp-newver'; b.textContent = 'New version of Dixon MES — click to refresh';
    b.setAttribute('style', 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;background:#0B2545;color:#fff;font:600 14px Poppins,Arial,sans-serif;padding:10px 18px;border-radius:8px;box-shadow:0 6px 18px rgba(0,0,0,.25);border:0;cursor:pointer');
    b.onclick = () => { clearCaches(); window.location.reload(); };
    document.body.appendChild(b);
  };
  const isTv = () => !!document.querySelector('[role="dialog"][aria-label^="TV mode"]') || !!window.__LP_TV__ || /[?&]tv=/.test(window.location.search);
  const check = async () => {
    const tv = isTv();
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    let fresh = false;
    try {
      const r = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
      const j = r.ok ? await r.json() : null;
      if (j?.build) {
        if (!base) {
          base = j.build;
          // dev server: a deploy this browser has not seen yet — what it kept from the old code goes, and the screen
          // is drawn once more without it (dist builds do this at start: freshStart with the build id)
          if (!built) {
            let seen = null; try { seen = localStorage.getItem(DEPLOY); localStorage.setItem(DEPLOY, j.build); } catch { /* storage blocked */ }
            if (seen && seen !== j.build && clearCaches() > 0 && !isTv()) { window.location.reload(); return; }
          }
        } else fresh = j.build !== base;
        // 18-12-2026 (plant: "TV par sabko update karke refresh kar do"): a TV still never reloads for a new version by
        // itself — only when the admin's deploy changes "tvReload" in version.json (one reload, on purpose)
        if (tv && j.tvReload) {
          if (tvBase == null) tvBase = String(j.tvReload);
          else if (String(j.tvReload) !== tvBase) { clearCaches(); window.location.reload(); return; }
        }
      }
    } catch { /* offline for a moment, or no version file: try again next time */ }
    // 12-12-2026 (plant: "TV to bilkul reload nahi karni hai, dikkat ho jaati hai"): a TV screen never reloads by itself —
    // no reload for a new version and no 6-hour reload; it takes a new version only when someone refreshes it
    if (tv) return;
    if (!fresh) return;
    const idle = Date.now() - lastUse > 10 * 60 * 1000;
    // a new version: the numbers kept from the old one go first (they would show old targets until they expire)
    if (idle && !typing) { clearCaches(); window.location.reload(); } else bar();
  };
  check();   // the id of the code just loaded (dist: the TV refresh id too)
  setInterval(check, everyMs);
}
