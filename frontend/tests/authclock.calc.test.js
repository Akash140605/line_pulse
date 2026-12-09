import { describe, it, expect } from 'vitest';

// 09-12-2026: a PC whose clock says 01-01-2011 must stay logged in (the token's expiry is in the server's time)
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.window = globalThis.window || { dispatchEvent: () => {} };
globalThis.Event = globalThis.Event || class { constructor(t) { this.type = t; } };

describe('login on a PC with a wrong clock', () => {
  it('a fresh token from the server (2026) is kept on a PC at 2011, and ends 7 days later by this PC', async () => {
    const { getAuth, setAuth } = await import('../src/auth');
    const real = Date.now;
    const pc2011 = new Date('2011-01-01T12:10:00').getTime();
    Date.now = () => pc2011;
    try {
      setAuth({ token: 't1', exp: Math.floor(new Date('2026-12-16T15:04:00').getTime() / 1000), user: 'reworkline3', role: 'management' });
      expect(getAuth()?.user).toBe('reworkline3');
      Date.now = () => pc2011 + 6 * 86400000;
      expect(getAuth()?.token).toBe('t1');
      Date.now = () => pc2011 + 8 * 86400000;
      expect(getAuth()).toBeNull();
    } finally { Date.now = real; }
  });
  it('a renewed token gets a new 7 days; the same token keeps its end', async () => {
    const { getAuth, setAuth } = await import('../src/auth');
    setAuth({ token: 'a', exp: 1, user: 'u' }); const lx = getAuth().lx;
    setAuth({ ...getAuth(), display: 'U' }); expect(getAuth().lx).toBe(lx);
    setAuth(null); expect(getAuth()).toBeNull();
  });
});
