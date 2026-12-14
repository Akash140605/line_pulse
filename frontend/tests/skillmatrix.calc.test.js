import { describe, it, expect } from 'vitest';
import { SKILL_SEED, matrixSummary, personScore, trainingNeeds, skillSheet, autoLevel } from '../src/utils/skillMatrix';

// 14-12-2026: the plant's Quality Skill Matrix (Nov 2026) — every total and % as the plant's PDF
describe('Skill matrix', () => {
  it('the Nov 2026 matrix reads as the plant sheet: totals, % and level of every person', () => {
    const want = [[38, 86, 'Highly Skilled'], [40, 91, 'Highly Skilled'], [38, 86, 'Skilled'], [38, 86, 'Skilled'], [41, 93, 'Highly Skilled'], [40, 91, 'Highly Skilled'], [40, 91, 'Highly Skilled'], [35, 80, 'Skilled'], [40, 91, 'Highly Skilled'], [36, 82, 'Skilled'], [40, 91, 'Highly Skilled'], [38, 86, 'Skilled'], [40, 91, 'Highly Skilled']];
    const S = matrixSummary(SKILL_SEED);
    expect(S.n).toBe(13); expect(SKILL_SEED.skills.length).toBe(11);
    expect(S.people.map((p) => [p.score.pres, p.score.pct, p.score.level])).toEqual(want);
    expect(S.people.every((p) => p.score.req === 44)).toBe(true);
    expect(S.levels).toEqual({ 'Highly Skilled': 8, Skilled: 5, 'Semi Skilled': 0, Trainee: 0 });
  });
  it('levels, gaps and training needs', () => {
    expect([95, 90, 89, 80, 79, 60, 59].map(autoLevel)).toEqual(['Highly Skilled', 'Highly Skilled', 'Skilled', 'Skilled', 'Semi Skilled', 'Semi Skilled', 'Trainee']);
    const sk = [{ k: 'a', name: 'A', group: 'Critical' }, { k: 'b', name: 'B', group: 'Technical' }];
    const p = personScore({ req: { a: 4, b: 2 }, pres: { a: 1, b: 4 } }, sk);
    expect(p).toMatchObject({ req: 6, pres: 3, pct: 50, level: 'Trainee' });   // more than required does not count over the required
    expect(p.gaps.map((g) => g.k)).toEqual(['a']);
    const n = trainingNeeds({ skills: sk, emps: [{ id: 'x', name: 'Ram', req: { a: 4, b: 4 }, pres: { a: 2, b: 3 } }] });
    expect(n.map((g) => [g.name, g.skill, g.short])).toEqual([['Ram', 'A', 2], ['Ram', 'B', 1]]);
  });
  it('the Excel keeps the plant layout (Required / Present rows, balls, total, %, skill)', () => {
    const sh = skillSheet(SKILL_SEED);
    const r = sh.rows.find((x) => x?.[1]?.v === 'Himanshu Fonia');
    expect(r[6].v).toBe('Required Skill');
    expect(r.slice(-3).map((c) => c.v)).toEqual([44, '86%', 'Highly Skilled']);
    const pres = sh.rows[sh.rows.indexOf(r) + 1];
    expect(pres.slice(7, 9).map((c) => c.v)).toEqual(['●', '◑']);   // CT CP full, Leakage half
  });
});
