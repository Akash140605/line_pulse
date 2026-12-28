/**
 * The shapes of a semi-automatic washing machine (T9B9, twin tub), one group a part, drawn from simple solids. Representative, not from a
 * drawing: 1 unit is about 10 cm, x left → right (wash tub left, spin right), y up, z front (+) → back (−).
 */
import * as THREE from 'three';

const W = -1.45, S = 2.15;   // the axes of the wash and the spin side
const PA = -0.341;           // the slope of the panel face
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide, ...o });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const a = new THREE.Mesh(g, m); a.position.set(x, y, z); return a; };
const box = (w, h, d, m, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);
const cyl = (r, h, m, x, y, z, r2 = r, seg = 32, open = false) => mesh(new THREE.CylinderGeometry(r2, r, h, seg, 1, open), m, x, y, z);
const tor = (r, t, m, x, y, z) => { const a = mesh(new THREE.TorusGeometry(r, t, 12, 48), m, x, y, z); a.rotation.x = Math.PI / 2; return a; };
const rr = (w, d, r, P = THREE.Shape) => { const s = new P(), x = w / 2, y = d / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s; };
/** a flat shape made h high, standing on y */
const up = (shape, h, m, x, y, z) => { const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 10 }); g.rotateX(-Math.PI / 2); return mesh(g, m, x, y, z); };
const shell = (w, d, h, r, t, m, x, y, z) => { const s = rr(w, d, r); s.holes.push(rr(w - 2 * t, d - 2 * t, Math.max(0.05, r - t), THREE.Path)); return up(s, h, m, x, y, z); };
const hole = (x, z, r) => { const p = new THREE.Path(); p.absarc(x, -z, r, 0, Math.PI * 2, true); return p; };
const rhole = (x, z, w, d, r) => { const p = rr(w, d, r, THREE.Path); return new THREE.Path(p.getPoints(8).map((q) => new THREE.Vector2(q.x + x, q.y - z))); };
const tube = (pts, r, m, closed = false, seg = 80) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'catmullrom', 0.3), seg, r, 8, closed), m);
const helix = (r, h, turns, t, m, x, y, z) => { const p = []; for (let i = 0; i <= turns * 14; i += 1) { const a = (i / 14) * Math.PI * 2; p.push(V(Math.cos(a) * r, (i / (turns * 14)) * h, Math.sin(a) * r)); } const a = tube(p, t, m, false, turns * 16); a.position.set(x, y, z); return a; };
/** the way of a belt round two pulleys: the hull of both circles */
const hull = (a, ra, b, rb) => { const P = []; for (let i = 0; i < 40; i += 1) { const t = (i / 40) * Math.PI * 2; P.push([a[0] + Math.cos(t) * ra, a[1] + Math.sin(t) * ra], [b[0] + Math.cos(t) * rb, b[1] + Math.sin(t) * rb]); } P.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]); const half = (L) => { const h = []; for (const p of L) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; }; return [...half(P), ...half([...P].reverse())]; };
const bolt = (m, x, y, z, l = 0.35, r = 0.05, head = 1.9) => { const g = new THREE.Group(); g.add(cyl(r, l, m, 0, -l / 2, 0, r, 10), cyl(r * head, r * 1.2, m, 0, r * 0.5, 0, r * head, 12)); g.position.set(x, y, z); return g; };
const face = (o, x, off = 0, up0 = 0) => { o.position.set(x, 9.52 + up0 * 0.94 + off * 0.334, -1.475 - up0 * 0.334 + off * 0.942); o.rotation.x = PA; return o; };   // on the panel, "off" out of its face
const noHit = (o) => { o.raycast = () => {}; return o; };
const KX = [-2.6, -1.3, 0, 1.3, 2.6];
const SPOTS = [[2.9, 7.2, 0.9, 0.9], [2.9, 5.6, 0.8, 1.3], [-3.1, 7.4, 0.7, 0.7], [-2.2, 7.4, 0.7, 0.5], [-1.2, 7.4, 0.8, 0.5], [-0.2, 7.4, 0.6, 0.6], [0.8, 7.4, 0.7, 0.45], [-3.1, 6.5, 0.6, 0.45], [-2.2, 6.5, 0.7, 0.35], [-1.2, 6.5, 0.6, 0.6], [-0.2, 6.5, 0.7, 0.4], [0.8, 6.5, 0.6, 0.5], [1.7, 6.5, 0.6, 0.4]];

/** one part → THREE.Group in its place. a = { key, i, n, qty, slot, col (colour of its name or null) } */
export function buildPart(a) {
  const g = new THREE.Group(); const c = (d) => a.col || d; const steel = (o) => M('#aab2bd', { metalness: 0.75, roughness: 0.32, ...o }), rub = () => M('#23262b', { roughness: 0.9 }), zinc = () => M('#c9cdd3', { metalness: 0.8, roughness: 0.3 });
  const add = (...x) => { g.add(...x); return g; }; const at = (x, y, z) => { g.position.set(x, y, z); return g; };
  switch (a.key) {
    /* body */
    case 'base': { const m = M(c('#7a1f33')); add(shell(7.9, 4.7, 2.55, 0.55, 0.14, m, 0, 0.1, 0)); for (const x of [-3.4, 3.4]) for (const z of [-1.8, 1.8]) add(cyl(0.28, 0.22, M('#23262b'), x, 0.02, z, 0.22, 16)); return g; }
    case 'tub': { const m = M(c('#eef1f4')); const deck = rr(7.6, 4.4, 0.5); deck.holes.push(rhole(W, 0, 4.2, 3.8, 0.6), hole(S, 0, 1.6));
      return add(shell(7.8, 4.6, 5.55, 0.5, 0.1, m, 0, 2.65, 0), shell(4.4, 4.0, 4.8, 0.65, 0.09, m, W, 3.3, 0), up(rr(4.3, 3.9, 0.6), 0.1, m, W, 3.25, 0), cyl(1.62, 5, m, S, 5.6, 0, 1.62, 48, true), cyl(1.62, 0.1, m, S, 3.1, 0, 1.62, 48), up(deck, 0.1, m, 0, 8.1, 0)); }
    case 'table': { const s = rr(8, 4.8, 0.55); s.holes.push(rhole(W, 0.35, 4.1, 3.1, 0.45), hole(S, 0.35, 1.42)); const m = M(c('#7a1f33')); return add(up(s, 0.45, m, 0, 8.25, 0), shell(8, 4.8, 0.3, 0.55, 0.12, m, 0, 8, 0)); }
    case 'rear': { const m = M(c('#eef1f4')); add(box(6.8, 5.4, 0.07, m, 0, 4.6, -2.4)); for (let k = 0; k < 6; k += 1) add(box(5.4, 0.07, 0.05, M('#cfd6de'), 0, 2.6 + k * 0.3, -2.46)); return g; }
    case 'lidWash': case 'lidSpin': { const spin = a.key === 'lidSpin', w = spin ? 3 : 4.15; const s = rr(w, 3.15, 0.3); const m = M(c('#7a1f33')); g.userData.lid = true; at(spin ? S : W, 8.78, -1.2); const f = up(s, 0.1, m, 0, 0, 1.6); const win = up(rr(w - 0.9, 2.1, 0.25), 0.03, M('#2b2f36', { transparent: true, opacity: 0.55 }), 0, 0.1, 1.6); return add(f, win, box(w * 0.4, 0.1, 0.16, m, 0, 0.12, 3.05)); }
    case 'sideWash': case 'sideSpin': { const spin = a.key === 'sideSpin', w = spin ? 3 : 4.15; const m = M(c('#eef1f4')); g.userData.lid = true; at(spin ? S : W, 8.78, -1.2); return add(box(0.14, 0.16, 3.0, m, -w / 2 + 0.05, 0.08, 1.6), box(0.14, 0.16, 3.0, m, w / 2 - 0.05, 0.08, 1.6)); }
    case 'lidSpring': return add(helix(0.09, 0.8, 7, 0.022, steel(), 3.72, 8.72, -1.25));
    case 'stopper': return add(box(0.35, 0.3, 0.3, M(c('#7a1f33')), 0.63, 8.86, 1.75), cyl(0.1, 0.25, rub(), 0.63, 8.6, 1.75));
    case 'clasp': return add(tor(0.2, 0.06, M(c('#e7e2cf')), 0.63, 8.78, -1.05));
    /* controls */
    case 'panel': { const s = new THREE.Shape(); [[2.35, 8.7], [2.35, 10.3], [1.75, 10.3], [1.2, 8.7]].forEach(([x, y], k) => (k ? s.lineTo(x, y) : s.moveTo(x, y))); const e = new THREE.ExtrudeGeometry(s, { depth: 7.8, bevelEnabled: false }); e.rotateY(Math.PI / 2); return add(mesh(e, M(c('#eef1f4')), -3.9, 0, 0)); }
    case 'panelDeco': return add(face(box(7, 1.15, 0.07, M(c('#7a1f33'))), 0, 0.05));
    case 'knob': { const x = a.n > 1 ? -2.6 + (5.2 * a.i) / (a.n - 1) : 0; const k = new THREE.Group(); const m = M(c('#7a1f33')); const b = cyl(0.36, 0.3, m, 0, 0, 0, 0.3); b.rotation.x = Math.PI / 2; k.add(b, box(0.08, 0.5, 0.12, M('#eef1f4'), 0, 0, 0.18)); return add(face(k, x, 0.25)); }
    case 'timerPlate': return add(face(box(3.4, 0.9, 0.06, M(c('#dfe4ea'))), 1.2, -0.16));
    case 'timerWash': case 'timerSpin': { const x = a.key === 'timerWash' ? KX[2] : KX[4]; const k = new THREE.Group(); k.add(box(0.75, 0.75, 0.42, M('#d9d3c2'), 0, 0, 0), box(0.6, 0.6, 0.12, steel(), 0, 0, 0.24)); const s = cyl(0.06, 0.5, steel(), 0, 0, 0.45, 0.06, 12); s.rotation.x = Math.PI / 2; k.add(s); return add(face(k, x, -0.48)); }
    case 'progSel': case 'drainSel': { const k = new THREE.Group(); k.add(box(0.6, 0.55, 0.34, M(a.key === 'progSel' ? '#3b4a5e' : '#5b6470'), 0, 0, 0)); for (const x of [-0.18, 0, 0.18]) k.add(box(0.06, 0.2, 0.03, zinc(), x, -0.34, -0.05)); return add(face(k, a.key === 'progSel' ? KX[1] : KX[0], -0.45)); }
    case 'switcher': return add(box(0.42, 0.26, 0.5, M('#2b2f36'), 3.35, 8.95, -1.62), box(0.3, 0.04, 0.4, zinc(), 3.35, 9.12, -1.55));
    case 'switcherCover': return add(shell(0.6, 0.7, 0.4, 0.08, 0.04, M(c('#8b95a1')), 3.35, 8.86, -1.62));
    /* water */
    case 'wselBase': return add(face(box(0.8, 0.8, 0.2, M(c('#dfe4ea'))), KX[3], -0.35)); case 'wsel': { const b = cyl(0.26, 0.3, M(c('#9fb4c9')), 0, 0, 0, 0.26, 20); b.rotation.x = Math.PI / 2; const k = new THREE.Group(); k.add(b, cyl(0.09, 0.6, M('#9fb4c9'), 0, -0.4, 0)); return add(face(k, KX[3], -0.62)); }
    case 'pipeHolder': return add(box(0.3, 0.2, 0.3, M(c('#dfe4ea')), 0.6, 9.9, -2.15)); case 'backInlet': { const n1 = cyl(0.17, 0.5, M(c('#eef1f4')), -2.6, 9.75, -2.62, 0.17, 20); n1.rotation.x = Math.PI / 2; return add(box(0.7, 0.6, 0.16, M(c('#eef1f4')), -2.6, 9.75, -2.42), n1); }
    case 'hoseShort': return add(tube([V(-2.6, 9.75, -2.3), V(-1.4, 10, -2.15), V(0.4, 9.95, -2.1), V(1.3, 9.5, -1.95)], 0.09, M('#c7d3df')));
    case 'hoseLong': return add(tube([V(-2.6, 9.75, -2.85), V(-3, 9.3, -3.4), V(-4.4, 6.5, -3.3), V(-5, 3, -2.9), V(-5.1, 0.4, -2.2), V(-4.8, 0.15, -0.6)], 0.13, M('#8fa3b8')), cyl(0.22, 0.3, M('#3d6fb4'), -4.8, 0.15, -0.55));
    case 'channel': return add(box(0.5, 0.3, 2.3, M(c('#7a1f33')), 0.63, 8.84, 0.2), box(0.9, 0.22, 0.5, M(c('#7a1f33')), 0.35, 8.8, 0.9)); case 'channelCover': return add(box(0.56, 0.06, 2.4, M(c('#dfe4ea')), 0.63, 9.03, 0.2));
    case 'detBox': return add(shell(0.95, 0.75, 0.6, 0.12, 0.05, M(c('#7a1f33')), -3.05, 7.4, 1.35), up(rr(0.9, 0.7, 0.1), 0.05, M(c('#7a1f33')), -3.05, 7.38, 1.35));
    case 'filterFrame': { const b = shell(2.6, 1.15, 0.09, 0.12, 0.12, M(c('#dfe4ea'))); b.rotation.z = Math.PI / 2; b.position.set(0.66, 5.9, 0.95); return add(b); } case 'filterCover': return add(box(0.07, 2.4, 1, M(c('#7a1f33')), 0.36, 5.9, 0.95), ...[-0.8, -0.4, 0, 0.4, 0.8].map((y) => box(0.05, 0.1, 0.7, M('#2b2f36'), 0.33, 5.9 + y, 0.95)));
    case 'magic': return add(box(0.06, 1.7, 0.85, M(c('#c7d3df')), 0.5, 5.9, 0.95), box(0.06, 1.7, 0.85, M(c('#c7d3df')), 0.58, 5.9, 0.95)); case 'mesh': return add(box(0.03, 1.5, 0.7, M('#5f7fa3', { wireframe: true }), 0.44, 5.9, 0.95), box(0.02, 1.5, 0.7, M('#a9c3de', { transparent: true, opacity: 0.6 }), 0.44, 5.9, 0.95));
    case 'level': return add(box(0.07, 3, 0.65, M(c('#dfe4ea')), 0.55, 6, -0.9), ...[0, 1, 2, 3].map((k) => box(0.02, 0.05, 0.4, M('#1f4e8c'), 0.5, 5 + k * 0.6, -0.9)));
    case 'dv': return add(cyl(0.38, 0.7, M('#dfe4ea'), 0.95, 2.35, -1.25), cyl(0.2, 0.5, M('#c7d3df'), 0.95, 2.9, -1.25), box(0.9, 0.3, 0.3, M('#dfe4ea'), 0.55, 2.2, -1.25)); case 'oneway': return add(cyl(0.24, 0.35, rub(), 1.75, 2.45, -1.35, 0.18, 20));
    case 'drainPipe': return add(tube([V(0.1, 2.2, -1.25), V(-1.2, 1.7, -1.8), V(-3, 1.2, -1.9), V(-4.2, 0.9, -1.7), V(-5, 0.35, -0.2), V(-5.2, 0.2, 1.4)], 0.2, M('#6f7b88'))); case 'drainSpring': return add(...[helix(0.15, 1.3, 9, 0.02, steel(), 0, 0, 0)].map((o) => { o.rotation.z = Math.PI / 2; o.position.set(-1.4, 1.62, -1.86); return o; }));
    case 'drainBelt': return add(tube([V(-2.6, 9.2, -1.95), V(-2.3, 8.3, -2.2), V(-0.6, 5.4, -2.22), V(0.95, 3.2, -1.5)], 0.035, M('#1f4e8c')));
    /* wash drive */
    case 'pulsator': { const m = M(c('#eef1f4')); add(cyl(1.35, 0.12, m, W, 3.5, 0, 1.3, 48)); for (let k = 0; k < 5; k += 1) { const t = (k / 5) * Math.PI * 2; const b = box(1, 0.32, 0.16, m, W + Math.cos(t) * 0.72, 3.68, Math.sin(t) * 0.72); b.rotation.y = -t; add(b); } return g; }
    case 'pulCap': return add(mesh(new THREE.SphereGeometry(0.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M(c('#7a1f33')), W, 3.72, 0)); case 'pulGasket': return add(tor(0.24, 0.05, rub(), W, 3.4, 0)); case 'pulScrew': return add(bolt(steel(), W, 3.95, 0, 0.4, 0.06));
    case 'gear': return add(cyl(0.62, 0.75, steel(), W, 2.35, 0, 0.55), cyl(0.3, 0.5, steel(), W, 2.95, 0), cyl(0.08, 0.6, zinc(), W, 3.3, 0), cyl(0.95, 0.14, M('#59626e', { metalness: 0.5 }), W, 1.35, 0, 0.95, 40), cyl(0.1, 0.9, zinc(), W, 1.7, 0), box(1.9, 0.08, 0.4, zinc(), W, 2.6, 0));
    case 'motorWash': return add(cyl(0.66, 0.85, M('#4b5563', { metalness: 0.5, roughness: 0.4 }), 0.35, 2.05, 0.95), cyl(0.5, 0.2, steel(), 0.35, 2.55, 0.95), cyl(0.5, 0.15, steel(), 0.35, 1.58, 0.95), cyl(0.07, 0.4, zinc(), 0.35, 1.4, 0.95), box(1.7, 0.07, 0.3, zinc(), 0.35, 2.3, 0.95));
    case 'motorPulley': return add(cyl(0.27, 0.16, zinc(), 0.35, 1.35, 0.95, 0.27, 24)); case 'belt': return add(tube(hull([W, 0], 0.98, [0.35, 0.95], 0.3).map(([x, z]) => V(x, 1.35, z)), 0.055, rub(), true, 160));
    /* spin drive */
    case 'motorSpin': return add(cyl(0.64, 0.85, M('#4b5563', { metalness: 0.5, roughness: 0.4 }), S, 1.15, 0), cyl(0.48, 0.18, steel(), S, 1.66, 0), cyl(0.48, 0.14, steel(), S, 0.68, 0), cyl(0.07, 0.35, zinc(), S, 1.85, 0));
    case 'spring': for (let k = 0; k < 3; k += 1) { const t = (k / 3) * Math.PI * 2 + 0.5; add(helix(0.13, 0.5, 5, 0.03, steel(), S + Math.cos(t) * 0.85, 0.2, Math.sin(t) * 0.85)); } return g;
    case 'motorBolt': case 'motorNut': for (let k = 0; k < 3; k += 1) { const t = (k / 3) * Math.PI * 2 + 0.5; const x = S + Math.cos(t) * 0.85, z = Math.sin(t) * 0.85; add(a.key === 'motorBolt' ? bolt(zinc(), x, 0.95, z, 0.4, 0.05) : cyl(0.12, 0.1, zinc(), x, 0.12, z, 0.12, 6)); } return g;
    case 'shaft': return add(cyl(0.1, 1.5, zinc(), S, 2.65, 0, 0.1, 16), cyl(0.2, 0.3, steel(), S, 1.95, 0, 0.2, 20)); case 'brakePlate': return add(cyl(0.72, 0.06, zinc(), S, 2.12, 0, 0.72, 40), box(0.3, 0.12, 0.3, zinc(), S + 0.75, 2.12, 0)); case 'brakeBelt': { const b = mesh(new THREE.TorusGeometry(0.42, 0.045, 8, 40, Math.PI * 1.5), M('#7c5c3b'), S, 2.25, 0); b.rotation.x = Math.PI / 2; return add(b, tube([V(S + 0.42, 2.25, 0), V(3.3, 4.5, -1.7), V(3.4, 8.6, -1.6)], 0.025, M('#7c5c3b'))); }
    case 'bellow': return add(...[0, 1, 2, 3].map((k) => tor(0.42 - k * 0.07, 0.06, rub(), S, 2.72 + k * 0.1, 0))); case 'seal': return add(tor(0.3, 0.05, M('#5b2f2f', { roughness: 0.9 }), S, 3.2, 0)); case 'holder': return add(cyl(1.05, 0.12, M(c('#eef1f4')), S, 3.42, 0, 1.15, 40), cyl(0.28, 0.3, M(c('#eef1f4')), S, 3.5, 0));
    case 'spinTub': { const m = M(c('#eef1f4')); add(cyl(1.12, 3.8, m, S, 5.55, 0, 1.24, 48, true), cyl(1.12, 0.06, m, S, 3.67, 0, 1.12, 40)); const q = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 6, 6), M('#5b6470'), 168); const o = new THREE.Object3D(); let k = 0; for (let y = 0; y < 7; y += 1) for (let t = 0; t < 24; t += 1) { const w = ((t + (y % 2) / 2) / 24) * Math.PI * 2, r = 1.14 + (y / 6) * 0.1; o.position.set(S + Math.cos(w) * r, 4.1 + y * 0.48, Math.sin(w) * r); o.updateMatrix(); q.setMatrixAt(k, o.matrix); k += 1; } q.computeBoundingSphere(); return add(q); }
    case 'balU': return add(tor(1.2, 0.14, M(c('#eef1f4')), S, 7.5, 0)); case 'balL': return add(tor(1.05, 0.13, M(c('#eef1f4')), S, 3.75, 0)); case 'tubScrew': for (let k = 0; k < Math.min(12, a.qty || 8); k += 1) { const t = (k / Math.min(12, a.qty || 8)) * Math.PI * 2; add(bolt(zinc(), S + Math.cos(t) * 1.2, 7.72, Math.sin(t) * 1.2, 0.18, 0.035)); } return g;
    case 'safety': { const m = M(c('#dfe4ea')); add(tor(0.95, 0.05, m, S, 7.78, 0)); for (let k = 0; k < 6; k += 1) { const b = box(1.9, 0.04, 0.06, m, S, 7.78, 0); b.rotation.y = (k / 6) * Math.PI; add(b); } return g; }
    case 'airRing': { const s = new THREE.Shape(); s.absarc(0, 0, 1.55, 0, Math.PI * 2, false); s.holes.push(hole(0, 0, 1.12)); return add(up(s, 0.1, M(c('#eef1f4')), S, 7.95, 0)); } case 'midCover': return add(cyl(1.08, 0.07, M(c('#cfe0ee')), S, 8.12, 0, 1.08, 40), cyl(0.16, 0.1, M('#9fb4c9'), S, 8.2, 0));
    /* electricals */
    case 'capacitor': return add(cyl(0.24, 0.75, M('#e9ecef'), -0.5, 0.75, -1.45, 0.24, 24), cyl(0.24, 0.06, M('#2b2f36'), -0.5, 1.15, -1.45, 0.24, 24), box(0.5, 0.06, 0.2, zinc(), -0.5, 0.6, -1.45)); case 'fuse': return add(...(() => { const b = cyl(0.07, 0.35, M('#dff0ff', { transparent: true, opacity: 0.75 }), 0.75, 0.6, -1.6, 0.07, 14); b.rotation.z = Math.PI / 2; return [b, cyl(0.085, 0.08, zinc(), 0.56, 0.6, -1.6), cyl(0.085, 0.08, zinc(), 0.94, 0.6, -1.6)]; })());
    case 'conn': for (let k = 0; k < Math.min(10, a.qty || 6); k += 1) add(box(0.12, 0.1, 0.2, M('#f0f0ea'), 0.1 + (k % 5) * 0.17, 0.95 + Math.floor(k / 5) * 0.16, -1.75)); return g; case 'bagWire': return add(box(1.15, 0.7, 0.5, M('#bfe3ff', { transparent: true, opacity: 0.22 }), 0.45, 1.02, -1.75));
    case 'wire': return add(...[['#d62828', 0], ['#1f4e8c', 0.07], ['#f2c14e', 0.14], ['#2b2f36', 0.21]].map(([k, d]) => tube([V(0.3 + d, 1.05, -1.8), V(1.6 + d, 1.4, -2.05), V(3.2, 3 + d, -2.1 + d * 0.3), V(3.4 - d, 7, -2.1), V(2.6 - d, 9.3, -2.05)], 0.028, M(k)))); case 'cord': return add(tube([V(2.6, 1.1, -2.1), V(3.4, 1, -2.8), V(4.8, 0.3, -2.6), V(5.3, 0.12, -1), V(4.9, 0.12, 0.8)], 0.075, M('#2b2f36')), box(0.35, 0.3, 0.5, M('#2b2f36'), 4.9, 0.16, 1.05), ...[-0.08, 0.08].map((x) => { const b = cyl(0.03, 0.3, zinc(), 4.9 + x, 0.16, 1.42, 0.03, 10); b.rotation.x = Math.PI / 2; return b; }));
    /* hardware on the machine */
    case 'rearScrew': { const P = []; for (let k = 0; k < 4; k += 1) P.push([-3.2 + k * 2.13, 7.1], [-3.2 + k * 2.13, 2.1]); P.push([-3.2, 3.8], [3.2, 3.8], [-3.2, 5.5], [3.2, 5.5]); for (const [x, y] of P) { const b = bolt(zinc(), x, y, -2.48, 0.16, 0.035); b.rotation.x = -Math.PI / 2; add(b); } return g; } case 'tableScrew': return add(bolt(steel(), 0.63, 8.82, 1.35, 0.3, 0.05));
    /* labels */
    case 'sticker': { const s = SPOTS[a.i % SPOTS.length]; const m = M(['#f4f7fb', '#fff3c4', '#dff5e3', '#e3ecff'][a.i % 4]); return add(box(s[2], s[3], 0.02, m, s[0], s[1], 2.33), box(s[2] * 0.7, 0.05, 0.022, M('#1f4e8c'), s[0], s[1] + s[3] * 0.18, 2.333), box(s[2] * 0.5, 0.04, 0.022, M('#8b95a1'), s[0], s[1] - s[3] * 0.1, 2.333)); }
    /* packing */
    case 'carton': { const m = M('#b98a56'); const w = 9.2, h = 12, d = 6; for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) add(box(0.16, h, 0.16, m, x, h / 2 - 0.7, z)); for (const y of [-0.7, h - 0.7]) { for (const z of [-d / 2, d / 2]) add(box(w, 0.16, 0.16, m, 0, y, z)); for (const x of [-w / 2, w / 2]) add(box(0.16, 0.16, d, m, x, y, 0)); } return add(noHit(box(w, h, d, M('#c99b67', { transparent: true, opacity: 0.12, depthWrite: false }), 0, h / 2 - 0.7, 0))); }
    case 'boxSticker': return add(box(1.7, 2.3, 0.03, M('#fdfdfd'), 2.6, 6, 3.06), box(1.2, 0.08, 0.035, M('#2b2f36'), 2.6, 6.6, 3.07)); case 'strap': return add(...[-2.4, 2.4].map((x) => { const b = shell(12.1, 6.1, 0.18, 0.05, 0.05, M('#e7c93b')); b.rotation.z = Math.PI / 2; b.position.set(x, 5.3, 0); return b; }));
    case 'epsB': return add(up(rr(8.6, 5.4, 0.3), 0.35, M('#f7f9fb', { roughness: 0.95 }), 0, -0.55, 0), shell(8.6, 5.4, 0.9, 0.3, 0.3, M('#f7f9fb', { roughness: 0.95 }), 0, -0.2, 0)); case 'epsT': return add(shell(8.6, 5.4, 1.2, 0.3, 0.3, M('#f7f9fb', { roughness: 0.95 }), 0, 9.6, 0), up(rr(8.6, 5.4, 0.3), 0.3, M('#f7f9fb', { roughness: 0.95 }), 0, 10.6, 0)); case 'epsS': return add(cyl(0.95, 0.7, M('#f7f9fb', { roughness: 0.95 }), S, 8.6, 0, 1.05, 32));
    case 'polyPack': return add(noHit(box(8.7, 11.2, 5.5, M('#bfe3ff', { transparent: true, opacity: 0.1, depthWrite: false }), 0, 5, 0)), ...[-4.35, 4.35].map((x) => box(0.05, 11.2, 0.05, M('#8ec5ea'), x, 5, 2.75))); case 'polyLid': return add(box(a.i % 2 ? 3 : 4.2, 0.04, 3.2, M('#bfe3ff', { transparent: true, opacity: 0.35 }), a.i % 2 ? S : W, 9.05, 0.4));
    default: {   // on the tray: loose hardware, tapes, glue, papers, and a part with no place of its own
      const k = a.slot || 0; at(6.4 + (k % 4) * 0.95, 0.1, -2.6 + Math.floor(k / 4) * 0.95);
      if (a.key === 'screw') { const q = Math.min(4, Math.max(1, Math.round(a.qty || 1))); for (let j = 0; j < q; j += 1) { const b = bolt(zinc(), -0.25 + (j % 2) * 0.45, 0.42, -0.2 + Math.floor(j / 2) * 0.4, 0.38, 0.06); b.scale.setScalar(0.95); add(b); } return g; }
      if (a.key === 'tape') { const t = tor(0.26, 0.1, M(c('#d9b46a')), 0, 0.12, 0); return add(t); } if (a.key === 'glue') return add(cyl(0.17, 0.5, M('#d64545'), 0, 0.27, 0, 0.17, 20), cyl(0.05, 0.2, M('#f4f7fb'), 0, 0.6, 0, 0.02, 12));
      if (a.key === 'manual') return add(box(0.6, 0.07, 0.75, M('#fdfdfd'), 0, 0.06, 0), box(0.4, 0.075, 0.08, M('#1f4e8c'), 0, 0.065, -0.2)); if (a.key === 'polyMan') return add(box(0.7, 0.04, 0.8, M('#bfe3ff', { transparent: true, opacity: 0.6 }), 0, 0.05, 0));
      return add(box(0.45, 0.45, 0.45, M('#94a3b8'), 0, 0.25, 0)); }
  }
}
/** the tray itself: rows of four */
export function tray(n) { const rows = Math.max(1, Math.ceil(n / 4)); return noHit(box(4, 0.08, rows * 0.95 + 0.2, new THREE.MeshStandardMaterial({ color: '#dbe3ec', roughness: 0.9 }), 7.82, 0, -2.6 + ((rows - 1) * 0.95) / 2)); }
