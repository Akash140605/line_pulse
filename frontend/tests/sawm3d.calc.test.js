import { describe, it, expect } from 'vitest';
import { placeOf, placeInfo, assemble, colourOf, SYSTEMS } from '../src/utils/sawm3d';
import { SAWM_PARTS } from '../src/data/sawmParts';
// 28-12-2026 (plant: "BOM ke according 3D design, click par details")
describe('3D machine: every BOM part has its place', () => {
  it('all parts of the plant BOM are placed, each system is there', () => { const none = SAWM_PARTS.filter((t) => !placeOf({ name: t[1] })).map((t) => t[1]); expect(none).toEqual([]); expect(new Set(SAWM_PARTS.map((t) => placeInfo(placeOf({ name: t[1] })).sys))).toEqual(new Set(Object.keys(SYSTEMS))); });
  it('names that carry another part go to the right place', () => { const p = (name) => placeOf({ name });
    expect(['SCREW 4.2 X 16 MM REAR COVER', 'REAR COVER T9B9 PP WHITE', 'CARTON STICKER 168', 'CARTON BOX', 'SPRING DRAIN PIPE', 'DRAIN PIPE T1', 'SPRING (SPRING ASSY)', 'SPIN LID SPRING', 'SPIN LID', 'SPIN SIDE DECO', 'MOTOR PULLEY', 'MOTOR SPIN 45W', 'SPIN TUB HOLDER', 'SPIN TUB SEALING RUBBER', 'SPIN TUB T1/T3', 'TUB T9', 'TIMER GLUE', 'TIMER SPIN 5 MIN', 'INLET HOSE-82MM', 'INLET HOSE7.5KG-1280MM', 'PULSATOR CAP', 'PULSATOR 5 WING', 'POLYBAG 50 MICRON WASH COVER T5', 'FUSE 4 AMPERE', 'NYLON MESH MAGIC FILTER', 'ABC'].map(p))
      .toEqual(['rearScrew', 'rear', 'boxSticker', 'carton', 'drainSpring', 'drainPipe', 'spring', 'lidSpring', 'lidSpin', 'sideSpin', 'motorPulley', 'motorSpin', 'holder', 'seal', 'spinTub', 'tub', 'glue', 'timerSpin', 'hoseShort', 'hoseLong', 'pulCap', 'pulsator', 'polyLid', 'fuse', 'mesh', '']); });
  it('several parts of one place are numbered; the colour comes from the name', () => { const a = assemble([{ part: 'a', qty: 1 }, { part: 'x', qty: 1 }, { part: 'b', qty: 2 }], { a: { id: 'a', name: 'KNOB-1' }, b: { id: 'b', name: 'KNOB-2' } }); expect(a.map((x) => [x.key, x.i, x.n, x.sys])).toEqual([['knob', 0, 2, 'control'], ['knob', 1, 2, 'control']]); expect(colourOf('BASE B9 BURGUNDY PP')).toBe('#7a1f33'); expect(colourOf('SPIN SIDE DECO VOLTBEK WH T989')).toBe('#eef1f4'); expect(colourOf('V BELT')).toBe(null); });
});
