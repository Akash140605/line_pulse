/**
 * Skill matrix / skill compliance (14-12-2026, plant: "ek skill ka yeh bhi bana do — skill compliance ka tab, manage karna,
 * update karna") — the plant's "Quality Skill Matrix" (2.a, Nov 2026): every person, the stage, qualification, experience,
 * and for every skill the required and present level as a Harvey ball (0 … 4: ○ ◔ ◑ ◕ ●).
 *   total    = Σ present ÷ Σ required (44 = 11 skills × 4)  ·  % rounded as the plant's sheet
 *   level    = Highly Skilled ≥ 90 % · Skilled ≥ 80 % · Semi Skilled ≥ 60 % · else Trainee (a person's own level written
 *              over it is kept: Himanshu Fonia 86 % = Highly Skilled in the plant's sheet)
 *   gap      = a skill whose present level is under the required one → the training need
 */
export const BALLS = ['○', '◔', '◑', '◕', '●'];
export const BALL_TEXT = ['No knowledge', 'Under training (25 %)', 'Can work under supervision (50 %)', 'Works on own (75 %)', 'Fully skilled · can train others (100 %)'];
export const LEVELS = ['Highly Skilled', 'Skilled', 'Semi Skilled', 'Trainee'];
export const autoLevel = (pct) => (pct == null ? '' : pct >= 90 ? 'Highly Skilled' : pct >= 80 ? 'Skilled' : pct >= 60 ? 'Semi Skilled' : 'Trainee');

/** { req, pres, pct (rounded %), level, auto, gaps: [{ k, name, req, pres }] } of one person */
export function personScore(e, skills) {
  let req = 0, pres = 0; const gaps = [];
  for (const s of skills) {
    const r = Number(e.req?.[s.k] ?? 4) || 0, p = Math.min(4, Number(e.pres?.[s.k] ?? 0) || 0);
    req += r; pres += Math.min(p, r || p);
    if (p < r) gaps.push({ k: s.k, name: s.name, group: s.group, req: r, pres: p });
  }
  const pct = req ? Math.round((pres / req) * 100) : null;
  const auto = autoLevel(pct);
  return { req, pres, pct, auto, level: e.level || auto, gaps };
}

/** the whole matrix: people with their score, totals, skill by skill coverage */
export function matrixSummary(m) {
  const skills = m?.skills || [];
  const people = (m?.emps || []).map((e) => ({ ...e, score: personScore(e, skills) }));
  const n = people.length;
  const req = people.reduce((a, p) => a + p.score.req, 0), pres = people.reduce((a, p) => a + p.score.pres, 0);
  const bySkill = skills.map((s) => {
    const r = people.reduce((a, p) => a + (Number(p.req?.[s.k] ?? 4) || 0), 0), q = people.reduce((a, p) => a + Math.min(Number(p.pres?.[s.k] ?? 0) || 0, Number(p.req?.[s.k] ?? 4) || 0), 0);
    return { ...s, req: r, pres: q, pct: r ? Math.round((q / r) * 100) : null, full: people.filter((p) => (Number(p.pres?.[s.k]) || 0) >= 4).length, gaps: people.filter((p) => (Number(p.pres?.[s.k]) || 0) < (Number(p.req?.[s.k] ?? 4) || 0)).length };
  });
  const lv = Object.fromEntries(LEVELS.map((l) => [l, people.filter((p) => p.score.level === l).length]));
  return { people, n, req, pres, pct: req ? Math.round((pres / req) * 100) : null, bySkill, levels: lv, gaps: people.reduce((a, p) => a + p.score.gaps.length, 0) };
}

/** the training need: every gap, biggest first */
export const trainingNeeds = (m) => matrixSummary(m).people.flatMap((p) => p.score.gaps.map((g) => ({ id: p.id, name: p.name, code: p.code, stage: p.stage, k: g.k, skill: g.name, group: g.group, req: g.req, pres: g.pres, short: g.req - g.pres })))
  .sort((a, b) => b.short - a.short || a.name.localeCompare(b.name));

/** the plant's sheet as Excel: one row for Required, one for Present per person, Harvey balls as ● ◕ ◑ ◔ ○ */
export function skillSheet(m) {
  const S = matrixSummary(m), skills = m.skills || [];
  const rows = [], merges = [];
  const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprCenter' }), T = (v) => ({ v: v ?? '', s: 'hprText' });
  const crit = skills.filter((s) => s.group === 'Critical').length;
  rows.push([{ v: `${m.title || `${m.name} Skill Matrix`} · ${m.asOf || ''}`, s: 'hprTitle' }]);
  const g0 = 7;
  rows.push([H(''), H(''), H(''), H('Critical Skill Required'), H(''), H(''), H(''), ...skills.map((s, i) => H(i === 0 ? 'Critical skills' : i === crit ? 'Technical skills' : '')), H(''), H(''), H('')]);
  rows.push(['#', 'Emp. Name', 'Emp. Code', 'Stage', 'Qualification', 'Experience', 'Skills', ...skills.map((s, i) => `Skill ${i + 1}\n${s.name}`), 'Total', '%', 'Skill'].map(H));
  merges.push('D2:G2');
  if (crit) merges.push(`${col(g0)}2:${col(g0 + crit - 1)}2`);
  if (skills.length > crit) merges.push(`${col(g0 + crit)}2:${col(g0 + skills.length - 1)}2`);
  S.people.forEach((p, i) => {
    const r = rows.length + 1;
    rows.push([C(i + 1), T(p.name), C(p.code), T(p.stage), C(p.qual), C(p.exp != null && p.exp !== '' ? `${p.exp} Years` : ''), T('Required Skill'), ...skills.map((s) => C(BALLS[Number(p.req?.[s.k] ?? 4) || 0])), C(p.score.req), C(`${p.score.pct ?? ''}%`), C(p.score.level)]);
    rows.push([C(''), C(''), C(''), C(''), C(''), C(''), T('Present Skill'), ...skills.map((s) => ({ v: BALLS[Number(p.pres?.[s.k]) || 0], s: (Number(p.pres?.[s.k]) || 0) < (Number(p.req?.[s.k] ?? 4) || 0) ? 'gLate' : 'hprCenter' })), C(p.score.pres), C(''), C('')]);
    for (const c of [0, 1, 2, 3, 4, 5, g0 + skills.length + 1, g0 + skills.length + 2]) merges.push(`${col(c)}${r}:${col(c)}${r + 1}`);
  });
  rows.push([]);
  rows.push([T('Criteria'), ...BALLS.map((b, i) => T(`${b} ${i} = ${BALL_TEXT[i]}`))]);
  rows.push([T('Level'), T('Highly Skilled ≥ 90 %'), T('Skilled ≥ 80 %'), T('Semi Skilled ≥ 60 %'), T('Trainee < 60 %')]);
  return { name: `${m.name} skill matrix`.slice(0, 31), cols: [5, 18, 10, 24, 13, 11, 14, ...skills.map(() => 9), 8, 8, 15].map((width) => ({ width })), rows, merges, freezeRow: 3, rowHeights: { 3: 60 } };
}
const col = (i) => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

/** the plant's Nov 2026 Quality matrix (2.a Quality Skill Matrix, read from its PDF; every total checks with the sheet) */
export const SKILL_SEED = {"id": "quality", "name": "Quality", "title": "Quality Skill Matrix", "asOf": "2026-11", "skills": [{"k": "s1", "name": "CT CP", "group": "Critical"}, {"k": "s2", "name": "Leakage", "group": "Critical"}, {"k": "s3", "name": "HVIR", "group": "Technical"}, {"k": "s4", "name": "LQC -01", "group": "Technical"}, {"k": "s5", "name": "LQC Back", "group": "Technical"}, {"k": "s6", "name": "Tub front", "group": "Technical"}, {"k": "s7", "name": "Pre final", "group": "Technical"}, {"k": "s8", "name": "Final", "group": "Technical"}, {"k": "s9", "name": "Final back", "group": "Technical"}, {"k": "s10", "name": "Continuity", "group": "Technical"}, {"k": "s11", "name": "Dispatch", "group": "Technical"}], "emps": [{"id": "e1", "name": "Himanshu Fonia", "code": "467131", "stage": "Control panel Inspection", "qual": "12th + ITI", "exp": 7, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 4, "s2": 2, "s3": 2, "s4": 2, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "level": "Highly Skilled"}, {"id": "e2", "name": "Dilip", "code": "5464", "stage": "Lekage Inspection", "qual": "Graduation", "exp": 7, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 4, "s2": 4, "s3": 3, "s4": 2, "s5": 3, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}}, {"id": "e3", "name": "Shaleem", "code": "467713", "stage": "Control table Inspection", "qual": "10th", "exp": 3, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 4, "s2": 3, "s3": 2, "s4": 2, "s5": 3, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}}, {"id": "e4", "name": "Warish", "code": "399097", "stage": "LQC Inspection 1", "qual": "Diploma", "exp": 1, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 2, "s2": 2, "s3": 2, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}}, {"id": "e5", "name": "Akshay", "code": "21880", "stage": "LQC Inspection 2", "qual": "12th", "exp": 4, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 4, "s2": 3, "s3": 3, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 3, "s9": 4, "s10": 4, "s11": 4}}, {"id": "e6", "name": "Naseem", "code": "150491", "stage": "Front Inspection", "qual": "10th", "exp": 3, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 4, "s2": 4, "s3": 2, "s4": 3, "s5": 3, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}}, {"id": "e7", "name": "Atul", "code": "467132", "stage": "Final Inspection", "qual": "Graduation", "exp": 5, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 4, "s2": 2, "s3": 3, "s4": 3, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}}, {"id": "e8", "name": "Nukul", "code": "468202", "stage": "Base Inspection", "qual": "12th", "exp": 1, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 2, "s2": 2, "s3": 3, "s4": 2, "s5": 2, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}}, {"id": "e9", "name": "Varish", "code": "60601", "stage": "Final Back Inspection", "qual": "12th", "exp": 3, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 4, "s2": 4, "s3": 2, "s4": 2, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}}, {"id": "e10", "name": "Rohit", "code": "367613", "stage": "Dispatch Inspection", "qual": "BA", "exp": 1.5, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 3, "s2": 2, "s3": 2, "s4": 2, "s5": 3, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}}, {"id": "e11", "name": "Dinesh", "code": "91665", "stage": "LQC Back Inspection", "qual": "ITI", "exp": 3.5, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 2, "s2": 4, "s3": 2, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}}, {"id": "e12", "name": "Mukesh", "code": "241949", "stage": "HVIR Inspection", "qual": "12th + ITI", "exp": 2, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 2, "s2": 4, "s3": 4, "s4": 2, "s5": 4, "s6": 4, "s7": 4, "s8": 2, "s9": 4, "s10": 4, "s11": 4}}, {"id": "e13", "name": "Nadeem", "code": "331516", "stage": "Pre Final Inspection", "qual": "12th", "exp": 2.5, "req": {"s1": 4, "s2": 4, "s3": 4, "s4": 4, "s5": 4, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}, "pres": {"s1": 4, "s2": 4, "s3": 4, "s4": 2, "s5": 2, "s6": 4, "s7": 4, "s8": 4, "s9": 4, "s10": 4, "s11": 4}}]};
