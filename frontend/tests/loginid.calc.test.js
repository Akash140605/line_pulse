import { describe, it, expect } from 'vitest';
import { sameId, idClash, detailsProblem, detailsMissing, mobileTxt } from '../src/utils/loginId';
const U = [{ user: 'one', display: 'One', email: 'One@x.com', phone: '+91 90000-00001', punch: '021456' }, { user: '4711', display: 'Two' }, { user: 'tv', role: 'tv', phone: '9000000009' }];
describe('log in with e-mail, phone or punch ID', () => {
  it('finds the login', () => { expect(['one@X.com', '9000000001', '919000000001', '21456', '021456'].map((t) => sameId(U[0], t))).toEqual([true, true, true, true, true]); });
  it('not by a part, not empty, not a TV', () => { expect([sameId(U[0], '00001'), sameId(U[0], ''), sameId(U[1], ''), sameId(U[2], '9000000009')]).toEqual([false, false, false, false]); });
  it('one of each for one login', () => { expect(idClash(U, 'new', { phone: '90000 00001' })).toContain('One (one)'); expect(idClash(U, 'new', { punch: '4711' })).toContain('Two'); expect(idClash(U, 'one', { punch: '21456', email: 'one@x.com' })).toBe(''); });
  // 02-01-2027 (plant: "sab apne login se apne aap apni mail, punch code, mobile number add kar payen")
  it('the details a login writes for itself', () => {
    expect(detailsProblem({ phone: '+91 98765 43210', email: 'raj@example.com', punch: 'TMD04281' })).toBe(''); expect(detailsProblem({})).toBe(''); expect(detailsProblem({ phone: '', email: '', punch: '' })).toBe('');
    expect(detailsProblem({ phone: '12345' })).toContain('10 digits'); expect(detailsProblem({ phone: '98765abcde' })).toContain('10 digits'); expect(detailsProblem({ email: 'raj@' })).toContain('e-mail'); expect(detailsProblem({ punch: '12' })).toContain('Punch code'); expect(detailsProblem({ punch: '12 34' })).toContain('Punch code');
    expect(['9876543210', '+91 98765-43210', '098765 43210', '0091 9876543210', ' 98765 43210 ', '+86 138 0013 8000'].map(mobileTxt)).toEqual(['98765 43210', '98765 43210', '98765 43210', '98765 43210', '98765 43210', '+86 138 0013 8000']);
    expect(['', '12345', '1234567890', '+91 12345 67890', '98765432101', '98765abcde', '9876543210, 9123456780', '+', '--', '91'].map(mobileTxt)).toEqual(Array(10).fill('')); expect(detailsProblem({ phone: '1234567890' })).toContain('beginning with 6');
    expect(detailsMissing({})).toBe(3); expect(detailsMissing({ phone: '9', email: ' ', punch: '1' })).toBe(1); expect(detailsMissing({ phone: '9', email: 'a', punch: '1' })).toBe(0);
  });
});
