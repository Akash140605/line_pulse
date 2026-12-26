/**
 * How the budget pages write a figure (26-12-2026, plant: "system clean and formatting standard way me"): one place, so every page is the same.
 *   ₹ 13,134 · ₹ 509.47 (a rate) · 1,23,456 · 101.5 · 26-12 · 26-12-2026 · Dec-26
 */
const n = (v) => Number(v) || 0;
export const i0 = (v) => Math.round(n(v)).toLocaleString('en-IN');
export const f1 = (v) => n(v).toLocaleString('en-IN', { maximumFractionDigits: 1 });
export const r2 = (v) => n(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const rs0 = (v) => `₹ ${i0(v)}`;
export const rs2 = (v) => `₹ ${r2(v)}`;
export const dm = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}` : '');
export const dmy = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : '');
export const wd2 = (d) => ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][new Date(`${d}T00:00:00`).getDay()];
