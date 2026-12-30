import { useSyncExternalStore } from 'react';
/**
 * 28-12-2026 (plant: "iske side bar me bhi do tab"): the tab of CCM that is open, shared by the page and the side menu, and whether the cost tabs show.
 */
const read = () => { try { return localStorage.getItem('ems.ccm.cost') === '1'; } catch { return false; } };
let S = { tab: read() ? 'cmp' : 'parts', cost: read() }; const L = new Set();
const put = (x) => { S = { ...S, ...x }; L.forEach((f) => f()); };
export const setCcmTab = (tab) => put({ tab });
export const setCcmCost = (cost) => { try { localStorage.setItem('ems.ccm.cost', cost ? '1' : '0'); } catch { /* storage blocked */ } put({ cost, tab: !cost && (S.tab === 'cmp' || S.tab === 'rates') ? 'parts' : S.tab }); };
export const useCcm = () => useSyncExternalStore((f) => { L.add(f); return () => L.delete(f); }, () => S);
/** [key, name] of the tabs, the same in the page and in the side menu */
export const ccmTabs = (cost) => [['parts', 'Parts'], ['3d', '3D machine'], ['3dc', '3D comparison'], ['sum', 'Summary'], ['saved', 'Saved comparisons'], ...(cost ? [['model', 'Model cost'], ['cmp', 'Rate comparison'], ['rates', 'Rates']] : [['model', 'Model BOM']])];
/** a column copied from Excel → the values, one a row ('' = an empty cell, left as it is); null = not a column */
export function pasted(text, number = true) {
  const rows = String(text || '').replace(/\r/g, '').replace(/\n+$/, '').split('\n'); if (rows.length < 2) return null;
  return rows.map((r) => { const v = r.split('\t')[0].trim(); if (!number || v === '') return v; const n = Number(v.replace(/,/g, '').replace(/\s*(g|gm|gms|pcs|nos)\.?$/i, '')); return Number.isFinite(n) && n >= 0 ? n : ''; });
}
