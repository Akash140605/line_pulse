import { describe, it, expect } from 'vitest';
import { firstHours, firstHoursShown } from '../src/utils/firstHour';

// 02-12-2026: First hour production — 08:00–09:00 and 09:00–10:00, line by line; the admin chooses the hours the others see
describe('first hour production', () => {
  const lines = [
    { line: '1', ok: true, dhm: [['2026-12-02', 8, 11, 40, 0, 0, 0, 0, 12], ['2026-12-02', 8, 12, 5, 0, 0, 0, 0, 3], ['2026-12-02', 9, 11, 170], ['2026-12-02', 10, 11, 175], ['2026-12-01', 9, 11, 160]] },
    { line: '2', ok: true, dhm: [['2026-12-02', 9, 21, 150]] },
    { line: '3', ok: false, dhm: [['2026-12-02', 8, 31, 99]] },
  ];
  it('adds every model of the hour, only 08 and 09, lines that answered', () => {
    const F = firstHours(lines);
    expect(F['2026-12-02']['1']).toEqual({ 8: 45, 9: 170 });   // 16-12-2026: hour 8 = every piece before 09:00 (extra)
    expect(F['2026-12-02']['2']).toEqual({ 9: 150 });
    expect(F['2026-12-01']['1']).toEqual({ 9: 160 });
    expect(F['2026-12-02']['3']).toBeUndefined();
  });
  it('before 09:00: the whole 8 o\'clock hour, also from an answer without q45', () => {
    expect(firstHours([{ line: '1', ok: true, dhm: [['2026-12-02', 8, 11, 40, 0, 0, 0, 0]] }])['2026-12-02']['1']).toEqual({ 8: 40 });
  });
  it('the admin sees both hours; the others what is switched on', () => {
    expect(firstHoursShown('admin', { firstH8: false, firstH9: false })).toEqual([8, 9]);
    expect(firstHoursShown('management', { firstH8: true, firstH9: true })).toEqual([8, 9]);
    expect(firstHoursShown('management', { firstH8: false, firstH9: true })).toEqual([9]);
    expect(firstHoursShown('viewer', { firstH8: true, firstH9: false })).toEqual([8]);
    expect(firstHoursShown('viewer', {})).toEqual([8, 9]);
  });
});

import { hourTargetOf } from '../src/utils/firstHour';
describe('first hour: the target of 09–10', () => {
  const shift = { start: '09:00', end: '21:00', lunchStart: '13:00', lunchEnd: '13:30', breaks: [] };
  const line = { line: '1', ok: true, models: [{ mmId: 11, model: 'A' }], dhm: [['2026-12-02', 9, 11, 170], ['2026-12-02', 8, 11, 15]] };
  it('a full hour of a 20 s model = 180; no cycle or no line = no target', () => {
    expect(hourTargetOf(line, '2026-12-02', 9, { shift, targets: { 11: { cycle: 20 } } })).toBe(180);
    expect(hourTargetOf(line, '2026-12-02', 9, { shift, targets: {} })).toBeNull();
    expect(hourTargetOf({ ...line, ok: false }, '2026-12-02', 9, { shift, targets: { 11: { cycle: 20 } } })).toBeNull();
    expect(hourTargetOf(line, '2026-12-01', 9, { shift, targets: { 11: { cycle: 20 } } })).toBeNull();
  });
});
