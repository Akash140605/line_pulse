import { describe, it, expect } from 'vitest';
import { scan, newSession, ERR, codeInProduct, validate, learn, trySamples, describe as rulesText } from '../src/utils/scanRules';

// 10-12-2026: the Dixon Scan Station rules in the page — the real barcodes of its self-test (Line 3 / Line 4)
const samsung = () => ({ mmId: 590, companyId: 7, company: 'SAMSUNG', model: 'WT70C3000RR', code: '1N57', len: 15, clen: 14, np: 1, nc: 1, vs: 0, ve: 0, panel: true });
const midea = () => ({ mmId: 569, companyId: 8, company: 'MIDEA', model: 'MWMSA075GDXKG', code: 'MWMSA075', len: 22, clen: 22, np: 1, nc: 1, vs: 0, ve: 0, panel: true });
const run = (m, labels, dup) => { let s = newSession(m); return labels.map((l) => { const r = scan(m, s, l, dup); if (r.ok) s = r.session; return r.error || (r.complete ? 'done' : 'ok'); }); };

describe('scan station rules', () => {
  it('Samsung good piece and the line rejections', () => {
    expect(run(samsung(), ['1N57\r\n', '1N5759DLA14787X', '1N5759DLA14787'])).toEqual(['ok', 'ok', 'done']);
    expect(run(samsung(), ['N53', '1N5759DLA03865A', '1N57', '1N5759DLA1478', '1R8159DLA02899T'])).toEqual([ERR.component, ERR.component, 'ok', ERR.productLength, ERR.componentNotInProduct]);
    expect(run(samsung(), ['1N57', '1N5759DLA14787X'], (p) => p === '1N5759DLA14787X')[1]).toBe(ERR.duplicate);
    expect(run(samsung(), ['1N57', '1N5759DLA14788B', '8806095529776', '1N5759DLA14765', '1n5759dla14788'])).toEqual(['ok', 'ok', ERR.cartonLength, ERR.cartonMatch, 'done']);
  });
  it('Midea (Line 4), panel off, fixed place, blocked, 2+2 labels', () => {
    expect(run(midea(), ['WMSA075GDXKG', 'BTK-7001', 'MWMSA075GDXKG', 'MWMSA075GDXKG260901979', 'MWMSA075GDXKG', 'MWMSA075GDXKG261000742', 'MWMSA075GDXKG260901979']))
      .toEqual([ERR.component, ERR.component, 'ok', 'ok', ERR.cartonLength, ERR.cartonMatch, 'done']);
    const np = { ...midea(), panel: false };
    expect(newSession(np).step).toBe(2);
    expect(run(np, ['XXXXXXXXGDXKG260901979'])).toEqual([ERR.modelCodeNotInProduct]);
    const pos = { ...midea(), vs: 1, ve: 8 };
    expect([codeInProduct(pos, 'MWMSA075GDXKG260901979'), codeInProduct(pos, 'XMWMSA075DXKG260901979')]).toEqual([true, false]);
    expect(run({ ...samsung(), mBlocked: true }, ['1N57'])).toEqual([ERR.blocked]);
    expect(run({ ...midea(), np: 2, nc: 2 }, ['MWMSA075GDXKG', 'MWMSA075GDXKG260901979', 'MWMSA075GDXKG260901980', 'MWMSA075GDXKG260901979', 'MWMSA075GDXKG260901979', 'MWMSA075GDXKG260901979']))
      .toEqual(['ok', 'ok', ERR.productRepeat, 'ok', 'ok', 'done']);
  });
  it('model screen: validate, learn from labels, try samples, rules text', () => {
    const v = validate({ ...samsung(), mmId: 900001, code: '1N5759DLA14787X1', vs: 2, ve: 3 }, [{ ...samsung(), model: 'wt70c3000rr' }]);
    expect(v.errors.length).toBe(3);
    const l = learn({ ...midea(), code: '', len: 0, clen: 0 }, 'MWMSA075GDXKG', 'MWMSA075GDXKG260901979', 'MWMSA075GDXKG260901979', true);
    expect([l.model.len, l.model.clen, l.model.code, l.model.vs, l.model.ve]).toEqual([22, 22, 'MWMSA075GDXKG', 1, 13]);
    expect(trySamples(midea(), 'MWMSA075GDXKG', 'MWMSA075GDXKG260901979', 'MWMSA075GDXKG260901979').ok).toBe(true);
    expect(trySamples(samsung(), '1N57', '1N5759DLA14787X', '1N5759DLA14765').lines.at(-1)).toContain('✗  Carton');
    expect(rulesText(samsung())[1]).toBe('2. Serial number: exactly 15 characters, must contain the scanned model label, and must not be packed before.');
  });
});
