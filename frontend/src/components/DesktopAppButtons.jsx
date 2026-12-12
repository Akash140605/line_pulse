import React, { useState } from 'react';
import { Monitor, Wifi, Globe } from 'lucide-react';
import { appUrl, isLan, downloadDesktopApp } from '../utils/desktopApp';

/*
 * Desktop app (Windows), two kinds (12-12-2026): "Plant LAN" opens the plant address (http://192.168…, plant network only),
 * "Internet link" opens the secure tunnel link (anywhere). Each downloads a small .cmd: run it once → a Line Pulse icon on
 * the desktop that opens the dashboard in its own window. link: the secure (https) address of this server, if known.
 */
export default function DesktopAppButtons({ link = null, compact = false }) {
  const [done, setDone] = useState('');
  const here = appUrl(typeof window !== 'undefined' ? window.location.href : '');
  const lan = here && isLan(here) ? here : null;
  const net = here && !isLan(here) && here.startsWith('https://') ? here : appUrl(link);
  const go = (u, name, k) => { try { downloadDesktopApp(u, name); setDone(k); } catch { setDone('bad'); } };
  const btn = 'inline-flex h-10 items-center justify-center gap-2 rounded-lg px-3 text-fs-13 font-bold text-white disabled:opacity-50';
  return (
    <div className={`flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 ${compact ? 'p-2.5' : 'p-3'}`} data-testid="desktop-app">
      <b className="flex items-center gap-1.5 text-fs-14 text-[#1F3864]"><Monitor size={16} aria-hidden /> Desktop app (Windows PC)</b>
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" disabled={!lan} onClick={() => go(lan, 'Line Pulse', 'lan')} className={`${btn} bg-[#1F3864] hover:opacity-80`} data-testid="desktop-lan"
          title={lan ? lan : 'Open Dixon MES from the plant network (192.168…) to get this one'}>
          <Wifi size={16} aria-hidden /> Plant LAN
        </button>
        <button type="button" disabled={!net} onClick={() => go(net, 'Line Pulse (Internet)', 'net')} className={`${btn} bg-emerald-700 hover:bg-emerald-800`} data-testid="desktop-net"
          title={net || 'No secure link right now (Remote access / tunnel is off)'}>
          <Globe size={16} aria-hidden /> Internet link
        </button>
      </div>
      <p className="text-fs-12 text-slate-600">
        <b>Plant LAN</b>: works on the plant network only. <b>Internet link</b>: works anywhere (the quick-tunnel address changes when the tunnel restarts — then download it again).
      </p>
      {done && done !== 'bad' && <p role="status" className="rounded-lg bg-emerald-50 px-2.5 py-2 text-fs-12 text-emerald-900">
        Downloaded <b>{done === 'lan' ? 'Line Pulse.cmd' : 'Line Pulse (Internet).cmd'}</b>. Open it once (if Windows asks: <b>More info → Run anyway</b>; the browser may ask <b>Keep</b>) —
        a <b>Line Pulse</b> icon comes on the desktop and the dashboard opens in its own window.</p>}
      {done === 'bad' && <p role="alert" className="text-fs-12 font-semibold text-red-700">This address cannot be used for the desktop app.</p>}
    </div>
  );
}
