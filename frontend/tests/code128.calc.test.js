import { describe, it, expect } from 'vitest';
import { code128Values, code128Widths, code128Svg, CODE128_PATTERNS } from '../src/utils/code128.js';
import { labelHtml, codeWord } from '../src/utils/traceUi.js';

// decode the bar widths back to text (sets B and C), checking the check symbol
function decode(widths) {
  const syms = [];
  for (let i = 0; i < widths.length;) {
    const len = syms.length && i + 7 === widths.length ? 7 : 6;
    const pat = widths.slice(i, i + len).join('');
    const v = CODE128_PATTERNS.indexOf(pat);
    if (v < 0) throw new Error(`bad pattern ${pat}`);
    syms.push(v); i += len;
  }
  expect(syms.at(-1)).toBe(106);
  const data = syms.slice(0, -2);
  expect(data.reduce((s, v, k) => s + v * (k || 1), 0) % 103).toBe(syms.at(-2));
  let set = data[0] === 105 ? 'C' : 'B', out = '';
  for (const v of data.slice(1)) {
    if (set === 'B' && v === 99) set = 'C'; else if (set === 'C' && v === 100) set = 'B';
    else out += set === 'C' ? String(v).padStart(2, '0') : String.fromCharCode(v + 32);
  }
  return out;
}

describe('code 128 barcode (CP label)', () => {
  for (const t of ['CP2-261208-0001', 'CP1-261231-9999', 'A', '1234', '12345', 'ab-01 X', '0000000000']) {
    it(`${t}: decodes back with a good check symbol`, () => expect(decode(code128Widths(t))).toBe(t));
  }
  it('CP serial uses set C for the digit runs (short enough for 50 mm)', () => {
    const v = code128Values('CP2-261208-0001');
    expect(v.length).toBe(16);   // start + 13 data/switch + check + stop
    const modules = code128Widths('CP2-261208-0001').reduce((a, b) => a + b, 0) + 20;
    expect(modules * 0.25).toBeLessThanOrEqual(50);
  });
  it('all digits start in set C', () => expect(code128Values('261208')[0]).toBe(105));
  it('refuses empty or non printable text', () => {
    expect(() => code128Values('')).toThrow(/empty/);
    expect(() => code128Values('a\tb')).toThrow(/can't be encoded/);
  });
  it('svg fits the width asked', () => {
    const s = code128Svg('CP2-261208-0001', { widthMm: 47, heightMm: 12 });
    expect(s).toMatch(/width="(\d+\.\d+)mm"/);
    expect(Number(s.match(/width="(\d+\.\d+)mm"/)[1])).toBeLessThanOrEqual(47);
  });
  it('the CP label is a barcode, the other labels keep the QR', () => {
    const cp = labelHtml([{ type: 'CP_QR', code: 'CP2-261208-0001', lines: ['WTT70', '123', 'Line 2'] }]);
    expect(cp).toContain('class="lbl bar"');
    expect(cp).toContain('shape-rendering="crispEdges"');
    expect(cp).toContain('CP2-261208-0001');
    const ct = labelHtml([{ type: 'CT_QR', code: 'CT2-261208-0001', lines: [] }]);
    expect(ct).not.toContain('lbl bar');
    expect(codeWord('CP')).toBe('barcode');
    expect(codeWord('CT')).toBe('QR');
  });
});
