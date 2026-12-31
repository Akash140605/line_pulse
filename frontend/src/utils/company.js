/**
 * 31-12-2026: ONE name per company. The four line databases (read only) and the Model master hold the same brand with several
 * spellings — KENSTAR 23,068 and KANSTAR 10,564 pieces since April were two customers in the customer-wise production, TELSTONE / TELESTONE,
 * TECHON / TECHCON, HISENSN / HISENSE the same. Every table and report that adds up by company takes the name from here; the names in
 * the databases and in the master stay as they are, and the cycle-time matching does not use this list.
 */
const SAME = {
  KANSTAR: 'KENSTAR', KARSTAR: 'KENSTAR', TELSTONE: 'TELESTONE', TECHON: 'TECHCON', HISENSN: 'HISENSE', BOSH: 'BOSCH', TOMASHHI: 'TOMASHI', VSTAR: 'VESTAR',
  RENTMOJO: 'RENT MOJO', BLACKWAVE: 'BLACK WAVE', MOONAIR: 'MOON AIR', NETVISION: 'NET VISION', 'V G': 'VG', 'C.G': 'CG', 'C.G.': 'CG',
  'WHAITE WESTINGHOUSE': 'WHITE WESTINGHOUSE', 'WHITE WESTING HOUSE': 'WHITE WESTINGHOUSE',
};
/** 'Kanstar ' → 'KENSTAR' ('' stays '') */
export const companyName = (s) => { const k = String(s ?? '').trim().replace(/\s+/g, ' ').toUpperCase(); return SAME[k] || k; };
