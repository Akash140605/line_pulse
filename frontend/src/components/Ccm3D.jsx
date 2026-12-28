import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Search, RotateCcw, X, Ruler, Boxes } from 'lucide-react';
import { assemble, colourOf, SYSTEMS } from '../utils/sawm3d';
import { buildPart, tray } from '../utils/sawmGeo';
import { cmpPart, grpOf } from '../utils/ccm';
import { SRC, srcOf } from '../utils/ccmCmp';
import { groupOf } from '../utils/ccmAlt';
import { specSum, specRow } from '../utils/ccmSpec';
import CcmSpec from './CcmSpec';

/**
 * CCM → 3D machine (28-12-2026, plant: "BOM ke according ek 3D design do jis par click karne par details dikhe, alag tab se"): the machine from the
 * parts of a model's BOM. Click a part (or its name in the list) → its details; take the machine apart, look through the body, colour the parts
 * by source, commodity or difference. The picture is drawn only when something moves, so a small PC stays quiet.
 */
const NAVY = '#1F3864', COMP = '#7C2D12', RED = '#B91C1C', GREEN = '#15803D';
const nf = (v, d = 1) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: d });
const SRC_COL = { in: '#16a34a', loc: '#2563eb', imp: '#7c3aed', '': '#cbd5e1' };
const GRP_COL = { 'Plastic parts': '#2563eb', Motors: '#dc2626', Electricals: '#f59e0b', 'Mechanical / drive': '#0891b2', Glass: '#14b8a6', 'PCBA / electronics': '#a855f7', Packing: '#b98a56', Hardware: '#64748b', Other: '#94a3b8' };
const SEE = new Set(['tub', 'base', 'table', 'rear', 'panel', 'panelDeco', 'lidWash', 'lidSpin', 'sideWash', 'sideSpin', 'timerPlate']);
const btn = 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-fs-13 font-bold';
const START = [new THREE.Vector3(9.4, 11.5, 16.5), new THREE.Vector3(0.9, 4.9, 0)];

export default function Ccm3D({ D, R, partsById, matName, models, our, comp, edit, goParts }) {
  const withBom = models.filter((m) => D.boms[m.id]?.rows?.length); const [mid, setMid] = useState(''); const model = withBom.find((m) => m.id === mid) || withBom[0] || null;
  const rowsKey = model ? (D.boms[model.id].rows || []).map((r) => `${r.part}:${r.qty}:${partsById[r.part]?.name}`).join('|') : D.parts.filter((p) => !(p.ag && p.pri > 1)).map((p) => `${p.id}:${p.name}`).join('|');
  const A = useMemo(() => assemble(model ? D.boms[model.id].rows : D.parts.filter((p) => !(p.ag && p.pri > 1)).map((p) => ({ part: p.id, qty: p.qpa ?? 1 })), partsById), [rowsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState(null); const [ex, setEx] = useState(0); const [xray, setXray] = useState(false); const [lids, setLids] = useState(false); const [mode, setMode] = useState('real'); const [off, setOff] = useState(() => new Set(['pack'])); const [ghost, setGhost] = useState(true);
  const [q, setQ] = useState(''); const [hov, setHov] = useState(null); const [spec, setSpec] = useState(false); const [fail, setFail] = useState('');
  const box = useRef(null), W = useRef(null); const L = useRef({}); L.current = { setSel, setHov };
  // the scene, once
  useEffect(() => {
    const el = box.current; if (!el) return undefined; let gl;
    try { gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch (e) { setFail(String(e.message || e)); return undefined; }
    gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); el.appendChild(gl.domElement); gl.domElement.style.display = 'block'; gl.domElement.style.touchAction = 'none';
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, 0.1, 200), ctl = new OrbitControls(cam, gl.domElement);
    cam.position.copy(START[0]); ctl.target.copy(START[1]); ctl.minDistance = 2; ctl.maxDistance = 60; ctl.maxPolarAngle = Math.PI * 0.94; ctl.update();
    scene.add(new THREE.HemisphereLight('#ffffff', '#b8c4d2', 1.9)); const sun = new THREE.DirectionalLight('#ffffff', 2.1); sun.position.set(6, 14, 10); const back = new THREE.DirectionalLight('#dbe8ff', 0.8); back.position.set(-8, 6, -10); scene.add(sun, back);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(13, 64), new THREE.MeshStandardMaterial({ color: '#e6ecf3', roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.12; floor.raycast = () => {}; scene.add(floor);
    let raf = 0; const draw = () => { raf = 0; gl.render(scene, cam); }; const paint = () => { if (!raf) raf = requestAnimationFrame(draw); };
    const size = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; gl.setSize(w, h); cam.aspect = w / h; cam.fov = w < h ? 56 : 38; cam.updateProjectionMatrix(); paint(); }; const ro = new ResizeObserver(size); ro.observe(el); size();
    const root = new THREE.Group(); scene.add(root); ctl.addEventListener('change', paint);
    const ray = new THREE.Raycaster(), pt = new THREE.Vector2(); const hit = (e) => { const b = gl.domElement.getBoundingClientRect(); pt.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); ray.setFromCamera(pt, cam);
      const H = ray.intersectObjects(root.children.filter((o) => o.visible), true); const w = H.find((h) => !h.object.userData.see) || H[0]; let o = w?.object; while (o && !o.userData.pid) o = o.parent; return o?.userData.pid || null; };
    let d0 = null; const dn = (e) => { d0 = [e.clientX, e.clientY]; }; const upE = (e) => { if (d0 && Math.hypot(e.clientX - d0[0], e.clientY - d0[1]) < 6) L.current.setSel(hit(e)); d0 = null; };
    let last = 0; const mv = (e) => { if (d0 || e.pointerType === 'touch') return; const t = performance.now(); if (t - last < 60) return; last = t; const id = hit(e); const b = gl.domElement.getBoundingClientRect(); gl.domElement.style.cursor = id ? 'pointer' : 'grab'; L.current.setHov(id ? { id, x: e.clientX - b.left, y: e.clientY - b.top } : null); };
    const out = () => L.current.setHov(null); const c = gl.domElement; c.addEventListener('pointerdown', dn); c.addEventListener('pointerup', upE); c.addEventListener('pointermove', mv); c.addEventListener('pointerleave', out);
    W.current = { floor, gl, scene, cam, ctl, root, paint, parts: new Map(), anim: 0 };
    return () => { cancelAnimationFrame(raf); cancelAnimationFrame(W.current?.anim); ro.disconnect(); ctl.dispose(); scene.traverse((o) => { o.geometry?.dispose?.(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); }); gl.dispose(); gl.forceContextLoss?.(); c.remove(); W.current = null; };
  }, []);
  // the machine, when the BOM changes
  useEffect(() => {
    const w = W.current; if (!w) return; for (const o of [...w.root.children]) { w.root.remove(o); o.traverse((x) => { x.geometry?.dispose?.(); x.material?.dispose?.(); }); } w.parts.clear();
    for (const a of A) { const g = buildPart({ ...a, col: colourOf(a.p.name) }); g.userData.pid = a.p.id; const mats = []; g.traverse((o) => { if (o.material) { mats.push({ m: o.material, c: o.material.color.clone(), t: o.material.transparent, o: o.material.opacity, d: o.material.depthWrite }); } }); w.root.add(g); w.parts.set(a.p.id, { a, g, mats, home: g.position.clone() }); }
    const nT = A.filter((x) => x.slot != null).length; if (nT) { const t = tray(nT); t.userData.tray = true; w.root.add(t); }
    setSel((s) => (s && w.parts.has(s) ? s : null)); w.paint();
  }, [A, fail]);
  const colOf = (p) => { if (mode === 'src') return SRC_COL[srcOf(p)]; if (mode === 'grp') return GRP_COL[grpOf(p)] || '#94a3b8'; if (mode === 'diff') { const d = cmpPart(p, R, partsById).d; return d == null ? '#d5dbe3' : Math.abs(d) < 0.05 ? '#94a3b8' : d > 0 ? '#dc2626' : '#16a34a'; } if (mode === 'fill') { const s = specSum(p), m = cmpPart(p, R, partsById); const n = (m.ow > 0) + (m.cw > 0) + (s.o > 0) + (s.c > 0); return n >= 3 ? '#16a34a' : n ? '#f59e0b' : '#d5dbe3'; } return null; };
  // how it is shown
  useEffect(() => {
    const w = W.current; if (!w) return; const lone = sel && ghost;
    for (const [id, x] of w.parts) {
      const { a, g, mats, home } = x; g.visible = !off.has(a.sys) || id === sel; g.position.set(home.x + a.ex[0] * ex, home.y + (a.slot != null ? -5 : a.ex[1]) * ex, home.z + a.ex[2] * ex); if (g.userData.lid) g.rotation.x = lids ? -1.62 : 0;
      const col = colOf(a.p), me = id === sel, thin = !me && (lone ? 0.1 : xray && SEE.has(a.key) ? 0.16 : 1);
      g.traverse((o) => { o.userData.see = !me && (lone || (xray && SEE.has(a.key))); });
      for (const k of mats) { k.m.color.set(col || k.c); k.m.emissive?.set(me ? '#1d4ed8' : '#000000'); k.m.emissiveIntensity = me ? 0.45 : 0; const op = me ? Math.max(k.o, 0.75) : k.o * (thin || 1); k.m.opacity = op; const tr = op < 0.99; if (k.m.transparent !== tr) { k.m.transparent = tr; k.m.needsUpdate = true; } k.m.depthWrite = !tr && k.d; }
    }
    w.root.children.forEach((o) => { if (o.userData.tray) { o.visible = !off.has('hard') || !off.has('label'); o.position.y = -5 * ex; } }); w.floor.position.y = -0.12 - 5 * ex;   // the motors come down when it is taken apart: the floor goes with them
    w.paint();
  }, [A, sel, ex, xray, lids, mode, off, ghost, D, fail]); // eslint-disable-line react-hooks/exhaustive-deps
  const fly = (pos, tgt) => { const w = W.current; if (!w) return; cancelAnimationFrame(w.anim); const p0 = w.cam.position.clone(), t0 = w.ctl.target.clone(), s = performance.now(); const go = (t) => { const k = Math.min(1, (t - s) / 450), e = 1 - (1 - k) ** 3; w.cam.position.lerpVectors(p0, pos, e); w.ctl.target.lerpVectors(t0, tgt, e); w.ctl.update(); w.paint(); if (k < 1) w.anim = requestAnimationFrame(go); }; w.anim = requestAnimationFrame(go); };
  const look = (id) => { const x = W.current?.parts.get(id); if (!x) return; x.g.updateWorldMatrix(true, true); const b = new THREE.Box3().setFromObject(x.g), c = b.getCenter(new THREE.Vector3()), r = Math.max(1.1, b.getSize(new THREE.Vector3()).length() / 2); const back = ['rear', 'rearScrew', 'capacitor', 'conn', 'fuse', 'bagWire', 'wire', 'dv', 'oneway', 'drainPipe', 'drainSpring', 'drainBelt', 'backInlet', 'hoseLong', 'hoseShort', 'timerWash', 'timerSpin', 'progSel', 'drainSel', 'timerPlate', 'wsel', 'wselBase', 'pipeHolder', 'cord'].includes(x.a.key); const low = c.y < 2.6 && !back; const dir = new THREE.Vector3(0.55, low ? 0.25 : 0.55, back ? -1 : 1).normalize(); fly(c.clone().add(dir.multiplyScalar(Math.min(17, r * 3.6 + 2))), c); };
  const pick = (id) => { setSel(id); look(id); };
  const view = (x, y, z) => fly(new THREE.Vector3(x, y, z), START[1].clone());

  const cur = sel ? partsById[sel] : null, at = sel ? A.find((x) => x.p.id === sel) : null; const ql = q.trim().toLowerCase();
  const list = A.filter((x) => !ql || `${x.p.name} ${x.p.code}`.toLowerCase().includes(ql)); const cnt = {}; for (const x of A) cnt[x.sys] = (cnt[x.sys] || 0) + 1;
  const m = cur ? cmpPart(cur, R, partsById) : null, sm = cur ? specSum(cur) : null, alts = cur ? groupOf(D.parts, cur) : []; const legend = mode === 'src' ? [...Object.entries(SRC).map(([k, l]) => [l, SRC_COL[k]]), ['not written', SRC_COL['']]] : mode === 'grp' ? Object.entries(GRP_COL).filter(([k]) => A.some((x) => grpOf(x.p) === k)) : mode === 'diff' ? [[`${our} heavier`, '#dc2626'], [`${our} lighter`, '#16a34a'], ['weight not filled', '#d5dbe3']] : mode === 'fill' ? [['filled', '#16a34a'], ['partly', '#f59e0b'], ['nothing yet', '#d5dbe3']] : [];
  const Row = ({ l, a, b }) => <tr className="border-b border-slate-100"><td className="py-1 pr-2 text-slate-500">{l}</td><td className="px-1 py-1 font-bold" style={{ color: NAVY }}>{a || '—'}</td><td className="px-1 py-1 font-bold" style={{ color: COMP }}>{b || '—'}</td></tr>;
  const src = (s, f) => [SRC[s], f].filter(Boolean).join(' · ');
  const tog = (on, set, l, t) => <button type="button" aria-pressed={on} onClick={() => set(!on)} className={`${btn} h-8`} style={on ? { background: NAVY, color: '#fff', borderColor: NAVY } : { background: '#fff', color: '#334155', borderColor: '#CBD5E1' }} data-testid={t}>{l}</button>;
  if (!A.length) return <section className="rounded-xl border border-slate-200 bg-white p-6 text-center text-fs-14 text-slate-600">No model has a BOM yet. Import the SAP BOM of a model first: its parts stand here in 3D.</section>;
  return (
    <div className="flex flex-col gap-2" data-testid="ccm-3d">
      <section className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <Boxes size={18} style={{ color: NAVY }} />{withBom.length > 1 ? <select value={model?.id || ''} onChange={(e) => setMid(e.target.value)} className="h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-bold" aria-label="Model">{withBom.map((x) => <option key={x.id} value={x.id}>{x.model}</option>)}</select> : <b className="lp-nopill text-fs-14" style={{ color: NAVY }}>{model?.model || 'Parts list'}</b>}
        <span className="mr-1 text-fs-12 text-slate-500">{A.length} parts</span>
        <label className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-bold text-slate-700" style={{ height: 32 }}>Take apart<input type="range" min={0} max={1} step={0.02} value={ex} onChange={(e) => { const n = Number(e.target.value), w = W.current; if (w) { cancelAnimationFrame(w.anim); const k = (1 + n * 0.75) / (1 + ex * 0.75), up = (n - ex) * 1.1; w.cam.position.sub(w.ctl.target).multiplyScalar(k).add(w.ctl.target); w.cam.position.y += up; w.ctl.target.y += up; w.ctl.update(); } setEx(n); }} style={{ width: 130 }} data-testid="c3-explode" /></label>
        {tog(xray, setXray, 'See inside', 'c3-xray')}{tog(lids, setLids, 'Lids open', 'c3-lids')}{tog(ghost, setGhost, 'Fade others', 'c3-ghost')}
        <select value={mode} onChange={(e) => setMode(e.target.value)} className="h-8 rounded-md border border-slate-300 bg-white px-2 text-fs-13 font-bold text-slate-700" aria-label="Colour" data-testid="c3-mode"><option value="real">Real colours</option><option value="src">Colour: in-house / outsource / import</option><option value="grp">Colour: commodity</option><option value="diff">Colour: weight difference</option><option value="fill">Colour: what is filled</option></select>
        <span className="ml-auto flex gap-1">{[['Front', 0.9, 6.2, 21], ['Back', 0.9, 6.2, -21], ['Side', 21, 6, 0.5], ['Top', 0.9, 25, 1.5]].map(([l, x, y, z]) => <button key={l} type="button" onClick={() => view(x, y, z)} className={`${btn} h-8 border-slate-300 bg-white px-2 text-slate-700`}>{l}</button>)}<button type="button" onClick={() => { setEx(0); setXray(false); setLids(false); setMode('real'); setOff(new Set(['pack'])); setSel(null); fly(START[0].clone(), START[1].clone()); }} className={`${btn} h-8 border-slate-300 bg-white px-2 text-slate-700`} title="As at the start" data-testid="c3-reset"><RotateCcw size={14} /> Reset</button></span>
      </section>
      <div className="flex flex-wrap items-center gap-1.5">{Object.entries(SYSTEMS).filter(([k]) => cnt[k]).map(([k, l]) => { const on = !off.has(k); return <button key={k} type="button" aria-pressed={on} onClick={() => setOff((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })} className="h-8 rounded-md border px-2.5 text-fs-12 font-bold" style={on ? { background: '#E0EAF8', color: NAVY, borderColor: '#A9C1E3' } : { background: '#fff', color: '#94A3B8', borderColor: '#E2E8F0', textDecoration: 'line-through' }} data-testid={`c3-sys-${k}`}>{l} {cnt[k]}</button>; })}
        {legend.length > 0 && <span className="ml-2 flex flex-wrap gap-x-3 text-fs-12 text-slate-600">{legend.map(([l, c]) => <span key={l} className="inline-flex items-center gap-1"><span style={{ width: 11, height: 11, borderRadius: 3, background: c, display: 'inline-block' }} />{l}</span>)}</span>}</div>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 overflow-hidden rounded-xl border border-slate-200" style={{ flex: '3 1 560px', height: 'calc(100vh - 330px)', minHeight: 430, background: 'linear-gradient(180deg,#F8FBFF,#DDE7F2)' }}>
          <div ref={box} className="absolute inset-0" data-testid="c3-canvas" />
          {fail && <div className="absolute inset-0 grid place-items-center p-6 text-center text-fs-14 text-slate-700" data-testid="c3-fail"><span><b>This PC cannot draw 3D</b> (graphics acceleration is off in the browser). The parts are in the list beside it, with the same details.</span></div>}
          {hov && !fail && partsById[hov.id] && <div className="pointer-events-none absolute rounded-md px-2 py-1 text-fs-12 font-bold text-white shadow" style={{ left: Math.min(hov.x + 14, (box.current?.clientWidth || 600) - 240), top: hov.y + 14, background: 'rgba(15,23,42,.9)', maxWidth: 230 }}>{partsById[hov.id].name}</div>}
          <div className="pointer-events-none absolute bottom-2 left-3 text-fs-11 text-slate-500">Drag = turn · wheel / two fingers = zoom · right button = move · click = details. Shapes are only representative: SAP has no drawing or size.</div>
        </div>
        <aside className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white shadow-sm" style={{ flex: '1 1 320px', height: 'calc(100vh - 330px)', minHeight: 430 }}>
          {cur ? <div className="flex min-h-0 flex-col gap-2 overflow-y-auto p-3" data-testid="c3-details">
            <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><b className="lp-nopill block text-fs-16" style={{ color: NAVY }}>{cur.name}</b><span className="font-mono text-fs-12 text-slate-500">{cur.code || 'no code'}</span></div><button type="button" onClick={() => setSel(null)} aria-label="Close the details" className="text-slate-400 hover:text-slate-700" data-testid="c3-close"><X size={18} /></button></div>
            <div className="flex flex-wrap gap-1.5 text-fs-12 font-bold">{[SYSTEMS[at?.sys], grpOf(cur), cur.ag ? `Priority ${cur.pri} · strategy ${cur.strat || '1'}` : 'No alternate'].filter(Boolean).map((t) => <span key={t} className="rounded px-1.5 py-0.5" style={{ background: '#EEF4FC', color: NAVY }}>{t}</span>)}<span className="rounded px-1.5 py-0.5 text-white" style={{ background: SRC_COL[srcOf(cur)] }}>{src(srcOf(cur), cur.from) || 'source not written'}</span></div>
            <table className="w-full text-fs-13"><thead><tr className="text-left text-fs-12"><th /><th className="px-1" style={{ color: NAVY }}>{our}</th><th className="px-1" style={{ color: COMP }}>{comp}</th></tr></thead><tbody>
              <Row l="Material" a={matName[cur.mat]} b={cur.cMat} /><Row l="Source" a={src(srcOf(cur), cur.from)} b={src(cur.cSrc, cur.cFrom)} /><Row l="QPA" a={`${nf(at?.qty ?? m.oq, 3)}${/in (metres|grams|ml|kg)/.test(cur.note || '') ? ` ${/in (metres|grams|ml|kg)/.exec(cur.note)[1]}` : ''}`} b={m.cw || cur.cQpa ? nf(m.cq, 3) : ''} /><Row l="Weight a piece" a={m.ow ? `${nf(m.ow)} g` : ''} b={m.cw ? `${nf(m.cw)} g` : ''} /><Row l="Total" a={m.ot ? `${nf(m.ot)} g` : ''} b={m.ct ? `${nf(m.ct)} g` : ''} /><Row l="Remark" a={cur.spec} b={cur.cSpec} /></tbody></table>
            {m.d != null && <div className="rounded-lg px-2 py-1.5 text-fs-14 font-extrabold" style={{ background: m.d > 0 ? '#FEF2F2' : '#F0FDF4', color: m.d > 0 ? RED : GREEN }}>{m.d > 0 ? '+' : '−'}{nf(Math.abs(m.d))} g ({m.pct > 0 ? '+' : ''}{(m.pct * 100).toFixed(1)}%) {m.d > 0 ? 'heavier' : 'lighter'}</div>}
            <div><b className="text-fs-13" style={{ color: NAVY }}>Spec readings</b> <span className="text-fs-12 text-slate-500">{sm.o}/{sm.n} · {sm.c}/{sm.n}</span>
              {(cur.specs || []).filter((r) => r.o || r.c || r.s).map((r, i) => { const x = specRow(r); return <div key={i} className="flex justify-between gap-2 border-t border-slate-100 py-1 text-fs-12"><span className="text-slate-600">{r.n}{r.s ? ` (${r.s})` : ''}</span><span className="whitespace-nowrap font-bold"><span style={{ color: x.ok === false ? RED : NAVY }}>{r.o || '—'}</span> / <span style={{ color: x.cok === false ? RED : COMP }}>{r.c || '—'}</span> {r.u}</span></div>; })}</div>
            <button type="button" onClick={() => setSpec(true)} className={`${btn} justify-center border-transparent text-white`} style={{ background: NAVY }} data-testid="c3-spec"><Ruler size={14} /> Fill weight, source, readings</button>
            {alts.length > 0 && <div><b className="text-fs-13" style={{ color: NAVY }}>{alts.length} alternate{alts.length > 1 ? 's' : ''}</b>{alts.map((a) => <div key={a.id} className="border-t border-slate-100 py-1 text-fs-12"><b>{a.pri}</b> · {a.name} <span className="font-mono text-slate-500">{a.code}</span> <span style={{ color: SRC_COL[srcOf(a)] }} className="font-bold">{SRC[srcOf(a)]}</span></div>)}</div>}
            <button type="button" onClick={() => goParts?.(cur)} className="self-start text-fs-12 font-bold underline" style={{ color: NAVY }}>Show it in Parts</button>
          </div> : <>
            <div className="border-b border-slate-100 p-2"><div className="relative"><Search size={14} className="absolute left-2 top-2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a part" className="h-8 w-full rounded-md border border-slate-300 pl-7 pr-2 text-fs-13" data-testid="c3-q" /></div><div className="mt-1 text-fs-12 text-slate-500">Click a part in the machine or here.</div></div>
            <div className="min-h-0 flex-1 overflow-y-auto p-1" data-testid="c3-list">{Object.entries(SYSTEMS).map(([k, l]) => { const g = list.filter((x) => x.sys === k); return g.length ? <div key={k}><div className="px-2 pt-2 text-fs-12 font-bold text-slate-500">{l}</div>{g.map((x) => <button key={x.p.id} type="button" onClick={() => pick(x.p.id)} className="block w-full truncate rounded px-2 py-1 text-left text-fs-13 font-semibold text-slate-700 hover:bg-sky-50" title={`${x.p.name} · ${x.p.code}`}>{x.p.name}</button>)}</div> : null; })}{!list.length && <div className="p-3 text-fs-13 text-slate-500">No part with this name.</div>}</div></>}
        </aside>
      </div>
      {spec && cur && <CcmSpec part={cur} our={our} comp={comp} pos="" onClose={() => setSpec(false)} onPrev={null} onNext={null} onChange={(fn) => edit((x) => { const p = x.parts.find((y) => y.id === cur.id); if (p) fn(p); })} />}
    </div>);
}
