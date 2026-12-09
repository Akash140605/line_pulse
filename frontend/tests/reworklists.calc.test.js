import { describe, it, expect } from 'vitest';
import { RW_DEPTS, RW_CATS, rwDept, rwCat } from '../src/utils/reworkLists';
import { gridProblems } from '../src/utils/reworkGrid';

describe('rework lists (07-12-2026)', () => {
  it('the nine departments and five defect types', () => {
    expect(RW_DEPTS).toEqual(['Production Assy', 'Moulding QA', 'Moulding Production', 'Supplier', 'IQC', 'Purchase', 'Moulding Store', 'Kitting Store', 'Maintenance', 'Sub Assy']);
    expect(RW_CATS).toEqual(['Part', 'Process', 'Sub Assy', 'Moulding', 'Printing']);
  });
  it('old names read as the list names, others are chosen by hand', () => {
    expect(rwDept('Prod')).toBe('Production Assy');
    expect(rwDept('Maint')).toBe('Maintenance');
    expect(rwDept(' moulding qa ')).toBe('Moulding QA');
    expect(rwDept('Plastic Store')).toBe('Moulding Store');
    expect(rwDept('Quality')).toBe('');
    expect(rwDept('')).toBe('');
    expect(rwCat('Assy')).toBe('Process');
    expect(rwCat('printing')).toBe('Printing');
    expect(rwCat('Kitting Store')).toBe('');
  });
  it('grid: a row without a department is stopped when a department rule is given', () => {
    const g = [{ id: 'a', station: 'FQC', reason: 'Dirty', q: { 9: '1' }, dis: {} }];
    expect(gridProblems(g, {}, {}, () => '').map((p) => p.text)).toEqual(['Row 1: choose the department']);
    expect(gridProblems(g, {}, {}, () => 'Supplier')).toEqual([]);
    expect(gridProblems([{ ...g[0], dept: 'Purchase' }], {}, {}, () => '')).toEqual([]);
    expect(gridProblems(g)).toEqual([]);
  });
});

import { deptName } from '../src/utils/lossan';
describe('Production Assy counts under the Prod login (07-12-2026)', () => {
  it('alias', () => {
    expect(deptName('Production Assy')).toBe('Prod');
    expect(deptName('Maintenance')).toBe('Maint');
    expect(deptName('Purchase')).toBe('Purchase');
  });
});

import { rwKeep } from '../src/utils/reworkLists';
describe('a saved department is kept only when it is one of the nine (07-12-2026)', () => {
  it('Quality is not a default any more', () => {
    expect(rwKeep('Quality')).toBe('');
    expect(rwKeep('Engineering')).toBe('');
    expect(rwKeep('Purchase')).toBe('Purchase');
    expect(rwKeep('Prod')).toBe('Production Assy');
    expect(rwKeep('')).toBe('');
  });
  it('IQC is a department of the list (09-12-2026)', () => { expect(rwDept('iqc')).toBe('IQC'); expect(rwDept(' IQC ')).toBe('IQC'); });
});
