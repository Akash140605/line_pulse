/**
 * code128.js (08-12-2026) — Code 128 barcode (1D) for the traceability labels, drawn as SVG.
 * Uses code set B for text and code set C for runs of digits (two digits per symbol), picking the shortest mix,
 * so a serial like CP2-261208-0001 fits a 50 mm label at 0.25 mm per module.
 */

// bar / space widths of symbols 0..106 (106 = stop, 7 elements)
const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
export const CODE128_PATTERNS = PATTERNS;
const START_B = 104, START_C = 105, CODE_B = 100, CODE_C = 99, STOP = 106;

const isDigit = (c) => c >= '0' && c <= '9';

/** symbol values (start … data … check, stop) of a text of printable ASCII (32–126) */
export function code128Values(text) {
  const s = String(text ?? '');
  if (!s.length) throw new Error('Code 128: empty text');
  for (const ch of s) { const c = ch.charCodeAt(0); if (c < 32 || c > 126) throw new Error(`Code 128: character "${ch}" can't be encoded`); }
  const n = s.length;
  // best[i][set] = fewest symbols to encode s[i..] when the current set is set (0 = B, 1 = C)
  const best = Array.from({ length: n + 1 }, () => [0, 0]);
  const step = Array.from({ length: n + 1 }, () => [null, null]);
  for (let i = n - 1; i >= 0; i--) {
    for (const set of [0, 1]) {
      const opts = [];
      // a character in set B
      opts.push({ cost: (set === 0 ? 0 : 1) + 1 + best[i + 1][0], next: 0, take: 1 });
      // two digits in set C
      if (i + 1 < n && isDigit(s[i]) && isDigit(s[i + 1])) opts.push({ cost: (set === 1 ? 0 : 1) + 1 + best[i + 2][1], next: 1, take: 2 });
      const o = opts.reduce((a, b) => (b.cost < a.cost ? b : a));
      best[i][set] = o.cost; step[i][set] = o;
    }
  }
  // the start symbol counts as the switch: start in whichever set is shorter
  const startSet = best[0][1] < best[0][0] ? 1 : 0;
  const vals = [startSet === 1 ? START_C : START_B];
  let set = startSet;
  for (let i = 0; i < n;) {
    const o = step[i][set];
    if (o.next !== set) { vals.push(o.next === 1 ? CODE_C : CODE_B); set = o.next; }
    vals.push(o.take === 2 ? Number(s.slice(i, i + 2)) : s.charCodeAt(i) - 32);
    i += o.take;
  }
  const check = vals.reduce((sum, v, k) => sum + v * (k || 1), 0) % 103;
  vals.push(check, STOP);
  return vals;
}

/** widths of the bars and spaces, first a bar (quiet zones not included) */
export function code128Widths(text) {
  return code128Values(text).flatMap((v) => PATTERNS[v].split('').map(Number));
}

/**
 * SVG of the barcode. widthMm = the whole width incl. the 10-module quiet zones (the module shrinks to fit, at most
 * moduleMm); heightMm = bar height.
 */
export function code128Svg(text, { widthMm = 47, heightMm = 12, moduleMm = 0.25 } = {}) {
  const w = code128Widths(text);
  const modules = w.reduce((a, b) => a + b, 0) + 20;
  const mod = Math.min(moduleMm, widthMm / modules);
  let x = 10, d = '';
  w.forEach((v, k) => { if (k % 2 === 0) d += `M${x} 0h${v}v1h-${v}z`; x += v; });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${(modules * mod).toFixed(2)}mm" height="${heightMm}mm" viewBox="0 0 ${modules} 1" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="${String(text).replace(/[&<>"]/g, '')}"><rect width="${modules}" height="1" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
