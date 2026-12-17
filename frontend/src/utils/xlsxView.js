/**
 * 17-12-2026 (plant: "report view karne par jaise download ho rahi hai, view par bhi waise hi dikhao"):
 * reads an .xlsx made by this app (a stored zip — no compression) and turns it into sheets that a page can draw
 * exactly as Excel shows them: cell values with their number formats, fonts, fills, borders, alignment,
 * merged cells, column widths, row heights and frozen rows / columns. Pure — no DOM (tests in Node).
 */

const dec = new TextDecoder('utf-8');

/** the files of a stored (uncompressed) zip: { name: text } */
export function unzipStored(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  // end of central directory
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i -= 1) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a zip file');
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const out = {};
  for (let k = 0; k < n; k += 1) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true); const size = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true); const xl = dv.getUint16(p + 30, true); const cl = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
    const lnl = dv.getUint16(off + 26, true); const lxl = dv.getUint16(off + 28, true);
    const start = off + 30 + lnl + lxl;
    if (method === 0) out[name] = dec.decode(b.subarray(start, start + size));
    p += 46 + nl + xl + cl;
  }
  return out;
}

const unesc = (s) => String(s ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&amp;/g, '&');
const attr = (tag, name) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m ? unesc(m[1]) : null; };
const blocks = (xml, tag) => { const out = []; const re = new RegExp(`<${tag}\\b[^>]*?(?:/>|>[\\s\\S]*?</${tag}>)`, 'g'); let m; while ((m = re.exec(xml))) out.push(m[0]); return out; };
const inner = (xml, tag) => { const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(xml); return m ? m[1] : null; };

/** 'AB12' → [row 11, col 27] (0-based) */
export function refRC(ref) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref || ''); if (!m) return null;
  let c = 0; for (const ch of m[1]) c = c * 26 + (ch.charCodeAt(0) - 64);
  return [Number(m[2]) - 1, c - 1];
}

// ── colours ──────────────────────────────────────────────────────────────────
function themeColors(themeXml) {
  if (!themeXml) return [];
  const scheme = inner(themeXml, 'a:clrScheme') || '';
  const pick = (t) => { const b = inner(scheme, `a:${t}`) || ''; return attr(b, 'lastClr') || attr(b, 'val') || null; };
  // Excel's theme index order: lt1, dk1, lt2, dk2, accent1..6, hlink, folHlink
  return ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'].map(pick);
}
function tintHex(hex, tint) {
  if (!tint) return hex;
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b); let h = 0, s = 0; let l = (max + min) / 2;
  if (max !== min) { const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min); h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
  l = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
  const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  if (s === 0) { r = g = b = l; } else { const q = l < 0.5 ? l * (1 + s) : l + s - l * s; const p = 2 * l - q; r = f(p, q, h + 1 / 3); g = f(p, q, h); b = f(p, q, h - 1 / 3); }
  return [r, g, b].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
const INDEXED = { 8: '000000', 9: 'FFFFFF', 10: 'FF0000', 11: '00FF00', 12: '0000FF', 13: 'FFFF00', 64: null };
function colorOf(tag, theme) {
  if (!tag) return null;
  const rgb = attr(tag, 'rgb'); const th = attr(tag, 'theme'); const ix = attr(tag, 'indexed'); const tint = Number(attr(tag, 'tint')) || 0;
  let hex = rgb ? rgb.slice(-6) : th != null ? theme[Number(th)] : ix != null ? INDEXED[Number(ix)] : null;
  if (!hex) return null;
  return `#${tintHex(hex.toUpperCase(), tint)}`;
}

// ── styles ───────────────────────────────────────────────────────────────────
export function parseStyles(stylesXml, themeXml) {
  const theme = themeColors(themeXml);
  const numFmts = {}; for (const t of blocks(stylesXml, 'numFmt')) numFmts[attr(t, 'numFmtId')] = attr(t, 'formatCode');
  const fonts = blocks(inner(stylesXml, 'fonts') || '', 'font').map((f) => ({
    b: /<b\/>|<b val="1"/.test(f), i: /<i\/>/.test(f), u: /<u\/>|<u /.test(f), sz: Number(attr(blocks(f, 'sz')[0] || '', 'val')) || 11,
    color: colorOf(blocks(f, 'color')[0], theme), name: attr(blocks(f, 'name')[0] || '', 'val') || 'Calibri',
  }));
  const fills = blocks(inner(stylesXml, 'fills') || '', 'fill').map((f) => (/patternType="solid"/.test(f) ? colorOf(blocks(f, 'fgColor')[0], theme) : null));
  const borders = blocks(inner(stylesXml, 'borders') || '', 'border').map((b) => {
    const side = (s) => { const t = blocks(b, s)[0] || ''; const st = attr(t, 'style'); return st ? { st, color: colorOf(blocks(t, 'color')[0], theme) || '#000' } : null; };
    return { l: side('left'), r: side('right'), t: side('top'), b: side('bottom') };
  });
  const xfs = blocks(inner(stylesXml, 'cellXfs') || '', 'xf').map((x) => {
    const al = blocks(x, 'alignment')[0] || '';
    return { num: attr(x, 'numFmtId') || '0', font: Number(attr(x, 'fontId') || 0), fill: Number(attr(x, 'fillId') || 0), border: Number(attr(x, 'borderId') || 0),
      h: attr(al, 'horizontal'), v: attr(al, 'vertical'), wrap: attr(al, 'wrapText') === '1', rot: Number(attr(al, 'textRotation')) || 0 };
  });
  return { numFmts, fonts, fills, borders, xfs };
}

// ── number formats ───────────────────────────────────────────────────────────
const BUILTIN = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 14: 'dd-mm-yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd-mm-yyyy h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 49: '@' };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const groupIN = (s) => { if (s.length <= 3) return s; const last = s.slice(-3); return `${s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last}`; };

/** split a format code on ; outside quotes / brackets */
function sections(code) {
  const out = []; let cur = ''; let q = false; let br = false;
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === '\\' && !q) { cur += ch + (code[i + 1] ?? ''); i += 1; continue; }
    if (ch === '"') q = !q; else if (!q && ch === '[') br = true; else if (!q && ch === ']') br = false;
    if (ch === ';' && !q && !br) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out;
}
/** tokens: literal text and the format part */
function tokens(sec) {
  const out = []; let lit = '';
  for (let i = 0; i < sec.length; i += 1) {
    const ch = sec[i];
    if (ch === '"') { const j = sec.indexOf('"', i + 1); lit += sec.slice(i + 1, j < 0 ? undefined : j); i = j < 0 ? sec.length : j; continue; }
    if (ch === '\\') { lit += sec[i + 1] ?? ''; i += 1; continue; }
    if (ch === '_') { lit += ' '; i += 1; continue; }
    if (ch === '*') { i += 1; continue; }
    if (ch === '[') { const j = sec.indexOf(']', i); const t = sec.slice(i + 1, j); const m = /^\$([^-\]]*)/.exec(t); if (m) lit += m[1]; i = j; continue; }
    out.push(lit ? { lit } : null); lit = '';
    out.push({ ch });
  }
  if (lit) out.push({ lit });
  return out.filter(Boolean);
}
function fmtDate(serial, sec) {
  const ms = Math.round((serial - 25569) * 86400000); const d = new Date(ms);
  const Y = d.getUTCFullYear(), M = d.getUTCMonth(), D = d.getUTCDate(), h = d.getUTCHours(), mi = d.getUTCMinutes(), s = d.getUTCSeconds();
  const tk = tokens(sec); let out = ''; let i = 0; let lastH = false;
  const run = (c) => { let n = 0; while (tk[i + n] && tk[i + n].ch && tk[i + n].ch.toLowerCase() === c) n += 1; return n; };
  while (i < tk.length) {
    const t = tk[i];
    if (t.lit != null) { out += t.lit; i += 1; continue; }
    const c = t.ch.toLowerCase(); const n = run(c);
    if (c === 'y') { out += n <= 2 ? String(Y).slice(-2) : String(Y); lastH = false; }
    else if (c === 'd') { out += n === 1 ? D : n === 2 ? String(D).padStart(2, '0') : n === 3 ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()]; lastH = false; }
    else if (c === 'm') { if (lastH || (n <= 2 && tk.slice(i + n).some((x) => x.ch && x.ch.toLowerCase() === 's'))) out += String(mi).padStart(n, '0'); else out += n === 1 ? M + 1 : n === 2 ? String(M + 1).padStart(2, '0') : n === 3 ? MON[M] : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][M]; lastH = false; }
    else if (c === 'h') { out += String(h).padStart(n, '0'); lastH = true; }
    else if (c === 's') { out += String(s).padStart(n, '0'); lastH = false; }
    else { out += t.ch; }
    i += n || 1;
  }
  return out;
}
/** Excel's look of a number under a format code */
export function formatNumber(v, code) {
  if (code == null || code === 'General') {
    if (!Number.isFinite(v)) return String(v);
    const r = Math.abs(v) >= 1e11 ? v.toExponential(5) : String(Math.round(v * 1e9) / 1e9);
    return r;
  }
  const secs = sections(code);
  let sec = secs[0]; let x = v; let neg = false;
  if (v < 0 && secs.length > 1) { sec = secs[1]; x = -v; } else if (v < 0) { neg = true; x = -v; }
  if (v === 0 && secs.length > 2) sec = secs[2];
  const tk = tokens(sec);
  const fmtChars = tk.filter((t) => t.ch).map((t) => t.ch).join('');
  if (/[dmyhs]/i.test(fmtChars) && !/[0#?]/.test(fmtChars)) return fmtDate(v, sec);
  if (fmtChars === '@') return String(v);
  if (!/[0#?]/.test(fmtChars)) return tk.map((t) => t.lit ?? (t.ch === '@' ? String(v) : t.ch)).join('');
  const pct = fmtChars.includes('%'); if (pct) x *= 100;
  const dot = fmtChars.indexOf('.');
  const decPart = dot < 0 ? '' : fmtChars.slice(dot + 1).replace(/[^0#?]/g, '');
  const decs = decPart.length; const minDecs = (decPart.match(/0/g) || []).length;
  const intPart = (dot < 0 ? fmtChars : fmtChars.slice(0, dot)).replace(/[^0#?,]/g, '');
  const group = intPart.includes(',');
  const minInt = (intPart.match(/0/g) || []).length;
  let s = x.toFixed(decs);
  let [ip, fp = ''] = s.split('.');
  if (decs > minDecs) { fp = fp.replace(/0+$/, ''); while (fp.length < minDecs) fp += '0'; }
  if (ip === '0' && minInt === 0) ip = '';
  if (group) ip = groupIN(ip);
  let num = ip + (fp ? `.${fp}` : (decs && minDecs ? '.' : ''));
  if (neg && Number(s) !== 0) num = `-${num}`;
  // put the number where the first digit placeholder is; the literals around it stay
  let out = ''; let placed = false;
  for (const t of tk) {
    if (t.lit != null) { out += t.lit; continue; }
    if (/[0#?,.]/.test(t.ch)) { if (!placed) { out += num; placed = true; } continue; }
    if (t.ch === '%') { out += '%'; continue; }
    if (t.ch === '@') continue;
    out += t.ch;
  }
  return out;
}

// ── sheets ───────────────────────────────────────────────────────────────────
/** the workbook: [{ name, rows: [[cell|null]], cols: [px], heights: { r: px }, merges, freezeRow, freezeCol }], styles */
export function readWorkbook(bytes, { maxRows = 3000 } = {}) {
  const F = unzipStored(bytes);
  const st = parseStyles(F['xl/styles.xml'] || '', F['xl/theme/theme1.xml']);
  const wb = F['xl/workbook.xml'] || '';
  const rels = {}; for (const t of blocks(F['xl/_rels/workbook.xml.rels'] || '', 'Relationship')) rels[attr(t, 'Id')] = attr(t, 'Target');
  const shared = blocks(F['xl/sharedStrings.xml'] || '', 'si').map((si) => (si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || []).map((t) => unesc(t.replace(/<[^>]+>/g, ''))).join(''));
  const sheets = blocks(wb, 'sheet').map((t) => {
    const target = rels[attr(t, 'r:id')] || '';
    const xml = F[`xl/${target.replace(/^\/?xl\//, '')}`] || '';
    const cols = [];
    for (const c of blocks(inner(xml, 'cols') || '', 'col')) {
      const a = Number(attr(c, 'min')), b = Number(attr(c, 'max')), w = Number(attr(c, 'width')) || 8.43; const hidden = attr(c, 'hidden') === '1';
      for (let i = a; i <= Math.min(b, a + 200); i += 1) cols[i - 1] = hidden ? 0 : Math.round(w * 7 + 5);
    }
    const defW = Math.round((Number(attr(xml, 'defaultColWidth')) || 8.43) * 7 + 5);
    const defH = Math.round((Number(attr(blocks(xml, 'sheetFormatPr')[0] || '', 'defaultRowHeight')) || 15) * 4 / 3);
    const rows = []; const heights = {}; let maxC = 0; let cut = false;
    for (const rx of blocks(inner(xml, 'sheetData') || '', 'row')) {
      const r = Number(attr(rx, 'r')) - 1; if (r >= maxRows) { cut = true; break; }
      const ht = Number(attr(rx, 'ht')); if (ht) heights[r] = Math.round(ht * 4 / 3);
      if (attr(rx, 'hidden') === '1') heights[r] = 0;
      const row = rows[r] = rows[r] || [];
      for (const cx of blocks(rx, 'c')) {
        const rc = refRC(attr(cx, 'r')); if (!rc) continue;
        const s = Number(attr(cx, 's') || 0); const ty = attr(cx, 't');
        let v = null;
        if (ty === 'inlineStr') v = unesc((inner(cx, 'is') || '').replace(/<[^>]+>/g, ''));
        else { const raw = inner(cx, 'v'); if (raw != null) v = ty === 's' ? shared[Number(raw)] : ty === 'str' || ty === 'e' ? unesc(raw) : ty === 'b' ? (raw === '1' ? 'TRUE' : 'FALSE') : Number(raw); }
        row[rc[1]] = { v, s }; if (rc[1] + 1 > maxC) maxC = rc[1] + 1;
      }
    }
    const merges = blocks(xml, 'mergeCell').map((m) => { const [a, b] = (attr(m, 'ref') || '').split(':'); const p = refRC(a), q = refRC(b || a); return p && q ? { r: p[0], c: p[1], r2: q[0], c2: q[1] } : null; }).filter(Boolean);
    for (const m of merges) if (m.c2 + 1 > maxC) maxC = m.c2 + 1;
    const pane = blocks(xml, 'pane')[0] || '';
    return { name: attr(t, 'name'), rows, cols: Array.from({ length: maxC }, (_, i) => cols[i] ?? defW), defH, heights, merges,
      freezeRow: Number(attr(pane, 'ySplit')) || 0, freezeCol: Number(attr(pane, 'xSplit')) || 0, cut };
  });
  return { sheets, styles: st };
}

/** the text and the CSS of a cell */
export function cellLook(cell, st) {
  const x = st.xfs[cell?.s ?? 0] || st.xfs[0] || {};
  const font = st.fonts[x.font] || {}; const fill = st.fills[x.fill]; const bd = st.borders[x.border] || {};
  const code = BUILTIN[x.num] ?? st.numFmts[x.num] ?? 'General';
  let text = ''; let red = false;
  const v = cell?.v;
  if (typeof v === 'number') {
    text = formatNumber(v, code);
    if (v < 0 && /\[Red\]/i.test(sections(code)[1] || '')) red = true;
  } else if (v != null) text = String(v);
  const line = (b) => (b ? `${b.st === 'medium' ? 2 : b.st === 'thick' ? 3 : 1}px ${b.st === 'dashed' ? 'dashed' : b.st === 'dotted' ? 'dotted' : b.st === 'double' ? 'double' : 'solid'} ${b.color}` : undefined);
  const css = {
    fontFamily: `${font.name || 'Calibri'}, Arial, sans-serif`, fontSize: `${(font.sz || 11) * 4 / 3}px`, fontWeight: font.b ? 700 : 400, fontStyle: font.i ? 'italic' : undefined,
    textDecoration: font.u ? 'underline' : undefined, color: red ? '#FF0000' : font.color || '#000', background: fill || undefined,
    textAlign: x.h === 'center' || x.h === 'centerContinuous' ? 'center' : x.h === 'right' ? 'right' : x.h === 'left' ? 'left' : typeof v === 'number' ? 'right' : 'left',
    verticalAlign: x.v === 'center' ? 'middle' : x.v === 'top' ? 'top' : 'bottom', whiteSpace: x.wrap ? 'pre-wrap' : 'pre',
    borderLeft: line(bd.l), borderRight: line(bd.r), borderTop: line(bd.t), borderBottom: line(bd.b),
  };
  return { text, css, rot: x.rot };
}
