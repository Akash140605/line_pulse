/**
 * qr.js (08-12-2026) — a small QR code maker for the station labels (no library on the PC): byte mode, error correction
 * level M, versions 1–10 (up to 213 characters), the mask with the lowest penalty. Checked against the reportlab encoder
 * (tests/qr.test.js has its matrices). qrMatrix(text) → { size, at(x, y) → bool }; qrSvg(text, px) → an SVG string.
 */
const ECC_M = { // version: [ec codewords per block, blocks of group 1, data cw g1, blocks g2, data cw g2]
  1: [10, 1, 16, 0, 0], 2: [16, 1, 28, 0, 0], 3: [26, 1, 44, 0, 0], 4: [18, 2, 32, 0, 0], 5: [24, 2, 43, 0, 0],
  6: [16, 4, 27, 0, 0], 7: [18, 4, 31, 0, 0], 8: [22, 2, 38, 2, 39], 9: [22, 3, 36, 2, 37], 10: [26, 4, 43, 1, 44],
};
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };

const EXP = new Array(512); const LOG = new Array(256);
(() => { let x = 1; for (let i = 0; i < 255; i += 1) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255]; })();
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function rsGen(n) { let g = [1]; for (let i = 0; i < n; i += 1) { const ng = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j += 1) { ng[j] ^= g[j]; ng[j + 1] ^= mul(g[j], EXP[i]); } g = ng; } return g; }
function rsRem(data, n) {
  const g = rsGen(n); const r = new Array(n).fill(0);
  for (const d of data) { const f = d ^ r[0]; r.shift(); r.push(0); for (let i = 0; i < n; i += 1) r[i] ^= mul(g[i + 1], f); }
  return r;
}
function utf8(s) { return Array.from(new TextEncoder().encode(String(s))); }
const dataCw = (v) => { const e = ECC_M[v]; return e[1] * e[2] + e[3] * e[4]; };

function codewords(bytes, v) {
  const bits = [];
  const put = (val, len) => { for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); for (const b of bytes) put(b, 8);
  const cap = dataCw(v) * 8;
  put(0, Math.min(4, cap - bits.length));
  while (bits.length % 8) bits.push(0);
  const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let p = 0; cw.length < dataCw(v); p += 1) cw.push(p % 2 ? 0x11 : 0xec);
  const [ec, b1, d1, b2, d2] = ECC_M[v];
  const blocks = []; let k = 0;
  for (let i = 0; i < b1; i += 1) { blocks.push(cw.slice(k, k + d1)); k += d1; }
  for (let i = 0; i < b2; i += 1) { blocks.push(cw.slice(k, k + d2)); k += d2; }
  const ecs = blocks.map((b) => rsRem(b, ec));
  const out = [];
  for (let i = 0; i < Math.max(d1, d2); i += 1) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ec; i += 1) for (const e of ecs) out.push(e[i]);
  return out;
}

const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];

function build(v, cws, mask) {
  const n = v * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, d) => { m[y][x] = d; fn[y][x] = true; };
  const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy += 1) for (let dx = -4; dx <= 4; dx += 1) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= n || y >= n) continue; const d = Math.max(Math.abs(dx), Math.abs(dy)); set(x, y, d !== 2 && d !== 4); } };
  for (let i = 0; i < n; i += 1) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
  const al = ALIGN[v];
  for (const ay of al) for (const ax of al) {
    if ((ax === 6 && ay === 6) || (ax === 6 && ay === n - 7) || (ax === n - 7 && ay === 6)) continue;
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  // format (level M = 00) and version bits
  const fmt = (() => { const d = (0 << 3) | mask; let r = d; for (let i = 0; i < 10; i += 1) r = (r << 1) ^ ((r >>> 9) * 0x537); return ((d << 10) | r) ^ 0x5412; })();
  const bit = (val, i) => ((val >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i += 1) set(8, i, bit(fmt, i));
  set(8, 7, bit(fmt, 6)); set(8, 8, bit(fmt, 7)); set(7, 8, bit(fmt, 8));
  for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(fmt, i));
  for (let i = 0; i < 8; i += 1) set(n - 1 - i, 8, bit(fmt, i));
  for (let i = 8; i < 15; i += 1) set(8, n - 15 + i, bit(fmt, i));
  set(8, n - 8, true);
  if (v >= 7) {
    let r = v; for (let i = 0; i < 12; i += 1) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const vb = (v << 12) | r;
    for (let i = 0; i < 18; i += 1) { const b = bit(vb, i); const a = n - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, b); set(c, a, b); }
  }
  // data
  const bits = []; for (const c of cws) for (let i = 7; i >= 0; i -= 1) bits.push((c >>> i) & 1);
  let k = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert += 1) for (let j = 0; j < 2; j += 1) {
      const x = right - j; const up = ((right + 1) & 2) === 0; const y = up ? n - 1 - vert : vert;
      if (!fn[y][x] && k < bits.length) { m[y][x] = bits[k] === 1; k += 1; }
    }
  }
  const mf = MASKS[mask];
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) if (!fn[y][x] && mf(x, y)) m[y][x] = !m[y][x];
  return m;
}

function penalty(m) {
  const n = m.length; let p = 0;
  for (let pass = 0; pass < 2; pass += 1) for (let a = 0; a < n; a += 1) {
    let run = 1;
    for (let b = 1; b < n; b += 1) { const c = pass ? m[b][a] : m[a][b], d = pass ? m[b - 1][a] : m[a][b - 1]; if (c === d) { run += 1; if (run === 5) p += 3; else if (run > 5) p += 1; } else run = 1; }
  }
  for (let y = 0; y < n - 1; y += 1) for (let x = 0; x < n - 1; x += 1) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
  const pat = [true, false, true, true, true, false, true, false, false, false, false], pat2 = [...pat].reverse();
  for (let a = 0; a < n; a += 1) for (let b = 0; b <= n - 11; b += 1) {
    let r1 = true, r2 = true, c1 = true, c2 = true;
    for (let i = 0; i < 11; i += 1) { if (m[a][b + i] !== pat[i]) r1 = false; if (m[a][b + i] !== pat2[i]) r2 = false; if (m[b + i][a] !== pat[i]) c1 = false; if (m[b + i][a] !== pat2[i]) c2 = false; }
    p += 40 * (r1 + r2 + c1 + c2);
  }
  let dark = 0; for (const row of m) for (const c of row) if (c) dark += 1;
  p += Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  return p;
}

export function qrMatrix(text, { mask: forceMask = null } = {}) {
  const bytes = utf8(text);
  let v = 1; while (v <= 10 && bytes.length + 2 > dataCw(v)) v += 1;   // 4 bits mode + 8 bits count (≤ v9) fit in 2 bytes
  if (v > 10) throw new Error('Text too long for the label QR (max ~200 characters)');
  const cws = codewords(bytes, v);
  let best = null;
  for (let mk = 0; mk < 8; mk += 1) {
    if (forceMask != null && mk !== forceMask) continue;
    const m = build(v, cws, mk); const p = penalty(m);
    if (!best || p < best.p) best = { m, p, mask: mk };
  }
  return { size: best.m.length, version: v, mask: best.mask, rows: best.m, at: (x, y) => best.m[y][x] };
}

/** the QR as an SVG string (quiet zone of 4 modules) */
export function qrSvg(text, px = 120) {
  const q = qrMatrix(text); const n = q.size + 8;
  let d = '';
  for (let y = 0; y < q.size; y += 1) for (let x = 0; x < q.size; x += 1) if (q.rows[y][x]) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${px}" height="${px}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
