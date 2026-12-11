/**
 * HVIR panel code (10-12-2026, plant: "model ke aage date or sr no. append kr den" — the tester wrote the same code,
 * the model, for every panel). Two settings, switched by the admin on the HVIR page (api/hvir.php codeFmt):
 *   'model'  — as before: the code is the model only
 *   'serial' — MODEL-LINE-DDMMYY-SERIAL, one code per panel, e.g. MWMSA140GDXKG-2-101226-0001
 * A code that does not have the serial form is read as the model only, in both settings.
 */
export const HVIR_FMTS = [['model', 'As before — model only'], ['serial', 'Model-Line-Date-Serial']];

const plain = (c) => ({ code: c, model: c.split('-')[0], line: '', date: '', serial: '', ok: false });

export function parseHvirCode(code) {
  const c = String(code ?? '').trim();
  const m = /^(.+?)-([A-Za-z0-9]{1,3})-(\d{2})(\d{2})(\d{2})-(\d{1,6})$/.exec(c);
  if (!m) return plain(c);
  const [, model, line, dd, mm, yy, serial] = m;
  if (!(+dd >= 1 && +dd <= 31 && +mm >= 1 && +mm <= 12)) return plain(c);
  return { code: c, model, line, date: `${dd}-${mm}-20${yy}`, serial, ok: true };
}

/** the code the tester should write, for the admin's example (day 'YYYY-MM-DD', serial number n) */
export function hvirCodeOf(model, line, day, n = 1) {
  const [y, mo, d] = String(day).split('-');
  return `${model}-${line}-${d}${mo}${String(y).slice(2)}-${String(n).padStart(4, '0')}`;
}

/**
 * 11-12-2026 (plant: "serial nhi aaya"): the serial of a test. The code's own serial when the tester wrote one; otherwise the
 * number the HVIR API gives each test of that assy line and day in test-time order (AutoSerialNo) — auto: true, and the code it
 * stands for (Model-Line-DDMMYY-0001). Only shown on the page: the HVIR database is never written.
 */
export function hvirSerialOf(code, line, testTime, autoNo) {
  const p = parseHvirCode(code);
  if (p.ok) return { ...p, auto: false };
  const n = Number(autoNo);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(testTime ?? ''));
  if (!(n > 0) || !m) return { ...p, auto: false };
  const ln = String(line ?? '').trim();
  return { ...p, line: ln, date: `${m[3]}-${m[2]}-${m[1]}`, serial: String(n).padStart(4, '0'), auto: true, full: hvirCodeOf(p.model, ln, `${m[1]}-${m[2]}-${m[3]}`, n) };
}
