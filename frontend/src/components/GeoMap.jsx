import React, { useEffect, useRef, useState } from 'react';
import { Plus, Minus, Crosshair } from 'lucide-react';

/**
 * 09-12-2026 (plant: "current longitude latitude ke according bana do"): a real map (OpenStreetMap streets or Esri
 * satellite tiles) for the PC & IP map — no map library: the tiles are plain pictures placed by the Web Mercator maths.
 * Pins sit at their latitude / longitude; a place sent by a PC's browser is drawn with its accuracy circle. The tiles come
 * from the internet on the PC that opens the page (no internet → grey background, the pins still show).
 *   view = { lat, lon, zoom, style: 'sat' | 'street' }   onView(view) when panned / zoomed
 *   pins = [{ id, lat, lon, color, label, sub, blink, ring (meters), kind: 'pc' | 'area' | 'browser', title }]
 *   onPick(lat, lon) → a click on the map (edit: place something)   onDragPin(id, lat, lon) (edit: move a pin)
 */
const TS = 256;
const ws = (z) => TS * 2 ** z;
const toPx = (lat, lon, z) => {
  const s = Math.sin((Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180);
  return { x: ((lon + 180) / 360) * ws(z), y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * ws(z) };
};
const toLL = (x, y, z) => ({ lon: (x / ws(z)) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / ws(z)))) * 180) / Math.PI });
export const metersPerPx = (lat, z) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
const TILE = {
  street: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
  sat: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
};
const CREDIT = { street: '© OpenStreetMap contributors', sat: 'Imagery © Esri, Maxar, Earthstar Geographics' };

export default function GeoMap({ view, onView, pins = [], edit = false, picking = false, onPick, onDragPin, height = 520 }) {
  const box = useRef(null);
  const [size, setSize] = useState({ w: 900, h: height });
  const pan = useRef(null), pinDrag = useRef(null), moved = useRef(false);
  const z = Math.round(view.zoom || 17);
  useEffect(() => {
    const el = box.current; if (!el) return undefined;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 900, h: el.clientHeight || height }));
    ro.observe(el); setSize({ w: el.clientWidth || 900, h: el.clientHeight || height });
    return () => ro.disconnect();
  }, [height]);
  const c = toPx(view.lat, view.lon, z);
  const left = c.x - size.w / 2, top = c.y - size.h / 2;
  const n = 2 ** z;
  const tiles = [];
  for (let tx = Math.floor(left / TS); tx <= Math.floor((left + size.w) / TS); tx++) {
    for (let ty = Math.floor(top / TS); ty <= Math.floor((top + size.h) / TS); ty++) {
      if (ty < 0 || ty >= n) continue;
      const wx = ((tx % n) + n) % n;
      tiles.push(<img key={`${tx}|${ty}`} src={TILE[view.style === 'street' ? 'street' : 'sat'](z, wx, ty)} alt="" draggable={false} loading="lazy" referrerPolicy="no-referrer"
        className="pointer-events-none absolute max-w-none select-none" style={{ left: tx * TS - left, top: ty * TS - top, width: TS, height: TS }} onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />);
    }
  }
  const at = (e) => { const r = box.current.getBoundingClientRect(); return toLL(left + (e.clientX - r.left), top + (e.clientY - r.top), z); };
  const zoomTo = (nz) => onView({ ...view, zoom: Math.max(3, Math.min(19, nz)) });
  useEffect(() => {   // the mouse wheel zooms the map, not the page
    const el = box.current; if (!el) return undefined;
    const h = (e) => { e.preventDefault(); onView({ ...view, zoom: Math.max(3, Math.min(19, z + (e.deltaY < 0 ? 1 : -1))) }); };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, [view, z, onView]);
  const mpp = metersPerPx(view.lat, z);
  return (
    <div ref={box} data-testid="geomap" className={`relative w-full select-none overflow-hidden rounded-lg border border-slate-300 bg-[#DDE3EA] ${picking ? 'cursor-crosshair' : 'cursor-grab'}`} style={{ height, touchAction: 'none' }}
      onPointerDown={(e) => { if (pinDrag.current) return; pan.current = { x: e.clientX, y: e.clientY, c }; moved.current = false; e.currentTarget.setPointerCapture?.(e.pointerId); }}
      onPointerMove={(e) => {
        if (pinDrag.current) { const ll = at(e); onDragPin?.(pinDrag.current, ll.lat, ll.lon); return; }
        if (!pan.current) return;
        const dx = e.clientX - pan.current.x, dy = e.clientY - pan.current.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) moved.current = true;
        if (moved.current) { const ll = toLL(pan.current.c.x - dx, pan.current.c.y - dy, z); onView({ ...view, lat: ll.lat, lon: ll.lon }); }
      }}
      onPointerUp={(e) => { const wasPan = pan.current && moved.current; pan.current = null; if (pinDrag.current) { pinDrag.current = null; return; } if (!wasPan && picking) { const ll = at(e); onPick?.(ll.lat, ll.lon); } }}
      onDoubleClick={() => zoomTo(z + 1)}>
      {tiles}
      {pins.filter((p) => p.ring > 0).map((p) => {
        const q = toPx(p.lat, p.lon, z), r = Math.max(6, p.ring / mpp);
        return <span key={`r${p.id}`} className="pointer-events-none absolute rounded-full border-2 border-dashed" style={{ left: q.x - left - r, top: q.y - top - r, width: r * 2, height: r * 2, borderColor: p.color, background: `${p.color}22` }} aria-hidden />;
      })}
      {pins.map((p) => {
        const q = toPx(p.lat, p.lon, z), x = q.x - left, y = q.y - top;
        if (x < -200 || y < -60 || x > size.w + 200 || y > size.h + 60) return null;
        const area = p.kind === 'area';
        return (
          <div key={p.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: x, top: y, zIndex: area ? 1 : 2 }} title={p.title || p.label} data-testid={`geo-pin-${p.id}`} data-state={p.state || ''}
            onPointerDown={(e) => { if (!edit || !onDragPin || p.kind === 'browser') return; e.stopPropagation(); pinDrag.current = p.id; box.current.setPointerCapture?.(e.pointerId); }}>
            {area ? (
              <span className="block whitespace-nowrap rounded px-1.5 py-0.5 text-fs-12 font-extrabold text-white shadow" style={{ background: p.color, cursor: edit ? 'move' : 'default' }}>{p.label}</span>
            ) : (
              <>
                <div className={`relative mx-auto h-4 w-4 ${edit && p.kind === 'pc' ? 'cursor-move' : ''}`}>
                  {p.blink && <span className="ip-ping absolute inset-0 rounded-full" style={{ background: p.color }} aria-hidden />}
                  <span className={`absolute inset-0 ${p.kind === 'browser' ? 'rounded-sm' : 'rounded-full'} border-2 border-white shadow ${p.blink ? 'ip-on' : ''}`} style={{ background: p.color, transform: p.kind === 'browser' ? 'rotate(45deg)' : undefined }} />
                </div>
                <div className="mt-0.5 whitespace-nowrap rounded bg-white/90 px-1 text-center text-fs-11 font-bold leading-tight text-slate-800 shadow-sm">
                  {p.label}{p.sub ? <div className="font-mono text-[10px] font-semibold text-slate-500">{p.sub}</div> : null}
                </div>
              </>
            )}
          </div>
        );
      })}
      <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded-md border border-slate-300 bg-white shadow" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        <button type="button" aria-label="Zoom in" className="grid h-8 w-8 place-items-center hover:bg-slate-100" onClick={() => zoomTo(z + 1)}><Plus size={15} /></button>
        <button type="button" aria-label="Zoom out" className="grid h-8 w-8 place-items-center border-t border-slate-200 hover:bg-slate-100" onClick={() => zoomTo(z - 1)}><Minus size={15} /></button>
      </div>
      <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-slate-500" aria-hidden><Crosshair size={18} /></span>
      <div className="pointer-events-none absolute bottom-0 right-0 rounded-tl bg-white/80 px-1.5 text-[10px] text-slate-700">{CREDIT[view.style === 'street' ? 'street' : 'sat']} · zoom {z} · {view.lat.toFixed(5)}, {view.lon.toFixed(5)}</div>
    </div>
  );
}
