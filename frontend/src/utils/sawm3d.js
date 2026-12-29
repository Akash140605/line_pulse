/**
 * 28-12-2026 (plant: "BOM ke according ek 3D design do jis par click karne par details dikhe, alag tab"): where a BOM part sits in the 3D machine.
 * A part is found by its name; the first line that fits. SAP has no drawing, so the shapes are only representative (components/Ccm3D draws them).
 *   [key, name, system, explode direction x y z]
 */
export const SYSTEMS = { body: 'Body & lids', control: 'Controls', water: 'Water & drain', wash: 'Wash drive', spin: 'Spin drive', elec: 'Electricals', hard: 'Hardware', label: 'Labels & manual', pack: 'Packing' };
const T = [
  // packing, labels and hardware first: their names carry other parts' names ("SCREW … REAR COVER", "CARTON STICKER")
  ['boxSticker', /carton sticker/, 'pack', 0, 0, 6], ['sticker', /sticker|label|\blbl\b/, 'label', 0, 0, 5],
  ['polyLid', /polybag.*(wash|spin) cover/, 'pack', 0, 5, 0], ['polyMan', /polybag.*manual/, 'label', 0, 0, 0], ['polyPack', /polybag/, 'pack', 0, 3, 0], ['manual', /manual|guideline/, 'label', 0, 0, 0],
  ['carton', /carton/, 'pack', 0, 0, 0], ['epsB', /thermocol bottom|eps bottom/, 'pack', 0, -4, 0], ['epsT', /thermocol top|eps top/, 'pack', 0, 8, 0], ['epsS', /thermocol|\beps\b/, 'pack', 0, 9, 0],
  ['strap', /strap/, 'pack', 0, 0, 0], ['pulScrew', /^screw.*pulsator/, 'wash', 0, 6.4, 0], ['motorBolt', /motor bolt/, 'hard', 0, -3.4, 0], ['motorNut', /nut with gasket/, 'hard', 0, -4, 0], ['rearScrew', /^screw.*rear cover/, 'hard', 0, 0, -6], ['tableScrew', /^screw.*(cont(rol)? table)/, 'hard', 0, 5.2, 1], ['tubScrew', /^screw.*spin tub/, 'hard', 1.5, 5, 0],
  ['screw', /^(screw|bolt|nut)\b/, 'hard', 0, 0, 0], ['glue', /glue|grease|anabond|loctite|threadlock|acrabond/, 'hard', 0, 0, 0], ['tape', /\btape\b|foil/, 'hard', 0, 0, 0],
  // controls
  ['panelDeco', /panel (middle )?deco/, 'control', 0, 3.4, 3], ['panel', /control panel/, 'control', 0, 3.4, 0], ['knob', /^knob/, 'control', 0, 3.4, 4.6], ['timerPlate', /timer ?plate|sub asm-timer/, 'control', 0, 3.4, -1.6],
  ['timerWash', /^timer wash|wash timer/, 'control', 0, 3.4, -3], ['timerSpin', /^timer spin|spin timer/, 'control', 0, 3.4, -3], ['progSel', /program selector/, 'control', 0, 3.4, -3], ['drainSel', /selector switch|drain selector/, 'control', 0, 3.4, -3], ['switcherCover', /switcher cover/, 'elec', 0, 4.6, -2.4], ['switcher', /^switcher|safety switch/, 'elec', 0, 3.6, -2.4],
  ['wselBase', /water selector base/, 'water', 0, 4.4, -1.6], ['wsel', /water selector/, 'water', 0, 5.2, -1.6], ['pipeHolder', /pipe holder/, 'water', 0, 4.8, -3], ['backInlet', /water back inlet/, 'water', 0, 4.4, -4],
  ['hoseShort', /inlet hose[- ]*\d{2} ?mm/, 'water', 0, 5.4, -2.6], ['hoseLong', /inlet hose|water inlet pipe/, 'water', -2, 2, -4],
  // lids and body
  ['lidSpring', /spin lid spring/, 'body', 3, 5.6, 0], ['sideSpin', /spin side deco/, 'body', 2, 6.2, 0], ['sideWash', /wash side deco/, 'body', -2, 6.2, 0], ['lidSpin', /spin lid|lid.*spin/, 'body', 2, 5.6, 0], ['lidWash', /wash lid|lid.*wash|glass lid/, 'body', -2, 5.6, 0],
  ['table', /control table/, 'body', 0, 2.6, 0], ['rear', /rear cover/, 'body', 0, 0, -4.6], ['tub', /^(outer )?tub\b/, 'body', 0, 0, 0], ['base', /^base\b|bottom stand/, 'body', 0, -6.6, 0], ['stopper', /stopper/, 'body', 0, 4, 1.4], ['clasp', /clasp/, 'body', 0, 4.6, 0],
  ['airRing', /air dry ring/, 'spin', 0, 6.4, 0], ['midCover', /mid cover/, 'spin', 0, 7.6, 0], ['safety', /safety cover/, 'spin', 0, 8.6, 0],
  // water
  ['channelCover', /water channel cover/, 'water', 0, 5.4, 1], ['channel', /water channel/, 'water', 0, 4.6, 1], ['detBox', /detergent/, 'water', 0, 5, 2.4], ['mesh', /mesh/, 'water', 0, 3.8, 3.2], ['magic', /magic filter/, 'water', 0, 3.8, 2.2], ['filterCover', /filter cover/, 'water', 0, 3.8, 4], ['filterFrame', /filter/, 'water', 0, 3.8, 1.2], ['level', /water level/, 'water', 0, 4.6, 0],
  ['drainBelt', /drain belt/, 'water', 0, 0, -3.4], ['drainSpring', /spring drain pipe/, 'water', -3, 0, -3], ['drainPipe', /drain pipe|drain hose/, 'water', -2, 0, -2.4], ['dv', /dv ass|drain valve/, 'water', 0, -0.8, -3.2], ['oneway', /one way valve/, 'water', 0, -1.6, -4],
  // wash drive
  ['pulCap', /pulsator cap/, 'wash', 0, 5.6, 0], ['pulGasket', /pulsator gasket/, 'wash', 0, 4, 0], ['pulsator', /pulsator/, 'wash', 0, 4.8, 0], ['gear', /gear ?box|speed reducer|reducer/, 'wash', 0, -1.4, 0], ['belt', /v[- ]?belt/, 'wash', 0, -4.2, 0], ['motorPulley', /motor pulley/, 'wash', 0, -4.6, 0], ['motorWash', /motor wash|wash motor/, 'wash', 0, -3.2, 0],
  // spin drive
  ['balU', /balancer? upper/, 'spin', 0, 5.4, 0], ['balL', /balancer? lower/, 'spin', 0, 2, 0], ['holder', /spin tub holder/, 'spin', 0, 1.2, 0], ['seal', /sealing rubber/, 'spin', 0, 0.6, 0], ['spinTub', /spin tub/, 'spin', 0, 4.2, 0], ['bellow', /bellow/, 'spin', 0, -0.4, 0], ['shaft', /shaft/, 'spin', 0, -1.4, 0], ['brakePlate', /brake plate/, 'spin', 0, -2.2, 0], ['brakeBelt', /brake belt/, 'spin', 0, -2.2, 2], ['motorSpin', /motor spin|spin motor/, 'spin', 0, -3.4, 0], ['spring', /^spring/, 'spin', 0, -4.6, 0],
  // electricals
  ['capacitor', /capacitor/, 'elec', 0, -1, -3], ['cord', /mains cord|power cord/, 'elec', 3, 0, -3], ['fuse', /^fuse/, 'elec', 0, -1, -4.4], ['bagWire', /plastic bag wiring/, 'elec', 0, -1, -5.4], ['conn', /connector/, 'elec', 0, -1, -3.8], ['wire', /\bwire\b|harness/, 'elec', 0, -1, -2.4],
];
const BY = new Map(T.map((t) => [t[0], t]));
/** the place of a part by its name → key | '' (no place in the machine: it lies on the tray) */
export function placeOf(p) { const s = String(p?.name || '').toLowerCase().replace(/\s+/g, ' ').trim(); return T.find(([, re]) => re.test(s))?.[0] || ''; }
export const placeInfo = (key) => { const t = BY.get(key); return t ? { key, sys: t[2], ex: [t[3], t[4], t[5]] } : { key: '', sys: 'hard', ex: [0, 0, 0] }; };
/** the places that lie on the tray beside the machine: loose hardware, tapes, glue, papers */
export const TRAY = new Set(['screw', 'glue', 'tape', 'manual', 'polyMan', '']);
/** the parts of a BOM with their place: [{ p, qty, key, sys, ex, i, n }] — i of n parts on the same place */
export function assemble(rows, byId) {
  const out = (rows || []).map((r) => ({ p: byId[r.part], qty: r.qty })).filter((x) => x.p).map((x) => ({ ...x, ...placeInfo(placeOf(x.p)) }));
  const c = {}; for (const x of out) { x.i = c[x.key] || 0; c[x.key] = x.i + 1; } let slot = 0; for (const x of out) { x.n = c[x.key]; if (TRAY.has(x.key)) x.slot = slot++; } return out;
}
/** its colour in the machine, from the name; else null */
export const colourOf = (name) => { const s = String(name || '').toLowerCase(); return /burg/.test(s) ? '#7a1f33' : /\bwh(ite)?\b/.test(s) ? '#eef1f4' : /grey|gray/.test(s) ? '#8b95a1' : /black|\bbk\b/.test(s) ? '#2b2f36' : /\bblue\b|\bblu\b/.test(s) ? '#1f4e8c' : /\bred\b|maroon|\brd\b/.test(s) ? '#8f1d2c' : null; };
