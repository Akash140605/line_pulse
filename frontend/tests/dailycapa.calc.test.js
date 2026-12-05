import { describe, it, expect } from 'vitest';
import { capaGroups, CAPA_VIEWS } from '../src/utils/capaGroups';

// 05-12-2026: Daily CAPA — the range grouped by day, department, 6M category, stage or model; All / Top 5 in each group
const T = (reason, value, { dis = 0, stages = {}, models = {}, dept = 'Quality', cat = '' } = {}) => ({ kind: 'rework', reason, value, dis, dept, cat, stages: new Map(Object.entries(stages)), models: new Map(Object.entries(models)) });
const days = [
  { date: '2026-12-04', made: 1829, every: [T('Wash timer not work', 4, { stages: { Functional: 4 }, models: { A: 4 } }), T('Glass fitment', 5, { dept: 'Sub Assy', stages: { 'Pre-Final': 3, Functional: 2 }, models: { B: 5 }, dis: 2 })] },
  { date: '2026-12-03', made: 1700, every: [T('Drain leak', 3, { stages: { Leakage: 3 }, models: { A: 3 }, cat: 'Material' }), T('Scratch', 1, { stages: { Functional: 1 }, models: { A: 1 } }), T('Dent', 1), T('Gap', 1), T('Noise', 1), T('Loose', 1)] },
];
describe('Daily CAPA views', () => {
  it('views offered', () => { expect(CAPA_VIEWS.map((v) => v[0])).toEqual(['day', 'dept', 'cat', 'stage', 'model']); });
  it('day by day: newest day first, most first inside, top 5 per day', () => {
    const g = capaGroups(days, 'day', true);
    expect(g.map((x) => x.key)).toEqual(['2026-12-04', '2026-12-03']);
    expect(g[0].list.map((x) => x.t.reason)).toEqual(['Glass fitment', 'Wash timer not work']);
    expect([g[1].n, g[1].list.length, g[0].made]).toEqual([6, 5, 1829]);
  });
  it('department: the biggest department first, each row keeps its day', () => {
    const g = capaGroups(days, 'dept', false);
    expect(g.map((x) => [x.key, x.total])).toEqual([['Quality', 12], ['Sub Assy', 5]]);
    expect(g[0].list[0]).toMatchObject({ date: '2026-12-04', value: 4 });
  });
  it('stage: a defect seen at two stages is one row per stage, its dismantle shared', () => {
    const g = capaGroups(days, 'stage', false);
    const fn = g.find((x) => x.key === 'Functional');
    expect(fn.total).toBe(7);                                                 // 4 + 2 + 1
    const glass = g.find((x) => x.key === 'Pre-Final').list[0];
    expect([glass.value, glass.dis, glass.part]).toEqual([3, 1, 'Pre-Final']);
    expect(g.find((x) => x.key === 'No stage').n).toBe(4);
  });
  it('category: the RCA category, else the one written, else the one guessed', () => {
    const g = capaGroups(days, 'cat', false, (date, t) => (t.reason === 'Scratch' ? { cat: 'Machine' } : null));
    expect(g.find((x) => x.key === 'Material').list.map((x) => x.t.reason)).toContain('Drain leak');
    expect(g.find((x) => x.key === 'Machine').list[0].t.reason).toBe('Scratch');
  });
  it('model: one row per model', () => {
    const g = capaGroups(days, 'model', false);
    expect(g.find((x) => x.key === 'A').total).toBe(8);
    expect(g.find((x) => x.key === 'No model').n).toBe(4);
  });
});
