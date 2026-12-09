/**
 * 07-12-2026: the plant's own lists for a rework / rejection row (Quality entry, the many-hours grid, Quality verification).
 * Department: only these ten (09-12-2026: IQC added). Defect type (category): only these five.
 * Older names (Prod, Maint, Assy …) still read: they are shown as the nearest name of the list.
 */
export const RW_DEPTS = ['Production Assy', 'Moulding QA', 'Moulding Production', 'Supplier', 'IQC', 'Purchase', 'Moulding Store', 'Kitting Store', 'Maintenance', 'Sub Assy'];
export const RW_CATS = ['Part', 'Process', 'Sub Assy', 'Moulding', 'Printing'];

const DEPT_OLD = {
  prod: 'Production Assy', production: 'Production Assy', 'production assy': 'Production Assy', assy: 'Production Assy', 'assembly': 'Production Assy',
  maint: 'Maintenance', maintenance: 'Maintenance',
  'sub assy': 'Sub Assy', 'sub-assy': 'Sub Assy', subassy: 'Sub Assy',
  'moulding qa': 'Moulding QA', 'moulding production': 'Moulding Production', 'moulding prod': 'Moulding Production',
  supplier: 'Supplier', iqc: 'IQC', 'incoming quality': 'IQC', purchase: 'Purchase', 'sqa / purchase': 'Purchase',
  'moulding store': 'Moulding Store', 'plastic store': 'Moulding Store', 'kitting store': 'Kitting Store',
};
const CAT_OLD = { part: 'Part', process: 'Process', 'sub assy': 'Sub Assy', 'sub-assy': 'Sub Assy', moulding: 'Moulding', printing: 'Printing', assy: 'Process', production: 'Process' };
const low = (s) => String(s ?? '').trim().toLowerCase();

/** a department as a name of the list ('' when it is not one of them: then it is chosen by hand) */
export const rwDept = (d) => DEPT_OLD[low(d)] || '';
/** a defect type as a name of the list ('' when it is not one of them) */
export const rwCat = (c) => CAT_OLD[low(c)] || '';
/** a saved department kept only when it is (or reads as) one of the ten — Quality, Engineering … → '' (chosen again) */
export const rwKeep = (d) => (RW_DEPTS.includes(d) ? d : rwDept(d));
