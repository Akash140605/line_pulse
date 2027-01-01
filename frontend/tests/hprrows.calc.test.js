import { describe, it, expect } from 'vitest';
import { REPORTS } from '../src/utils/reportDefs';

// 09-12-2026: the HPR table on the Reports page = the summary of the HPR Excel
describe('HPR rows on the Reports page', () => {
  const hpr = REPORTS.find((r) => r.id === 'hpr');
  const h = (hour, qty, target, extra = {}) => ({ hour, qty, target, workMin: 60, workSec: 3600, reasons: [], ...extra });
  const H = [{ date: '2026-12-01', lines: [{ line: '1', mp: 100, hrs: 11.3, rate: 65, otX: 2, hours: [
    h(8, 20, null, { early: true, workSec: 0, workMin: 0 }), h(9, 100, 90), h(10, 80, 90, { workSec: 1800, workMin: 30, reasons: [{ min: 10 }] }),
  ] }] }];
  const [r] = hpr.rows({ H });
  it('Work hrs = the hours really worked, not the shift window', () => expect(r.hrs).toBe(1.5));
  // 01-01-2027: Gap and % Ach count the 08–09 pieces too — as the Excel's summary (Prod − Tgt, Prod ÷ Tgt) and Plant Efficiency
  it('Prod = every piece; Gap and % Ach count the 08–09 pieces too', () => {
    expect(r.prod).toBe(200); expect(r.tgt).toBe(180); expect(r.gap).toBe(20); expect(r.ach).toBe(111.1);
  });
  it('I/T and Loss ₹ as the Excel', () => {
    expect(r.itMin).toBe(Math.round((60 / 90 * 10 + 30 / 90 * -10) * 10) / 10);
    expect(r.reasons).toBe(1);
  });
});
