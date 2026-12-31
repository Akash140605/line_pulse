import { describe, it, expect } from 'vitest';
import { sameId, idClash } from '../src/utils/loginId';
const U = [{ user: 'one', display: 'One', email: 'One@x.com', phone: '+91 90000-00001', punch: '021456' }, { user: '4711', display: 'Two' }, { user: 'tv', role: 'tv', phone: '9000000009' }];
describe('log in with e-mail, phone or punch ID', () => {
  it('finds the login', () => { expect(['one@X.com', '9000000001', '919000000001', '21456', '021456'].map((t) => sameId(U[0], t))).toEqual([true, true, true, true, true]); });
  it('not by a part, not empty, not a TV', () => { expect([sameId(U[0], '00001'), sameId(U[0], ''), sameId(U[1], ''), sameId(U[2], '9000000009')]).toEqual([false, false, false, false]); });
  it('one of each for one login', () => { expect(idClash(U, 'new', { phone: '90000 00001' })).toContain('One (one)'); expect(idClash(U, 'new', { punch: '4711' })).toContain('Two'); expect(idClash(U, 'one', { punch: '21456', email: 'one@x.com' })).toBe(''); });
});
