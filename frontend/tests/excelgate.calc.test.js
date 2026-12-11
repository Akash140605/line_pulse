import { describe, it, expect } from 'vitest';
import { isExportButton } from '../src/utils/excelGate';

const b = (text, title = '', label = '') => ({ tagName: 'BUTTON', textContent: text, getAttribute: (k) => (k === 'title' ? title : k === 'aria-label' ? label : null) });
describe('Excel gate (11-12-2026)', () => {
  it('export buttons are found', () => {
    expect(isExportButton(b(' Excel '))).toBe(true);
    expect(isExportButton(b('Export Excel'))).toBe(true);
    expect(isExportButton(b('', 'Download Excel (hourly, daily …)'))).toBe(true);
    expect(isExportButton(b('', '', 'Export to Excel'))).toBe(true);
    expect(isExportButton(b('⬇ Download Excel report'))).toBe(true);
    expect(isExportButton(b(' CT summary Excel'))).toBe(true);
    expect(isExportButton(b('Download differences (Excel)'))).toBe(true);
  });
  it('buttons that read Excel stay', () => {
    expect(isExportButton(b('Excel file'))).toBe(false);
    expect(isExportButton(b('Paste from Excel'))).toBe(false);
    expect(isExportButton(b('CSV'))).toBe(false);
    expect(isExportButton(b('Upload revision (Excel)'))).toBe(false);
    expect(isExportButton(b('Import Excel / CSV'))).toBe(false);
    expect(isExportButton(b('HPR — hourly production report: the plant format, download as Excel'))).toBe(false);
    expect(isExportButton({ tagName: 'A', textContent: 'Excel', getAttribute: () => '' })).toBe(false);
  });
});
