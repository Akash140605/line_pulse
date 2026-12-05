import { describe, it, expect } from 'vitest';
import { cmRows, cmTypeOf, CM_TYPES } from '../src/utils/counterMeasure';

// 05-12-2026: the plant's Counter measure sheet (Counter_measure_format.ppt) filled from an RCA
describe('Counter measure sheet', () => {
  const rec = {
    date: '2026-12-04', line: 1, kind: 'rework', reason: 'Wash timer not work', dept: 'Quality', cat: 'Machine',
    whys: ['Timer dead', 'Buzzer issue', '', 'Supplier lot'], rootCause: 'Supplier timer lot bad', action: 'Lot replaced', preventive: 'IQC check of timers',
    owner: 'QA head', targetDate: '2026-12-10', status: 'submitted',
    capa: { correction: 'Change timer', problem: '', cmPart: 'Timer', cmHold: 'Lot on hold', cmInspect: 'No timer test at IQC', cmBefore: 'No check', cmAfter: '100% check', cmAfterQty: '0', implemented: 'yes', verifiedBy: 'Ravi', verifyDate: '2026-12-12', caResp: '' },
  };
  const F = cmRows(rec, { model: 'WTT18UEA/BKSSDG5PTDA', customer: 'Voltas', qty: 4, unit: 'pcs', stage: 'Functional' });
  it('the head: line, model, customer, date, quantity, stage; verification OK from the CAPA form', () => {
    expect([F.line, F.model, F.customer, F.prodDate, F.qty, F.stage]).toEqual(['Line 1', 'WTT18UEA/BKSSDG5PTDA', 'Voltas', '04-12-2026', '4', 'Functional']);
    expect([F.result, F.verifiedBy]).toEqual(['OK', 'Ravi · 12-12-2026']);
  });
  it('issue written from the reason, quantity and model when the CAPA form has none', () => {
    expect(F.issue).toBe('Wash timer not work — 4 on WTT18UEA/BKSSDG5PTDA');
  });
  it('problem & reason: 4M, 5 whys at least (the gaps kept), inspection failure', () => {
    expect([F.cat, F.rootCause, F.whys.length, F.whys[2], F.whys[3], F.inspect]).toEqual(['Machine', 'Supplier timer lot bad', 5, '', 'Supplier lot', 'No timer test at IQC']);
  });
  it('counter measure: temp = containment, hold, radical = corrective + preventive, before / after, target, status, after qty', () => {
    expect(F.temp).toBe('Change timer');
    expect(F.hold).toBe('Lot on hold');
    expect(F.radical).toBe('Lot replaced\nPreventive: IQC check of timers');
    expect([F.before, F.after, F.target, F.status, F.afterQty, F.part]).toEqual(['No check', '100% check', '10-12-2026', 'Submitted\nQA head', '0', 'Timer']);
  });
  it('defect type: chosen on the sheet, else from the department / 6M', () => {
    expect(F.type).toBe('Process');                                          // Quality + Machine
    expect(cmRows({ ...rec, capa: { cmType: 'Moulding' } }).type).toBe('Moulding');
    expect(cmTypeOf('Moulding QA', 'Material')).toBe('Moulding');
    expect(cmTypeOf('Kitting Store', '')).toBe('Part');
    expect(cmTypeOf('', 'Material')).toBe('Part');
    expect(cmTypeOf('HR', 'Environment')).toBe('Others');
    expect(CM_TYPES).toEqual(['Process', 'Part', 'Moulding', 'Others']);
  });
  it('result NG when not (or partly) implemented; idle time in min', () => {
    const N = cmRows({ ...rec, capa: { implemented: 'partly' } }, { qty: 35, unit: 'min' });
    expect([N.result, N.qty]).toEqual(['NG', '35 min']);
    expect(cmRows({ ...rec, capa: { implemented: 'no', cmResult: 'OK' } }).result).toBe('OK');   // the sheet's own result wins
  });
});
