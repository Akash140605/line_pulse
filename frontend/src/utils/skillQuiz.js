/**
 * Skill quiz (15-12-2026, plant: "skill compliance me quiz daal do"). Each skill of a skill matrix has a bank of
 * multiple-choice questions; a person takes the quiz of a skill (5 questions picked from the bank), the server marks it
 * (api/skill_matrix.php — the right answers never leave the server for the quiz) and keeps the result.
 * Pass = PASS_PCT % or more. A pass can raise the person's present level of that skill (the editor decides).
 *
 * QUIZ_STARTER: a starter bank for the Quality skill matrix — general washing-machine QA points (HVIR from the limits on the
 * tester screen); the plant edits / adds its own questions in Question bank.
 */
// 15-12-2026 (plant: "har station ke char question hon, 60% total passing mark, usi ke according unskilled / semi decide
// hoga"): 4 questions a station, pass 60 %; the score sets the present level of the station (levelOf)
export const PASS_PCT = 60;
export const QUIZ_N = 4;
/** quiz % → present level 0 … 4 (4 questions: right answers = level) */
export const levelOf = (pct) => Math.max(0, Math.min(4, Math.round((Number(pct) || 0) / 25)));

const Q = (q, opts, ans) => ({ q, opts, ans });
export const QUIZ_STARTER = {
  'CT CP': [
    Q('Before inspecting a control panel (CP), what is checked first?', ['Model / part number matches the running model', 'Colour of the operator uniform', 'Line speed', 'Number of cartons'], 0),
    Q('A CP with a loose wire connector is found. What do you do?', ['Stop it, tag it NG and send it for rework', 'Pass it, the next station will fix it', 'Tighten it and pass without recording', 'Throw it in scrap'], 0),
    Q('Scratch on the CP display window beyond the limit sample is…', ['NG — reject / rework', 'OK if small', 'OK for export models', 'Not a defect'], 0),
    Q('A CP missing its model / rating sticker is:', ['NG — sticker to be put before it goes on', 'OK, the label comes later', 'OK if the model is known', 'Not checked at CP'], 0),
  ],
  Leakage: [
    Q('The leak tester shows FAIL on a unit. The right action is:', ['Hold the unit, mark NG and send it for leak rework', 'Test again until it passes', 'Pass it, leak is checked later', 'Switch the tester off'], 0),
    Q('Most common leak points on a washing machine are:', ['Drain hose / pipe joints and inlet connections', 'Top cover screws', 'Carton tape', 'Rating label'], 0),
    Q('Before the shift, the leak tester is checked with:', ['The master / reference sample (OK and NG)', 'A new unit from the line', 'Nothing — it is self-checking', 'Only the display'], 0),
    Q('After a leak rework, the unit must be:', ['Leak tested again and pass before it moves on', 'Sent on without a test', 'Packed straight away', 'Kept aside for a week'], 0),
  ],
  HVIR: [
    Q('HVIR tests the unit for:', ['Electrical safety — ground, insulation, high voltage, leakage, run', 'Water leakage', 'Paint quality', 'Packing'], 0),
    Q('On our tester, the ground (earth) resistance limit is:', ['120 mΩ or less', '10 MΩ or more', '3.5 mA or less', '1250 V'], 0),
    Q('Insulation resistance (IR at 500 V DC) must be:', ['10 MΩ or more', '120 mΩ or less', '0 Ω', '3.5 mA'], 0),
    Q('A unit fails HV (high voltage) test. What do you do?', ['Do not touch the live parts, mark NG, send for analysis — never pass it', 'Retest until pass', 'Pass it if the run test is OK', 'Remove the label'], 0),
  ],
  'LQC -01': [
    Q('LQC means:', ['Line Quality Control — checking units on the line', 'Last Quantity Count', 'Loading Quality Check of trucks', 'Lot Quantity Card'], 0),
    Q('When the same defect repeats 3 times in an hour, you should:', ['Inform the line leader / QA and stop for root cause', 'Keep reworking silently', 'Wait for the shift end', 'Change the model'], 0),
    Q('A defect found must be written in:', ['Quality entry (rework / rejection) with reason and station', 'Your personal notebook only', 'Nowhere', 'The carton'], 0),
    Q('At LQC, who decides that a doubtful unit is OK?', ['The QA inspector, against the limit sample / standard', 'The operator who made it', 'Whoever is free', 'Nobody — always pass it'], 0),
  ],
  'LQC Back': [
    Q('At LQC back, which part is checked?', ['Back panel, drain / inlet fittings, screws and labels at the back', 'Only the front display', 'Only the carton', 'Only the lid'], 0),
    Q('A missing screw at the back panel is:', ['NG — rework before moving on', 'OK if the panel looks fine', 'Only a cosmetic point', 'Allowed for 1 screw'], 0),
    Q('The rating label must show:', ['Correct model, voltage, serial and be readable', 'Only the brand', 'Only the price', 'Nothing special'], 0),
    Q('A wrong or unreadable label at the back is:', ['NG — correct label before moving on', 'OK if the front label is right', 'Customer will not see it', 'Only a cosmetic point'], 0),
  ],
  'Tub front': [
    Q('At tub front inspection you check mainly:', ['Tub / drum fitment, gaps, scratches and alignment', 'Carton print', 'Power cord length only', 'Pallet'], 0),
    Q('A crack on the tub is:', ['Critical — reject / rework, never pass', 'OK if it is small', 'Cosmetic', 'OK for display units'], 0),
    Q('Gap between tub and cabinet more than the limit means:', ['Fitment NG — send for correction', 'OK', 'Ignore', 'Only note it'], 0),
    Q('Foreign material seen inside the tub is:', ['NG — remove it and check the unit before passing', 'OK, it washes out', 'Ignore it', 'Write it after the shift'], 0),
  ],
  'Pre final': [
    Q('Pre-final inspection is done:', ['Before the final inspection — function and look of the unit', 'After dispatch', 'At the supplier', 'Only once a month'], 0),
    Q('During pre-final, a knob that does not turn freely is:', ['NG — rework', 'OK', 'Cosmetic only', 'Customer will adjust'], 0),
    Q('Who must be told when a new defect type is seen?', ['Line QA / supervisor at once', 'Nobody', 'Only the next shift', 'The driver'], 0),
    Q('At pre-final, the display / buttons are checked by:', ['Powering on and pressing every key as the checksheet says', 'Only looking at them', 'Shaking the unit', 'Asking the operator'], 0),
  ],
  Final: [
    Q('The final inspection decides:', ['Whether the unit is OK to pack and dispatch', 'The production target', 'The wage', 'The model plan'], 0),
    Q('An NG unit at final inspection goes:', ['To the rework area with an NG tag and reason', 'Into the carton', 'Back on the line without tag', 'To the store'], 0),
    Q('Final inspection is done against:', ['The checksheet / limit samples of the model', 'Memory', 'Another operator\'s opinion only', 'Nothing'], 0),
    Q('A unit passed at final with a known defect is:', ['A quality escape — never allowed', 'Fine if the target is short', 'OK for one unit', 'Allowed at night shift'], 0),
  ],
  'Final back': [
    Q('Final back inspection checks:', ['Back side: hoses, screws, labels, cord and fittings before packing', 'Only the front', 'Only the carton', 'Only the remote'], 0),
    Q('A drain hose not clamped properly is:', ['NG — leak risk, correct before packing', 'OK', 'Cosmetic', 'Customer issue only'], 0),
    Q('Serial label scanned twice by mistake means:', ['Check traceability — one serial must belong to one unit', 'Nothing', 'Throw the label', 'Pack two units'], 0),
    Q('Power cord with a cut on its sheath is:', ['NG — electrical safety risk, change the cord', 'OK if it works', 'Tape it and pass', 'Only cosmetic'], 0),
  ],
  Continuity: [
    Q('A continuity test checks that:', ['The electrical path / wiring is complete with no open circuit', 'The water flows', 'The paint is even', 'The carton is closed'], 0),
    Q('Continuity FAIL usually means:', ['Open / loose connection or wrong wiring', 'Too much water', 'Wrong carton', 'Good unit'], 0),
    Q('After a continuity failure the unit is:', ['Marked NG and sent for electrical rework', 'Passed', 'Packed', 'Scrapped at once'], 0),
    Q('Before testing, the continuity tester is checked with:', ['Its master OK / NG sample at the shift start', 'Nothing', 'Only the display', 'A unit from the line'], 0),
  ],
  Dispatch: [
    Q('At dispatch inspection you check:', ['Model, quantity, serials, carton condition and labels against the dispatch list', 'Only the truck colour', 'Only the invoice amount', 'Nothing'], 0),
    Q('A damaged carton at dispatch must be:', ['Held — repacked / checked before loading', 'Loaded as it is', 'Taped and loaded without check', 'Left outside'], 0),
    Q('FIFO in dispatch means:', ['First produced, first dispatched', 'Fast in, fast out', 'Final inspection first only', 'Fill in for others'], 0),
    Q('Units loaded must match:', ['The dispatch list / invoice — model, quantity and serials', 'Only the truck size', 'Whatever is in the store', 'The previous day list'], 0),
  ],
};

/** n questions of a skill, in a mixed order — the options keep their index (the server marks by index) */
export function pickQuestions(bank, n = QUIZ_N, rnd = Math.random) {
  const list = (bank || []).map((x, i) => ({ ...x, i }));
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list.slice(0, Math.min(n, list.length));
}
/** marks answers { questionId: optionIndex } against the bank → { n, right, pct, pass, wrong: [ids] } */
export function markQuiz(bank, answers) {
  const by = new Map((bank || []).map((x) => [x.id, x]));
  const ids = Object.keys(answers || {}).filter((id) => by.has(id));
  const wrong = ids.filter((id) => Number(answers[id]) !== Number(by.get(id).ans));
  const n = ids.length, right = n - wrong.length;
  const pct = n ? Math.round((right / n) * 100) : 0;
  return { n, right, pct, pass: n > 0 && pct >= PASS_PCT, wrong };
}
/** the starter questions a skill does not have yet (by the question text) — added to the bank as they are */
export function starterMissing(skills, bank) {
  const sb = starterBank(skills); const out = {};
  for (const [k, list] of Object.entries(sb)) {
    const have = new Set((bank?.[k] || []).map((x) => String(x.q).trim().toLowerCase()));
    const ids = new Set((bank?.[k] || []).map((x) => x.id));
    const add = list.filter((x) => !have.has(x.q.trim().toLowerCase())).map((x, i) => (ids.has(x.id) ? { ...x, id: `${x.id}s${i}` } : x));
    if (add.length) out[k] = [...(bank?.[k] || []), ...add];
  }
  return out;
}
/** the starter bank of a matrix, as stored: { skillK: [{ id, q, opts, ans }] } for the skills named in QUIZ_STARTER */
export function starterBank(skills) {
  const out = {};
  for (const s of skills || []) {
    const qs = QUIZ_STARTER[s.name]; if (!qs) continue;
    out[s.k] = qs.map((x, i) => ({ id: `${s.k}q${i + 1}`, q: x.q, opts: [...x.opts], ans: x.ans }));
  }
  return out;
}
