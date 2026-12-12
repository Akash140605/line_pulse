/* Dixon Line Pulse — the installed app (12-12-2026). Nothing is kept on the phone: every page and every number comes
 * fresh from the server (the dashboard must never show old figures). Without a network the app shows a short note. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
const OFFLINE = '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Line Pulse</title>'
  + '<body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#0F2554;color:#fff;font-family:system-ui,sans-serif;text-align:center">'
  + '<div><div style="font-size:34px;font-weight:900;letter-spacing:.06em">DIXON</div><p style="font-size:17px;font-weight:700">No connection to the plant server</p>'
  + '<p style="color:#BAE6FD">Check Wi-Fi / mobile data and try again.</p><button onclick="location.reload()" style="margin-top:8px;padding:12px 22px;border:0;border-radius:10px;background:#2563EB;color:#fff;font-size:16px;font-weight:700">Try again</button></div>';
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;          // data, scripts, pictures: straight from the network as before
  e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
