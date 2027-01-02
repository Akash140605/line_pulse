/**
 * 28-12-2026 (plant: "spec ke according jo reading aayegi woh bhi dono me aayegi, proper bana kar do"): the readings of a part — for every
 * parameter its spec (the drawing), what was measured on ours and what was measured on the competitor's part.
 *   part.specs = [{ n parameter, u unit, s spec, o our reading, c competitor reading }] — all text, as typed
 *   a reading "2.1/2.2/2.0" = several measurements: their average counts
 *   spec: "2.0 ± 0.1" · "2.0 +0.2/-0.1" · "1.9 - 2.1" · "≥ 40", "min 40" · "≤ 5", "max 5" · anything else (one number, a word) = no limits
 * No value is filled in by itself: the lists below only name what is usually measured on such a part.
 */
const txt = (v) => String(v ?? '').trim();
const NUM = '[+-]?\\d+(?:\\.\\d+)?';
/** ≤ ≥ for the typed <= >= < > (the server takes < and > out of a text) */
export const specText = (v) => String(v ?? '').replace(/<=?/g, '≤').replace(/>=?/g, '≥').replace(/([≤≥])=/g, '$1');
/** a reading → number (the average of "a/b/c") | null (empty or a word) */
export function readNum(v) {
  const s = txt(v).replace(/(\d),(?=\d{3}\b)/g, '$1'); if (!s) return null;
  const xs = s.split(/\s*[/;]\s*/).filter(Boolean); if (!xs.length || !xs.every((x) => new RegExp(`^${NUM}$`).test(x))) return null;
  return xs.reduce((a, x) => a + Number(x), 0) / xs.length;
}
/** a spec → { lo, hi } (either may be null) | null = no limits */
export function specLimits(v) {
  const s = txt(v).replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/−|–|—/g, '-').replace(/\+\s*\/\s*-/g, '±'); if (!s) return null;
  const n = (x) => Number(x); const P = '\\d+(?:\\.\\d+)?'; let m;
  const r = (a, b) => { const f = (x) => Math.round(x * 1e6) / 1e6; return { lo: a == null ? null : f(a), hi: b == null ? null : f(b) }; };
  if ((m = new RegExp(`^(${NUM})\\s*±\\s*(${P})\\s*%`).exec(s))) return r(n(m[1]) - (Math.abs(n(m[1])) * n(m[2])) / 100, n(m[1]) + (Math.abs(n(m[1])) * n(m[2])) / 100);
  if ((m = new RegExp(`^(${NUM})\\s*±\\s*(${P})`).exec(s))) return r(n(m[1]) - n(m[2]), n(m[1]) + n(m[2]));
  if ((m = new RegExp(`^(${NUM})\\s*\\+\\s*(${P})\\s*/?\\s*-\\s*(${P})`).exec(s))) return r(n(m[1]) - n(m[3]), n(m[1]) + n(m[2]));
  if ((m = new RegExp(`^(${P})\\s*(?:-|to|~)\\s*(${P})`, 'i').exec(s))) return n(m[1]) <= n(m[2]) ? r(n(m[1]), n(m[2])) : r(n(m[2]), n(m[1]));
  if ((m = new RegExp(`^(?:≥|>=|>|min\\.?|minimum)\\s*(${NUM})`, 'i').exec(s) || new RegExp(`^(${NUM})\\s*(?:min\\.?|minimum)\\b`, 'i').exec(s))) return r(n(m[1]), null);
  if ((m = new RegExp(`^(?:≤|<=|<|max\\.?|maximum)\\s*(${NUM})`, 'i').exec(s) || new RegExp(`^(${NUM})\\s*(?:max\\.?|maximum)\\b`, 'i').exec(s))) return r(null, n(m[1]));
  return null;
}
/** a reading against the spec: true | false | null (nothing to judge) */
export function inSpec(spec, reading) {
  const L = specLimits(spec), v = readNum(reading); if (!L || v == null) return null;
  return (L.lo == null || v >= L.lo - 1e-9) && (L.hi == null || v <= L.hi + 1e-9);
}
/** one parameter: { o, c numbers | null, d, pct, ok, cok } */
export function specRow(r) {
  const o = readNum(r?.o), c = readNum(r?.c); const both = o != null && c != null;
  return { o, c, d: both ? o - c : null, pct: both && c ? (o - c) / Math.abs(c) : null, ok: inSpec(r?.s, r?.o), cok: inSpec(r?.s, r?.c) };
}

const R = (...a) => a.map((x) => { const [n, u = ''] = x.split('|'); return { n, u }; });
/** what is usually measured, by the name of the part — the first that fits */
const LISTS = [
  [/capacitor/, R('Capacitance – wash|µF', 'Capacitance – spin|µF', 'Rated voltage|V', 'Lead length|mm', 'Make')],
  [/^motor (spin|wash)|(wash|spin) motor/, R('Rated power|W', 'Rated voltage|V', 'No-load current|A', 'Load current|A', 'Speed|rpm', 'Winding resistance – main|Ω', 'Winding resistance – aux|Ω', 'Winding material (Cu / Al)', 'Stack height|mm', 'Shaft diameter|mm', 'Make')],
  [/^timer (spin|wash)|\btimer\b(?!.*(glue|plate))/, R('Full run time|min', 'Contact rating|A', 'Contact resistance|mΩ', 'Shaft length|mm', 'Knob torque|kgf·cm', 'Make')],
  [/^switcher(?! cover)|selector switch|program selector|safety switch/, R('Current rating|A', 'Contact resistance|mΩ', 'Operating force|gf', 'Make')],
  [/mains cord|power cord/, R('Length|mm', 'Conductor size|mm²', 'Cores|nos', 'Conductor resistance|Ω/km', 'Outer diameter|mm', 'Plug rating|A', 'Make')],
  [/^fuse/, R('Rating|A', 'Rated voltage|V', 'Make')],
  [/plastic bag wiring|polybag/, R('Length|mm', 'Width|mm', 'Thickness|micron', 'Material')],
  [/\bwire\b|connector|harness/, R('Conductor size|mm²', 'Length|mm', 'Current rating|A', 'Make')],
  [/carton (?!sticker)|carton$/, R('Length|mm', 'Width|mm', 'Height|mm', 'Ply|nos', 'Paper GSM|g/m²', 'Bursting strength|kg/cm²', 'Compression strength|kgf')],
  [/sticker|label|\blbl\b|manual|guideline/, R('Length|mm', 'Width|mm', 'Paper / film', 'GSM / thickness', 'Pages|nos')],
  [/thermocol|\beps\b/, R('Density|kg/m³', 'Length|mm', 'Width|mm', 'Height|mm')],
  [/strap|\btape\b|foil/, R('Width|mm', 'Thickness|micron', 'Length used|m', 'Material')],
  [/glue|grease|anabond|threadlock|loctite/, R('Grade', 'Quantity used|g', 'Make')],
  [/^(screw|bolt|nut)\b/, R('Diameter|mm', 'Length|mm', 'Head / drive', 'Material', 'Plating thickness|micron')],
  [/gear|reducer/, R('Reduction ratio', 'Output shaft diameter|mm', 'Output torque|N·m', 'Noise|dB', 'Gear material', 'Make')],
  [/pulley/, R('Outer diameter|mm', 'Bore|mm', 'Thickness|mm', 'Material')],
  [/belt/, R('Length|mm', 'Width|mm', 'Thickness|mm', 'Hardness|Shore A')],
  [/pipe holder/, R('Length|mm', 'Width|mm', 'Wall thickness|mm')],
  [/^(?!.*spring drain).*(hose|pipe)/, R('Length|mm', 'Inner diameter|mm', 'Outer diameter|mm', 'Wall thickness|mm', 'Hardness|Shore A', 'Burst pressure|bar')],
  [/spring/, R('Free length|mm', 'Wire diameter|mm', 'Outer diameter|mm', 'Load|N', 'Turns|nos')],
  [/bellow|seal|gasket|rubber|valve block/, R('Inner diameter|mm', 'Outer diameter|mm', 'Thickness|mm', 'Hardness|Shore A', 'Material')],
  [/shaft|brake plate/, R('Length|mm', 'Diameter|mm', 'Hardness|HRC', 'Material')],
  [/toughened|glass lid/, R('Length|mm', 'Width|mm', 'Thickness|mm')],
  [/mesh/, R('Length|mm', 'Width|mm', 'Mesh opening|micron')],
];
const PLASTIC = R('Length|mm', 'Width|mm', 'Height|mm', 'Wall thickness|mm', 'Colour / finish'), ANY = R('Length|mm', 'Width|mm', 'Thickness|mm', 'Material');
/** the usual list of a name, null when none fits (CCC asks for it: it has its own lists for the cost heads) */
export const usualFor = (name) => LISTS.find(([re]) => re.test(txt(name).toLowerCase()))?.[1] || null;
export const listOf = (...a) => R(...a);
/** the parameters to measure on a part (names and units only) */
export function specList(p) {
  const s = txt(p?.name).toLowerCase(); const L = p?.kind === 'mould' ? PLASTIC : LISTS.find(([re]) => re.test(s))?.[1] || ANY;
  return L.map((x) => ({ ...x, s: '', o: '', c: '' }));
}
/** the rows of a part: what was kept, else the usual list */
export const specsOf = (p) => (Array.isArray(p?.specs) && p.specs.length ? p.specs : specList(p));
const key = (v) => txt(v).toLowerCase().replace(/\s+/g, ' ');
/** { n parameters, o ours read, c competitor's read, both, ng, cng (out of spec), diff: rows that differ } */
export function specSum(p) {
  const t = { n: 0, o: 0, c: 0, both: 0, ng: 0, cng: 0 };
  for (const r of specsOf(p)) { t.n += 1; if (txt(r.o)) t.o += 1; if (txt(r.c)) t.c += 1; if (txt(r.o) && txt(r.c)) t.both += 1; const x = specRow(r); if (x.ok === false) t.ng += 1; if (x.cok === false) t.cng += 1; }
  return t;
}
/** the readings of one side in one line: "120 W · 1350 rpm" (k = 'o' ours, 'c' the competitor's) */
export const specLine = (p, k) => (p?.specs || []).filter((r) => txt(r[k])).map((r) => `${txt(r[k])}${txt(r.u) ? ` ${txt(r.u)}` : ''}`).join(' · ');
/** rows of an Excel into the rows of a part: a blank keeps what is there; an unknown parameter is added → changed cells */
export function mergeSpecs(p, rows) {
  const L = specsOf(p).map((r) => ({ ...r })); let k = 0;
  for (const x of rows || []) {
    if (!txt(x.n)) continue; const given = ['u', 's', 'o', 'c'].filter((f) => txt(x[f])); let r = L.find((y) => key(y.n) === key(x.n));
    if (!r) { if (!given.some((f) => f !== 'u')) continue; r = { n: txt(x.n), u: '', s: '', o: '', c: '' }; L.push(r); }
    for (const f of given) { const v = txt(f === 'n' ? x[f] : specText(x[f])); if (txt(r[f]) !== v) { r[f] = v; k += 1; } }
  }
  if (k) p.specs = L; return k;
}
/** a sheet "Readings" (Part code · Part name · Parameter · Unit · Spec · … reading · Competitor reading) → [{ code, name, rows }] | null */
export function readingsOf(rows) {
  for (let h = 0; h < Math.min(10, (rows || []).length); h++) {
    const H = (rows[h] || []).map(key); const at = (re) => H.findIndex((x) => re.test(x)); const n = at(/^parameter/);
    if (n < 0) continue; const c = at(/compet.*reading/), o = H.findIndex((x, i) => i !== c && /reading/.test(x)); if (o < 0 && c < 0) continue;
    const C = { code: at(/part code|^code$/), name: at(/part name|^part$/), u: at(/^unit/), s: at(/^spec/) }; const m = new Map(); const g = (r, i) => (i >= 0 ? txt(r[i]) : '');
    let last = { code: '', name: '' };
    for (const r of rows.slice(h + 1)) { let code = g(r, C.code), name = g(r, C.name); if (!code && !name) ({ code, name } = last); else last = { code, name }; if ((!code && !name) || !g(r, n)) continue; const k = key(code) || `n:${key(name)}`; if (!m.has(k)) m.set(k, { code, name, rows: [] }); m.get(k).rows.push({ n: g(r, n), u: g(r, C.u), s: g(r, C.s), o: g(r, o), c: g(r, c) }); }
    return [...m.values()];
  }
  return null;
}
/** every parameter of the parts as rows of a sheet */
export const readingRows = (parts, our = 'Dixon') => [['Part code', 'Part name', 'Parameter', 'Unit', 'Spec', `${our} reading`, 'Competitor reading'], ...(parts || []).flatMap((p) => specsOf(p).map((r) => [p.code || '', p.name, r.n, r.u || '', r.s || '', r.o || '', r.c || '']))];
