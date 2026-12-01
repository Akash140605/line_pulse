// Cards side by side share their text sizes (utils/fitGroup.js) and the CAPA form's containment action (utils/capaForm.js).
import { describe, it, expect } from 'vitest';
import { groupMin, groupPut, fitShare, fitForget, fitGroupsReset } from '../src/utils/fitGroup';
import { withContainment } from '../src/utils/capaForm';

const el = () => { const st = {}; return { isConnected: true, st, style: { setProperty: (k, v) => { st[k] = v; } } }; };

describe('Live lines: one size for every card of a screen', () => {
  it('each card gets the smallest size of its group; other keys and other groups do not mix', () => {
    fitGroupsReset();
    groupPut('wall', 'vz|a', 21); groupPut('wall', 'vz|b', 14); groupPut('wall', 'hz|a', 9); groupPut('tv', 'vz|c', 5);
    expect(groupMin('wall', 'vz', 21)).toBe(14);   // Line 1 alone would be 21px: it takes Line 2's 14px
    expect(groupMin('wall', 'vz', 14)).toBe(14);
    expect(groupMin('wall', 'hz', 12)).toBe(9);
    expect(groupMin(null, 'vz', 21)).toBe(21);     // one line on the page: its own size
    expect(groupMin('wall', 'vz', null)).toBe(null);
  });
  it('a card that leaves takes its value with it; an unchanged value is not news', () => {
    fitGroupsReset();
    expect(groupPut('wall', 'vz|a', 21)).toBe(true);
    expect(groupPut('wall', 'vz|a', 21)).toBe(false);
    groupPut('wall', 'vz|b', 14);
    expect(groupPut('wall', 'vz|b', null)).toBe(true);
    expect(groupMin('wall', 'vz', 21)).toBe(21);
  });
  it('the after-draw shrink (--fit) is the smallest of the group; a card that leaves no longer pulls the others down', () => {
    fitGroupsReset();
    const a = el(), b = el(), c = el();
    fitShare('wall', 'L1|0', a, 1); fitShare('wall', 'L2|0', b, 0.8);
    expect([a.st['--fit'], b.st['--fit']]).toEqual(['0.8', '0.8']);
    fitShare(null, 'x', c, 0.7);
    expect(c.st['--fit']).toBe('0.7');
    expect(a.st['--fit']).toBe('0.8');            // a card outside the group changes nothing
    fitForget('wall', 'L2|');
    expect(a.st['--fit']).toBe('1');
    b.isConnected = false; fitShare('wall', 'L1|0', a, 0.9);
    expect(a.st['--fit']).toBe('0.9');
  });
});

describe('Daily CAPA: containment action = what the line did at once', () => {
  it('an RCA without a containment action takes the "Done at once" of the entry', () => {
    const r = withContainment({ rootCause: 'x', capa: { hall: 'H1' } }, { action: '  Adjustment done ' });
    expect(r.capa).toEqual({ hall: 'H1', correction: 'Adjustment done' });
    expect(withContainment({ rootCause: 'x' }, { action: 'Rework' }).capa).toEqual({ correction: 'Rework' });
  });
  it('one written on the CAPA form stays; nothing done at once changes nothing', () => {
    const own = { capa: { correction: 'Segregated 20 pcs' } };
    expect(withContainment(own, { action: 'Adjustment done' })).toBe(own);
    const none = { capa: { correction: '' } };
    expect(withContainment(none, { action: '  ' })).toBe(none);
    expect(withContainment(null, { action: 'x' })).toBe(null);
  });
});
