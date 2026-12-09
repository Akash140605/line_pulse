import { describe, it, expect } from 'vitest';
import { escState, matrixFor, peopleFor, matrixRoles, normPos, fmtMin } from '../src/utils/escalation';

const cfg = {
  matrices: { 0: { levels: [{ level: 1, boxes: [{ role: 'Operator / Supervisor' }], times: { B1: 0 } }, { level: 3, boxes: [{ role: 'Maintenance Engineer' }], times: { B1: 30 } }] },
    2: { levels: [{ level: 1, boxes: [{ role: 'Line Leader' }], times: { B1: 0 } }] } },
  people: [{ display: 'Ravi', position: ' maintenance  engineer', lines: ['2'] }, { display: 'Amit', position: 'Maintenance Engineer', lines: [] }, { display: 'Sonu', position: 'Maintenance Engineer', lines: ['3'] }],
  admins: [{ display: 'Admin' }],
};

describe('escalation people (position of a login)', () => {
  it('a role goes to the logins of that position on the line (no lines = every line)', () => {
    expect(peopleFor(cfg, 'Maintenance Engineer', 2).people.map((p) => p.display)).toEqual(['Ravi', 'Amit']);
    expect(peopleFor(cfg, 'Maintenance Engineer', '1').people.map((p) => p.display)).toEqual(['Amit']);
    expect(peopleFor(cfg, 'Maintenance Engineer', '0').people).toHaveLength(3);
  });
  it('a role nobody holds stays with the admin', () => {
    const w = peopleFor(cfg, 'Plant Head', 2);
    expect(w.fallback).toBe(true);
    expect(w.people.map((p) => p.display)).toEqual(['Admin']);
  });
  it('roles of every matrix, without repeats; positions compared without case or spaces', () => {
    expect(matrixRoles(cfg)).toEqual(['Operator / Supervisor', 'Maintenance Engineer', 'Line Leader']);
    expect(normPos('  Plant   HEAD ')).toBe('plant head');
  });
  it('the matrix of a line and the state of a breakdown', () => {
    expect(matrixFor(cfg, 2)[0].boxes[0].role).toBe('Line Leader');
    expect(matrixFor(cfg, 4)).toHaveLength(2);
    expect(escState(matrixFor(cfg, 1), 'B1', 40)).toEqual({ level: 3, told: [1, 3], next: null });
    expect(fmtMin(90)).toBe('1 hr 30 min');
  });
});
