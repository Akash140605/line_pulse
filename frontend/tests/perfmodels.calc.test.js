// 01-12-2026: the filters above "Models · cycle time vs std" on the Performance dashboard.
import { describe, it, expect } from 'vitest';
import { filterPerfModels, PERF_MODEL_F0 } from '../src/utils/factorDash';

const M = [
  { key: '1|A', line: 1, model: 'WTT18UEA/BKSSDG5PTDA', var: 0.127, few: false },
  { key: '2|B', line: 2, model: 'WTT80DGRG', var: 0.064, few: false },
  { key: '2|C', line: 2, model: 'SD140NBTS', var: -0.002, few: false },
  { key: '2|D', line: 2, model: 'RMSA1005', var: 0.004, few: false },     // within 0.5 %: green, "on std"
  { key: '1|E', line: 1, model: 'ES-SD120NB', var: null, few: true },
];
const CO = { 'WTT18UEA/BKSSDG5PTDA': 'VOLTAS', WTT80DGRG: 'VOLTAS', SD140NBTS: 'SHARP', RMSA1005: 'REALME', 'ES-SD120NB': '' };
const co = (m) => CO[m] || '';
const keys = (f) => filterPerfModels(M, { ...PERF_MODEL_F0, ...f }, co).map((m) => m.key);

describe('Performance dashboard: model filters', () => {
  it('nothing set: every model but the too-few ones (hidden by default, 02-12-2026), in the order given', () => {
    expect(keys({})).toEqual(['1|A', '2|B', '2|C', '2|D']);
    expect(keys({ few: true })).toEqual(['1|A', '2|B', '2|C', '2|D', '1|E']);
  });
  it('line, company (a model without one is "—"), and a part of the model or company name', () => {
    expect(keys({ line: '2' })).toEqual(['2|B', '2|C', '2|D']);
    expect(keys({ company: 'VOLTAS' })).toEqual(['1|A', '2|B']);
    expect(keys({ company: '—', few: true })).toEqual(['1|E']);
    expect(keys({ q: 'sd1', few: true })).toEqual(['2|C', '1|E']);
    expect(keys({ q: ' sharp ' })).toEqual(['2|C']);
    expect(keys({ line: '1', company: 'VOLTAS' })).toEqual(['1|A']);
  });
  it('slower than std = the red rows (> 0.5 %); on std or faster = the green ones; too few qty are in neither', () => {
    expect(keys({ show: 'slow' })).toEqual(['1|A', '2|B']);
    expect(keys({ show: 'ok' })).toEqual(['2|C', '2|D']);
  });
  it('hide too few qty', () => {
    expect(keys({ few: false })).toEqual(['1|A', '2|B', '2|C', '2|D']);
  });
});
