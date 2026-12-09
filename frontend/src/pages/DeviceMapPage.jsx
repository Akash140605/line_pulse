import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MonitorSmartphone, Pencil, Save, X, Plus, Trash2, MapPin, RefreshCw, Globe, LayoutGrid, LocateFixed } from 'lucide-react';
import { api } from '../api';
import GeoMap from '../components/GeoMap';
import { shareGeo, geoPossible, geoWhyNot } from '../utils/geoShare';

/**
 * PC & IP map (09-12-2026, plant: "admin mein ek do — jis location par IP hai uska map aaye aur blink kare agar active
 * hai"). Every PC that uses Dixon MES is known by its IP (backend lib/seen.php: at most one note a minute an IP, from any
 * logged-in request; older ones from the activity log). The admin places each IP on the plant map and names it; a PC seen
 * in the last 2½ minutes blinks green, in the last 30 minutes shows amber, else grey. Admin only (api/devices.php).
 */
const ACTIVE = 150, RECENT = 1800;   // seconds
const DEFAULT_ZONES = [
  { id: 'c8', name: 'C8 plant · Line 1 & 2', x: 2, y: 4, w: 46, h: 54, color: '#1F3864' },
  { id: 'c3', name: 'C3 plant · Line 3', x: 51, y: 4, w: 23, h: 54, color: '#0F766E' },
  { id: 'c2', name: 'C2 plant · Line 4', x: 76, y: 4, w: 22, h: 54, color: '#7C3AED' },
  { id: 'off', name: 'Office', x: 2, y: 63, w: 46, h: 33, color: '#B45309' },
  { id: 'srv', name: 'Server / IT room', x: 51, y: 63, w: 47, h: 33, color: '#475569' },
];
// 09-12-2026 (plant: "current latitude longitude ke according"): the real map starts at SIIDCUL Industrial Area, Selaqui,
// Dehradun (Plots C-8, C-3, C-2) — an approximate point found from the address; the admin sets the exact centre once
// (Edit map → pan the satellite picture to the plant → "Set centre here" → Save)
const DEFAULT_GEO = { lat: 30.3698, lon: 77.8614, zoom: 17, style: 'sat' };
const card = 'rounded-xl border border-slate-200 bg-white shadow-sm';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-fs-13 font-bold disabled:opacity-50';
const stateOf = (s) => (!s ? 'off' : s.ago <= ACTIVE ? 'active' : s.ago <= RECENT ? 'recent' : 'off');
const COL = { active: '#16A34A', recent: '#D97706', off: '#94A3B8' };
const agoText = (a) => (a == null ? '—' : a < 90 ? 'now' : a < 3600 ? `${Math.round(a / 60)} min ago` : a < 86400 ? `${Math.round(a / 3600)} h ago` : `${Math.round(a / 86400)} days ago`);
const osOf = (ua) => (/Windows NT 6\.1/.test(ua) ? 'Windows 7' : /Windows NT 10/.test(ua) ? 'Windows 10/11' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone / iPad' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '');
const browserOf = (ua) => { const m = /(Edg|Chrome|Firefox|Safari)\/(\d+)/.exec(ua || ''); return m ? `${m[1] === 'Edg' ? 'Edge' : m[1]} ${m[2]}` : ''; };

export default function DeviceMapPage() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(false);
  const [map, setMap] = useState(null);        // { places, zones } on the screen
  const [placing, setPlacing] = useState(null); // an IP waiting for a click on the map
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState('all');
  const [mode, setMode] = useState('geo');          // 'geo' = the real map (latitude / longitude) · 'layout' = the drawn plant
  const [gv, setGv] = useState(null);               // the real map's view (centre, zoom, look)
  const [placingArea, setPlacingArea] = useState(null);
  const [geoMsg, setGeoMsg] = useState('');
  const box = useRef(null);
  const drag = useRef(null);
  const load = useCallback(() => api.devices().then((j) => { setData(j); setErr(''); setMap((m) => (m && edit ? m : { places: { ...(j.map?.places || {}) }, zones: j.map?.zones?.length ? j.map.zones : DEFAULT_ZONES, ...(j.map?.geo ? { geo: j.map.geo } : {}) })); }).catch((e) => setErr(e.message || 'Could not read')), [edit]);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 20000); return () => clearInterval(t); }, [load]);
  useEffect(() => { if (data && !gv) setGv({ ...DEFAULT_GEO, ...(data.map?.geo || {}) }); }, [data, gv]);

  const seen = data?.seen || [];
  const byIp = useMemo(() => new Map(seen.map((s) => [s.ip, s])), [seen]);
  const ips = useMemo(() => [...new Set([...seen.map((s) => s.ip), ...Object.keys(map?.places || {})])], [seen, map]);
  const counts = useMemo(() => { const c = { active: 0, recent: 0, off: 0 }; for (const ip of ips) c[stateOf(byIp.get(ip))]++; return c; }, [ips, byIp]);
  const nameOf = (ip) => map?.places?.[ip]?.name || '';
  const pos = (e) => { const r = box.current.getBoundingClientRect(); return { x: Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)), y: Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100)) }; };
  const setPlace = (ip, patch) => setMap((m) => ({ ...m, places: { ...m.places, [ip]: { ...(m.places[ip] || {}), ...patch } } }));
  const onMapClick = (e) => { if (!edit || !placing) return; setPlace(placing, pos(e)); setPlacing(null); };
  const onGeoPick = (lat, lon) => {
    if (!edit) return;
    if (placing) { setPlace(placing, { lat, lon }); setPlacing(null); }
    else if (placingArea != null) { setMap((m) => ({ ...m, zones: m.zones.map((z) => (z.id === placingArea ? { ...z, lat, lon } : z)) })); setPlacingArea(null); }
  };
  const onGeoDrag = (id, lat, lon) => {
    if (id.startsWith('pc:')) setPlace(id.slice(3), { lat, lon });
    else if (id.startsWith('area:')) setMap((m) => ({ ...m, zones: m.zones.map((z) => (z.id === id.slice(5) ? { ...z, lat, lon } : z)) }));
  };
  const onMove = (e) => { if (!drag.current) return; setPlace(drag.current, pos(e)); };
  const save = async () => {
    setBusy(true); setMsg('');
    try { const j = await api.saveDevices(map); setMap({ places: { ...(j.map?.places || {}) }, zones: j.map?.zones || [], ...(j.map?.geo ? { geo: j.map.geo } : {}) }); setEdit(false); setPlacing(null); setPlacingArea(null); setMsg('Map saved'); load(); } catch (x) { setMsg(`Not saved: ${x.message || x}`); }
    setBusy(false);
  };
  const shownIps = ips.filter((ip) => f === 'all' || stateOf(byIp.get(ip)) === f);

  if (err) return <p className="rounded-lg bg-red-50 p-3 font-semibold text-red-800">{err}</p>;
  if (!data || !map) return <p className="p-4 text-slate-600">Reading the PCs…</p>;
  const placed = shownIps.filter((ip) => map.places[ip]?.x != null);
  const unplaced = ips.filter((ip) => (mode === 'geo' ? map.places[ip]?.lat == null : map.places[ip]?.x == null));

  return (
    <div className="flex flex-col gap-3" data-testid="ipmap">
      <style>{`
        @keyframes ipBlink{0%,100%{opacity:1}50%{opacity:.25}}
        @keyframes ipPing{0%{transform:scale(1);opacity:.7}100%{transform:scale(2.8);opacity:0}}
        .ip-on{animation:ipBlink 1s ease-in-out infinite}
        .ip-ping{animation:ipPing 1.4s ease-out infinite}
        @media (prefers-reduced-motion: reduce){.ip-on,.ip-ping{animation:none}}
      `}</style>
      <section className={`${card} flex flex-wrap items-center gap-2 p-3`}>
        <h2 className="mr-2 flex items-center gap-2 text-fs-18 font-extrabold text-[#1F3864]"><MonitorSmartphone size={18} aria-hidden /> PC &amp; IP map</h2>
        {[['all', `All ${ips.length}`, 'bg-slate-700'], ['active', `Active now ${counts.active}`, 'bg-emerald-600'], ['recent', `Last 30 min ${counts.recent}`, 'bg-amber-600'], ['off', `Not active ${counts.off}`, 'bg-slate-400']].map(([k, l, c]) => (
          <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)} className={`h-8 rounded-md px-3 text-fs-13 font-bold ${f === k ? `${c} text-white` : 'border border-slate-300 bg-white text-slate-700'}`}>{l}</button>
        ))}
        <span className="ml-auto flex gap-2">
          <span className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Map type">
            <button type="button" aria-pressed={mode === 'geo'} onClick={() => setMode('geo')} className={`inline-flex h-9 items-center gap-1 px-3 text-fs-13 font-bold ${mode === 'geo' ? 'bg-[#1F3864] text-white' : 'bg-white text-slate-700'}`} data-testid="ipmap-mode-geo"><Globe size={14} aria-hidden /> Real map</button>
            <button type="button" aria-pressed={mode === 'layout'} onClick={() => setMode('layout')} className={`inline-flex h-9 items-center gap-1 border-l border-slate-300 px-3 text-fs-13 font-bold ${mode === 'layout' ? 'bg-[#1F3864] text-white' : 'bg-white text-slate-700'}`} data-testid="ipmap-mode-layout"><LayoutGrid size={14} aria-hidden /> Plant layout</button>
          </span>
          <button type="button" className={`${btn} border-slate-300 bg-white text-slate-700`} onClick={load}><RefreshCw size={14} aria-hidden /> Refresh</button>
          {!edit ? <button type="button" className={`${btn} border-[#1F3864] bg-[#1F3864] text-white`} onClick={() => setEdit(true)}><Pencil size={14} aria-hidden /> Edit map</button>
            : <>
              <button type="button" className={`${btn} border-slate-300 bg-white text-slate-700`} onClick={() => { setEdit(false); setPlacing(null); setMap({ places: { ...(data.map?.places || {}) }, zones: data.map?.zones?.length ? data.map.zones : DEFAULT_ZONES, ...(data.map?.geo ? { geo: data.map.geo } : {}) }); setPlacingArea(null); }}><X size={14} aria-hidden /> Cancel</button>
              <button type="button" className={`${btn} border-emerald-700 bg-emerald-700 text-white`} disabled={busy} onClick={save}><Save size={14} aria-hidden /> Save map</button>
            </>}
        </span>
      </section>
      {msg && <p role="status" className="rounded-md bg-slate-100 px-3 py-2 text-fs-13 font-semibold text-slate-700">{msg}</p>}
      {edit && <p className="rounded-md bg-sky-50 px-3 py-2 text-fs-13 text-sky-900">{placing ? <>Click on the map where <b>{nameOf(placing) || placing}</b> is.</> : placingArea != null ? <>Click on the map where <b>{map.zones.find((z) => z.id === placingArea)?.name}</b> is.</> : mode === 'geo' ? 'Pan the satellite picture to the plant (drag, mouse wheel to zoom) → "Set centre here" · "Place" a PC or "Pin" an area, then click on the map · drag a pin to move it.' : 'Drag a PC on the map to move it · "Place" a PC from the list, then click on the map · name the PCs and the areas on the right.'}</p>}

      <div className="grid items-start gap-3 xl:grid-cols-[1fr_520px]">
        {mode === 'geo' && gv ? (
        <section className={`${card} flex flex-col gap-2 p-3`} aria-label="Real map">
          <div className="flex flex-wrap items-center gap-2 text-fs-12">
            <span className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Map look">
              {[['sat', 'Satellite'], ['street', 'Streets']].map(([k, l]) => <button key={k} type="button" aria-pressed={gv.style === k} onClick={() => { setGv({ ...gv, style: k }); if (edit) setMap((m) => ({ ...m, geo: { ...(m.geo || gv), style: k } })); }} className={`h-7 px-2.5 font-bold ${gv.style === k ? 'bg-slate-700 text-white' : 'bg-white text-slate-700'}`}>{l}</button>)}
            </span>
            <button type="button" className="h-7 rounded-md border border-slate-300 bg-white px-2.5 font-bold text-slate-700" onClick={() => setGv({ ...DEFAULT_GEO, ...(map.geo || {}), style: gv.style })}>Back to the plant</button>
            {edit && <button type="button" data-testid="geo-set-centre" className="h-7 rounded-md border border-emerald-700 bg-emerald-50 px-2.5 font-bold text-emerald-800" onClick={() => setMap((m) => ({ ...m, geo: { lat: +gv.lat.toFixed(6), lon: +gv.lon.toFixed(6), zoom: gv.zoom, style: gv.style } }))}>Set centre here</button>}
            <button type="button" className="inline-flex h-7 items-center gap-1 rounded-md border border-sky-400 bg-white px-2.5 font-bold text-sky-800" title={geoPossible() ? "Send this PC's location (the browser asks first)" : geoWhyNot()}
              onClick={() => { setGeoMsg('Finding this PC…'); shareGeo().then((r) => { setGeoMsg(r.ok ? `This PC: ${r.lat.toFixed(5)}, ${r.lon.toFixed(5)} (±${Math.round(r.acc)} m) — sent` : r.why); if (r.ok) { setGv((v) => ({ ...v, lat: r.lat, lon: r.lon })); load(); } }); }}><LocateFixed size={13} aria-hidden /> This PC's location</button>
            {geoMsg && <span className="text-slate-600" role="status">{geoMsg}</span>}
            <span className="ml-auto text-slate-500">{map.geo ? `Plant centre ${map.geo.lat.toFixed(5)}, ${map.geo.lon.toFixed(5)}` : 'Plant centre not set yet (approximate: SIIDCUL Selaqui)'}</span>
          </div>
          <GeoMap view={gv} onView={setGv} edit={edit} picking={edit && (!!placing || placingArea != null)} onPick={onGeoPick} onDragPin={edit ? onGeoDrag : null}
            pins={[
              ...map.zones.filter((z) => z.lat != null).map((z) => ({ id: `area:${z.id}`, kind: 'area', lat: z.lat, lon: z.lon, color: z.color, label: z.name })),
              ...shownIps.filter((ip) => map.places[ip]?.lat != null).map((ip) => { const s = byIp.get(ip), st = stateOf(s); return { id: `pc:${ip}`, kind: 'pc', lat: map.places[ip].lat, lon: map.places[ip].lon, color: COL[st], blink: st === 'active', state: st, label: nameOf(ip) || ip, sub: `${nameOf(ip) ? ip : ''}${s ? ` · ${s.display || s.user}` : ''}`, title: `${nameOf(ip) || 'PC'} · ${ip}\n${s ? `Last: ${agoText(s.ago)}` : 'Not seen yet'}` }; }),
              ...shownIps.filter((ip) => byIp.get(ip)?.geo?.lat != null).map((ip) => { const s = byIp.get(ip), g = s.geo, st = stateOf(s); return { id: `br:${ip}`, kind: 'browser', lat: g.lat, lon: g.lon, ring: g.acc || 0, color: st === 'off' ? '#7C3AED' : COL[st], blink: st === 'active', state: st, label: `${nameOf(ip) || g.user || ip}`, sub: `browser · ±${g.acc ?? '?'} m · ${g.at?.slice(5, 16) || ''}`, title: `Sent by the browser of ${ip} (${g.user}) at ${g.at}\naccuracy ±${g.acc ?? '?'} m` }; }),
            ]} />
          <div className="flex flex-wrap gap-3 text-fs-12 font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1"><span className="ip-on inline-block h-3 w-3 rounded-full" style={{ background: COL.active }} />Active now — blinks</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-full" style={{ background: COL.recent }} />Last 30 min</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-full" style={{ background: COL.off }} />Not active</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: '#7C3AED', transform: 'rotate(45deg)' }} />Place the PC's browser sent (dashed ring = its accuracy)</span>
            <span className="ml-auto">Updated every 20 s · {data.now}</span>
          </div>
          <p className="text-fs-11 text-slate-500">A browser gives its location only on the https link or on the server PC (localhost), after the user allows it ("This PC's location", or the pin button beside the login name at the top). Plant PCs on http://192.168… cannot send it: place them by hand (Edit map → Place). An office PC without GPS is located from Wi-Fi / network — often 50 m to a few km off.</p>
        </section>
        ) : (
        <section className={`${card} p-3`}>
          <div ref={box} role="img" aria-label="Plant map of the PCs" data-testid="ipmap-map" onClick={onMapClick} onPointerMove={onMove} onPointerUp={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}
            className={`relative w-full overflow-hidden rounded-lg border border-slate-300 ${placing ? 'cursor-crosshair' : ''}`}
            style={{ aspectRatio: '16 / 9', background: 'linear-gradient(#F8FAFC,#EEF2F7)', backgroundImage: 'linear-gradient(rgba(148,163,184,.18) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.18) 1px, transparent 1px)', backgroundSize: '4% 7.1%' }}>
            {map.zones.map((z) => (
              <div key={z.id} className="absolute rounded-md border-2" style={{ left: `${z.x}%`, top: `${z.y}%`, width: `${z.w}%`, height: `${z.h}%`, borderColor: z.color, background: `${z.color}0F` }}>
                <span className="absolute left-2 top-1 rounded px-1.5 text-fs-12 font-extrabold text-white" style={{ background: z.color }}>{z.name}</span>
              </div>
            ))}
            {placed.map((ip) => {
              const p = map.places[ip], s = byIp.get(ip), st = stateOf(s);
              const tip = [`${nameOf(ip) || 'PC'} · ${ip}`, s ? `Last: ${agoText(s.ago)} (${s.at})` : 'Not seen yet', s ? `Login: ${(s.users || [s.user]).join(', ')}` : '', s ? [osOf(s.ua), browserOf(s.ua)].filter(Boolean).join(' · ') : '', s?.remote ? 'Over the remote link' : ''].filter(Boolean).join('\n');
              return (
                <div key={ip} className="absolute -translate-x-1/2 -translate-y-1/2 select-none" style={{ left: `${p.x}%`, top: `${p.y}%`, touchAction: 'none' }} title={tip} data-testid={`ipmap-pin-${ip}`} data-state={st}
                  onPointerDown={(e) => { if (!edit) return; e.stopPropagation(); drag.current = ip; e.currentTarget.setPointerCapture?.(e.pointerId); }}>
                  <div className={`relative mx-auto h-4 w-4 ${edit ? 'cursor-move' : ''}`}>
                    {st === 'active' && <span className="ip-ping absolute inset-0 rounded-full" style={{ background: COL.active }} aria-hidden />}
                    <span className={`absolute inset-0 rounded-full border-2 border-white shadow ${st === 'active' ? 'ip-on' : ''}`} style={{ background: COL[st] }} />
                  </div>
                  <div className="mt-0.5 whitespace-nowrap rounded bg-white/90 px-1 text-center text-fs-11 font-bold leading-tight text-slate-800 shadow-sm">
                    {nameOf(ip) || ip}<div className="font-mono text-[10px] font-semibold text-slate-500">{nameOf(ip) ? ip : ''}{s ? ` · ${s.display || s.user}` : ''}</div>
                  </div>
                </div>
              );
            })}
            {!placed.length && <p className="absolute inset-x-0 top-1/2 text-center text-fs-14 font-semibold text-slate-500">{edit ? 'Place the PCs from the list on the right.' : 'No PC on the map yet — Edit map, then place the PCs.'}</p>}
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-fs-12 font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1"><span className="ip-on inline-block h-3 w-3 rounded-full" style={{ background: COL.active }} />Active now (seen in the last 2½ min) — blinks</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-full" style={{ background: COL.recent }} />Last 30 min</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-full" style={{ background: COL.off }} />Not active</span>
            <span className="ml-auto">Updated every 20 s · {data.now}</span>
          </div>
        </section>
        )}

        <section className={`${card} flex flex-col gap-2 p-3`} aria-label="PCs">
          <h3 className="text-fs-15 font-extrabold text-slate-800">PCs {unplaced.length ? <span className="text-fs-12 font-bold text-amber-700">· {unplaced.length} not on the map</span> : null}</h3>
          <div className="flex max-h-[60vh] flex-col gap-1.5 overflow-auto">
            {[...unplaced, ...ips.filter((ip) => !unplaced.includes(ip))].filter((ip) => shownIps.includes(ip)).map((ip) => {
              const s = byIp.get(ip), st = stateOf(s);
              return (
                <div key={ip} className={`rounded-lg border px-2 py-1.5 ${placing === ip ? 'border-sky-500 bg-sky-50' : 'border-slate-200'}`} data-testid={`ipmap-row-${ip}`}>
                  <div className="flex items-center gap-2">
                    <span className={`inline-block h-3 w-3 shrink-0 rounded-full ${st === 'active' ? 'ip-on' : ''}`} style={{ background: COL[st] }} aria-label={st} />
                    {edit ? <input className="h-7 min-w-0 flex-1 rounded border border-slate-300 px-1.5 text-fs-13 font-bold" placeholder="Name (e.g. Rework L3)" value={map.places[ip]?.name || ''} onChange={(e) => setPlace(ip, { name: e.target.value })} aria-label={`Name of ${ip}`} />
                      : <b className="min-w-0 flex-1 truncate text-fs-13">{nameOf(ip) || <span className="text-slate-400">no name</span>}</b>}
                    <span className="font-mono text-fs-12 text-slate-600">{ip}</span>
                    {edit && <button type="button" onClick={() => { setPlacingArea(null); setPlacing(placing === ip ? null : ip); }} className="inline-flex items-center gap-0.5 rounded border border-sky-300 px-1.5 text-fs-11 font-bold text-sky-800"><MapPin size={11} aria-hidden />{(mode === 'geo' ? map.places[ip]?.lat != null : map.places[ip]?.x != null) ? 'Move' : 'Place'}</button>}
                  </div>
                  <div className="pl-5 text-fs-11 text-slate-500">{s ? <>{agoText(s.ago)} · {(s.users || [s.user]).join(', ')}{s.role ? ` (${s.role})` : ''} · {[osOf(s.ua), browserOf(s.ua)].filter(Boolean).join(' · ')}{s.remote ? ' · remote' : ''}{s.fromLog ? ' · from the activity log' : ''}{s.geo?.lat != null ? ` · 📍 browser ±${s.geo.acc ?? '?'} m` : ''}</> : 'not seen yet'}</div>
                </div>
              );
            })}
            {!ips.length && <p className="text-fs-13 text-slate-500">No PC has used Dixon MES since this page came.</p>}
          </div>
          {edit && (
            <div className="mt-2 flex flex-col gap-1.5 border-t border-slate-200 pt-2" aria-label="Areas">
              <b className="text-fs-13 text-slate-800">Areas of the map (x, y, width, height in %)</b>
              {map.zones.map((z, i) => (
                <div key={z.id} className="flex flex-wrap items-center gap-1">
                  <input className="h-7 w-36 rounded border border-slate-300 px-1 text-fs-12 font-bold" value={z.name} onChange={(e) => setMap((m) => ({ ...m, zones: m.zones.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) }))} aria-label={`Area ${i + 1} name`} />
                  {['x', 'y', 'w', 'h'].map((k) => <input key={k} type="number" min="0" max="100" className="h-7 w-12 rounded border border-slate-300 px-1 text-right text-fs-12" value={z[k]} onChange={(e) => setMap((m) => ({ ...m, zones: m.zones.map((y, j) => (j === i ? { ...y, [k]: Number(e.target.value) } : y)) }))} aria-label={`Area ${i + 1} ${k}`} />)}
                  <input type="color" className="h-7 w-8 rounded border border-slate-300" value={z.color} onChange={(e) => setMap((m) => ({ ...m, zones: m.zones.map((y, j) => (j === i ? { ...y, color: e.target.value } : y)) }))} aria-label={`Area ${i + 1} colour`} />
                  {mode === 'geo' && <button type="button" onClick={() => { setPlacing(null); setPlacingArea(placingArea === z.id ? null : z.id); }} className={`inline-flex items-center gap-0.5 rounded border px-1.5 text-fs-11 font-bold ${placingArea === z.id ? 'border-sky-600 bg-sky-100 text-sky-900' : 'border-sky-300 text-sky-800'}`}><MapPin size={11} aria-hidden />{z.lat != null ? 'Move pin' : 'Pin'}</button>}
                  <button type="button" onClick={() => setMap((m) => ({ ...m, zones: m.zones.filter((_, j) => j !== i) }))} className="rounded p-1 text-red-700 hover:bg-red-50" aria-label={`Remove area ${z.name}`}><Trash2 size={13} /></button>
                </div>
              ))}
              <button type="button" className="self-start text-fs-12 font-bold text-blue-700 hover:underline" onClick={() => setMap((m) => ({ ...m, zones: [...m.zones, { id: `z${Date.now().toString(36)}`, name: 'New area', x: 10, y: 10, w: 20, h: 20, color: '#1F3864' }] }))}><Plus size={12} className="inline" aria-hidden /> Add area</button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
