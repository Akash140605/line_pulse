import { it, expect } from 'vitest';
import { QUIZ_STARTER, levelOf, starterMissing } from '../src/utils/skillQuiz';
import { QUIZ_HI } from '../src/utils/skillQuizHi';
it('every station 4+ questions, Hindi for all', () => {
  for (const [k, l] of Object.entries(QUIZ_STARTER)) expect([k, l.length >= 4]).toEqual([k, true]);
  const miss = Object.values(QUIZ_STARTER).flat().filter((q) => !QUIZ_HI[q.q] || QUIZ_HI[q.q][1].length !== q.opts.length).map((q) => q.q);
  expect(miss).toEqual([]);
  expect([0, 25, 50, 75, 100].map(levelOf)).toEqual([0, 1, 2, 3, 4]);
  const m = starterMissing([{ k: 's1', name: 'CT CP' }], { s1: QUIZ_STARTER['CT CP'].slice(0, 3).map((x, i) => ({ id: `s1q${i + 1}`, ...x })) });
  expect(m.s1.length).toBe(4); expect(new Set(m.s1.map((x) => x.id)).size).toBe(4);
});
