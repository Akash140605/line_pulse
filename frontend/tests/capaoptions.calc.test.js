import { describe, it, expect } from 'vitest';
import { capaOptions, CAT_CAUSES, PREVENTIVE } from '../src/utils/capaOptions';
describe('Daily CAPA: ready-made options', () => {
  const hist = {
    a: { date: '2026-11-20', reason: 'Tub leak', dept: 'Quality', rootCause: 'Seal not seated', whys: ['Leak at seal', 'Seal not seated'], action: 'Seal press fixture corrected', preventive: 'Fixture in the PM list', owner: 'Ajay' },
    b: { date: '2026-11-25', reason: 'tub leak', dept: 'Quality', rootCause: 'Seal not seated', whys: [], action: 'Operator retrained', preventive: '', owner: 'Neha' },
    c: { date: '2026-11-22', reason: 'Scratch', dept: 'Prod', rootCause: 'Handling', whys: [], action: 'Trolley padded', preventive: '', owner: 'Ravi' },
  };
  it('what was written for this defect before comes first (newest first), no repeats', () => {
    const o = capaOptions({ reason: 'Tub leak', cat: 'Machine', hist, dept: 'Quality' });
    expect(o.causes.slice(0, 2)).toEqual(['Seal not seated', 'Leak at seal']);
    expect(o.actions.slice(0, 2)).toEqual(['Operator retrained', 'Seal press fixture corrected']);
    expect(o.owners.slice(0, 3)).toEqual(['Neha', 'Ajay', 'Ravi']);
    expect(o.preventive[0]).toBe('Fixture in the PM list');
    expect(new Set(o.causes.map((x) => x.toLowerCase())).size).toBe(o.causes.length);
  });
  it('the general options of the chosen 6M follow; a defect never seen still has options', () => {
    const o = capaOptions({ reason: 'Zzz never seen', cat: 'Material' });
    expect(o.causes).toEqual(CAT_CAUSES.Material);
    expect(o.preventive).toEqual(PREVENTIVE.slice(0, 9));
    expect(o.owners).toEqual([]);
    expect(capaOptions({ reason: 'x', cat: '' }).causes).toEqual([]);
  });
});
