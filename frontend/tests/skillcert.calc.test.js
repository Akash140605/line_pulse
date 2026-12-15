import { describe, it, expect } from 'vitest';
import { passedBest, certHtml, certNo } from '../src/utils/skillCert';

// 15-12-2026 (plant: "certificate generate karne ka option — kis kis skill ke liye, select karke")
describe('skill certificate', () => {
  const R = [
    { emp: 'e1', skill: 'hv', pct: 60, pass: false, at: '2026-12-10T10:00' },
    { emp: 'e1', skill: 'hv', pct: 80, pass: true, at: '2026-12-11T10:00' },
    { emp: 'e1', skill: 'hv', pct: 100, pass: true, at: '2026-12-12T10:00' },
    { emp: 'e1', skill: 'lk', pct: 40, pass: false, at: '2026-12-12T11:00' },
  ];
  it('only passed results, the best score per person × skill', () => {
    const b = passedBest(R);
    expect(Object.keys(b)).toEqual(['e1|hv']);
    expect(b['e1|hv'].pct).toBe(100);
  });
  it('one page per person with the chosen skills, escaped', () => {
    const h = certHtml({ certs: [{ name: 'Ram <A>', code: 'P12', skills: [{ name: 'HVIR', pct: 100, at: '2026-12-12T10:00' }] }, { name: 'Shyam', skills: [{ name: 'Leak', pct: 80, at: '2026-12-01' }] }], matrix: 'Quality', mid: 'quality', today: '2026-12-15' });
    expect((h.match(/class="page"/g) || []).length).toBe(2);
    expect(h).toContain('Ram &lt;A&gt;');
    expect(h).toContain('12-12-2026');
    expect(h).toContain('कौशल');
    expect(certNo('quality', { code: 'p12' }, '2026-12-15')).toBe('SC-QUALIT-P12-20261215');
  });
});
