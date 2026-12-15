import React, { useMemo, useState } from 'react';
import { CheckCircle2, XCircle, Play, Plus, Save, Trash2, Download, BookOpen, ClipboardCheck, ListOrdered, Award, Printer } from 'lucide-react';
import { passedBest, certHtml } from '../utils/skillCert';
import { serverToday } from '../utils/serverTime';
import { api } from '../api';
import { PASS_PCT, QUIZ_N, pickQuestions, starterMissing } from '../utils/skillQuiz';
import { BALLS, personScore } from '../utils/skillMatrix';
import { BALL_TEXT } from '../utils/skillMatrix';
import { hiOf } from '../utils/skillQuizHi';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * Skill quiz (15-12-2026, plant: "skill compliance me quiz daal do") — the Quiz tab of Skill compliance:
 *   Take a quiz      person + skill → 5 questions (options in a mixed order) → marked on the server → pass ≥ 80 %
 *                    (an editor can then raise the person's present level of that skill)
 *   Question bank    the questions of every skill (admin / entry login); a starter bank for the Quality matrix
 *   Results          every quiz taken, filters, Excel
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const lbl = 'block text-fs-11 font-bold uppercase text-slate-500';
const inp = 'h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-fs-14';
const shuffle = (a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const dmyt = (s) => (s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)} ${s.slice(11, 16)}` : '');

export default function SkillQuiz({ doc, m, mid, canEdit, setDoc, onRaise }) {
  const [part, setPart] = useState('take');
  // 15-12-2026 (plant: "quiz ko Hindi English dono language me karo"): both languages, or one
  const [lang, setLang] = useState(() => { try { return localStorage.getItem('lp.quizLang') || 'both'; } catch { return 'both'; } });
  const setL = (v) => { setLang(v); try { localStorage.setItem('lp.quizLang', v); } catch { /* private mode */ } };
  const T = (en, hi) => (lang === 'hi' && hi ? <span lang="hi">{hi}</span> : lang === 'en' || !hi ? en : <>{en}<span lang="hi" className="mt-0.5 block font-normal text-slate-600">{hi}</span></>);
  const bank = doc?.quiz?.[mid]?.bank || {};
  const results = (doc?.quiz?.results || []).filter((r) => r.mid === mid);
  const skills = m?.skills || [];
  const emps = m?.emps || [];
  const [emp, setEmp] = useState('');
  const [sk, setSk] = useState('');
  const [qs, setQs] = useState(null);      // the quiz on the screen: [{ id, q, order: [option index] }]
  const [ans, setAns] = useState({});
  const [res, setRes] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  // 15-12-2026 (plant: "ek insaan sabka test dega to neeche aate jayen"): sk '__all' = every station of the matrix, 4
  // questions each, one under the other; one Submit marks each station on its own (its level set from its own score)
  const start = () => {
    if (!emp || !sk) { setMsg('Choose the person and the skill'); return; }
    const keys = sk === '__all' ? skills.map((s) => s.k).filter((k) => (bank[k] || []).length) : [sk];
    if (!keys.length || !(bank[keys[0]] || []).length) { setMsg('This skill has no questions yet — Question bank'); return; }
    setQs(keys.flatMap((k) => pickQuestions(bank[k], QUIZ_N).map((q) => ({ id: q.id, skill: k, q: q.q, opts: q.opts, hi: hiOf(q), order: shuffle(q.opts.map((_, i) => i)) }))));
    setAns({}); setRes(null); setMsg('');
    window.scrollTo?.({ top: 0 });
  };
  const submit = async () => {
    const miss = qs.findIndex((q) => ans[q.id] == null);
    if (miss >= 0) { setMsg(`Answer every question — question ${miss + 1} is left`); document.querySelector(`[data-testid=quiz-q-${miss}]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    setBusy(true); setMsg('');
    try {
      const keys = [...new Set(qs.map((q) => q.skill))];
      const out = []; let doc2 = null;
      for (const k of keys) {
        const a = Object.fromEntries(qs.filter((q) => q.skill === k).map((q) => [q.id, ans[q.id]]));
        const j = await api.skillMatrixPost({ action: 'quizresult', mid, skill: k, emp, answers: a });
        out.push(j.result); if (j.doc) doc2 = j.doc;
      }
      if (doc2) setDoc(doc2);
      setRes(keys.length > 1 ? { multi: out, emp, empName: out[0]?.empName } : out[0]);
    } catch (e) { setMsg(`Not saved: ${e.message}`); }
    setBusy(false);
  };
  const person = emps.find((e) => e.id === emp);
  const skillName = sk === '__all' ? 'All stations' : skills.find((s) => s.k === sk)?.name || '';

  // question bank (editor)
  const [bsk, setBsk] = useState(skills[0]?.k || '');
  const [edit, setEdit] = useState(null);   // the questions of bsk being edited
  const editList = edit ?? (bank[bsk] || []);
  const setQ = (i, f) => setEdit(editList.map((q, j) => (j === i ? f({ ...q, opts: [...q.opts] }) : q)));
  const saveBank = async (skill = bsk, list = editList) => {
    setBusy(true); setMsg('');
    try { const j = await api.skillMatrixPost({ action: 'quizbank', mid, skill, questions: list }); setDoc(j.doc); setEdit(null); setMsg(`Saved · ${list.length} questions`); } catch (e) { setMsg(`Not saved: ${e.message}`); }
    setBusy(false);
  };
  // 15-12-2026: 4 questions a station — the starter questions a station is short of are added to its bank (nothing replaced)
  const short = useMemo(() => starterMissing(skills, bank), [skills, bank]);
  const nShort = Object.keys(short).length;
  const loadStarter = async () => {
    const keys = Object.keys(short);
    if (!keys.length) { setMsg('Every station has its starter questions already'); return; }
    setBusy(true);
    try { let j = null; for (const k of keys) j = await api.skillMatrixPost({ action: 'quizbank', mid, skill: k, questions: short[k] }); if (j) setDoc(j.doc); setMsg(`Starter questions added to ${keys.length} station(s) — check them and change to your standard`); } catch (e) { setMsg(`Not saved: ${e.message}`); }
    setBusy(false);
  };

  // results
  const [rf, setRf] = useState({ emp: '', skill: '' });
  const shown = results.filter((r) => (!rf.emp || r.emp === rf.emp) && (!rf.skill || r.skill === rf.skill));
  const best = useMemo(() => { const o = {}; for (const r of results) { const k = `${r.emp}|${r.skill}`; if (!o[k] || r.pct > o[k].pct) o[k] = r; } return o; }, [results]);
  const excel = () => {
    const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprText' });
    downloadXlsx(buildXlsx([{ name: 'Quiz results', freezeRow: 1, cols: [18, 24, 12, 18, 8, 8, 8, 8, 14].map((width) => ({ width })),
      rows: [['Date', 'Person', 'Code', 'Skill', 'Questions', 'Right', 'Score %', 'Result', 'By'].map(H), ...shown.map((r) => [dmyt(r.at), r.empName, r.code, r.skillName, r.n, r.right, r.pct, r.pass ? 'Pass' : 'Fail', r.by].map(C))] }]), `Skill_quiz_${m?.name || mid}.xlsx`);
  };
  const tabBtn = (k, l, I) => <button key={k} type="button" onClick={() => setPart(k)} aria-pressed={part === k} className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-fs-13 font-bold ${part === k ? 'text-white' : 'border border-slate-300 bg-white text-slate-700'}`} style={part === k ? { background: '#1F3864' } : undefined} data-testid={`quiz-part-${k}`}><I size={14} aria-hidden />{l}</button>;
  // certificate (15-12-2026): a person (or everybody who passed), the skills chosen → printable A4 certificates
  const passed = useMemo(() => passedBest(results), [results]);
  const [ce, setCe] = useState('');
  const [cSk, setCSk] = useState(null);   // null = every passed skill
  const passedOf = (eid) => skills.filter((s) => passed[`${eid}|${s.k}`]);
  const certPeople = emps.filter((e) => passedOf(e.id).length);
  const certSkills = ce === '__all' ? skills.filter((s) => certPeople.some((e) => passed[`${e.id}|${s.k}`])) : ce ? passedOf(ce) : [];
  const chosen = (k) => (cSk == null ? true : cSk.includes(k));
  const togSk = (k) => setCSk((x) => { const cur = x == null ? certSkills.map((s) => s.k) : x; return cur.includes(k) ? cur.filter((y) => y !== k) : [...cur, k]; });
  const certs = (ce === '__all' ? certPeople : emps.filter((e) => e.id === ce)).map((e) => ({ name: e.name, code: e.code, id: e.id, skills: skills.filter((s) => chosen(s.k) && passed[`${e.id}|${s.k}`]).map((s) => ({ name: s.name, pct: passed[`${e.id}|${s.k}`].pct, at: passed[`${e.id}|${s.k}`].at })) })).filter((c) => c.skills.length);
  const printCerts = () => {
    const html = certHtml({ certs, matrix: m?.name || '', mid, today: serverToday(), plant: 'C8 · C3 · C2 Plants' });
    const f = document.createElement('iframe'); f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f); const w = f.contentWindow; w.document.open(); w.document.write(html); w.document.close();
    setTimeout(() => { try { w.focus(); w.print(); } catch { /* */ } setTimeout(() => f.remove(), 60000); }, 300);
  };
  const nQ = Object.values(bank).reduce((a, l) => a + (l?.length || 0), 0);

  return (
    <div className="flex flex-col gap-3" data-testid="skill-quiz">
      <div className={`${card} flex flex-wrap items-center gap-2`}>
        {tabBtn('take', 'Take a quiz', Play)}{tabBtn('results', `Results · ${results.length}`, ListOrdered)}{tabBtn('cert', 'Certificate', Award)}{canEdit && tabBtn('bank', `Question bank · ${nQ}`, BookOpen)}
        <span className="ml-auto inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Language">
          {[['both', 'English + हिंदी'], ['en', 'English'], ['hi', 'हिंदी']].map(([k, l]) => <button key={k} type="button" aria-pressed={lang === k} onClick={() => setL(k)} className={`h-9 px-3 text-fs-12 font-bold ${lang === k ? 'text-white' : 'bg-white text-slate-700'}`} style={lang === k ? { background: '#1F3864' } : undefined} data-testid={`quiz-lang-${k}`}>{l}</button>)}
        </span>
        <span className="text-fs-12 text-slate-500" title="The score sets the present level of the station: 4 right = ●, 3 = ◕, 2 = ◑, 1 = ◔, 0 = ○ — the person's skill level (Highly Skilled / Skilled / Semi Skilled / Trainee) follows from the matrix">{QUIZ_N} questions a station · pass {PASS_PCT}% · score = level <span lang="hi">({QUIZ_N} सवाल · पास {PASS_PCT}% · स्कोर से लेवल)</span></span>
      </div>
      {msg && <p role="status" className="text-fs-13 font-semibold text-amber-800">{msg}</p>}

      {part === 'take' && (
        <div className={card}>
          {!qs && (<div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[200px] flex-1"><span className={lbl}>Person</span><select value={emp} onChange={(e) => setEmp(e.target.value)} className={inp} aria-label="Person" data-testid="quiz-emp"><option value="">Choose…</option>{emps.map((e) => <option key={e.id} value={e.id}>{e.name}{e.code ? ` · ${e.code}` : ''}</option>)}</select></label>
            <label className="min-w-[200px] flex-1"><span className={lbl}>Skill</span><select value={sk} onChange={(e) => setSk(e.target.value)} className={inp} aria-label="Skill" data-testid="quiz-skill"><option value="">Choose…</option><option value="__all">All stations — full test ({skills.filter((x) => (bank[x.k] || []).length).length} × {QUIZ_N} questions)</option>{skills.map((s) => <option key={s.k} value={s.k}>{s.name} · {(bank[s.k] || []).length} questions</option>)}</select></label>
            <button type="button" onClick={start} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-fs-14 font-bold text-white" style={{ background: '#1F3864' }} data-testid="quiz-start"><Play size={15} /> Start quiz</button>
          </div>)}
          {qs && !res && (<div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline gap-2"><b className="text-fs-15 text-[#1F3864]">{person?.name} · {skillName}</b><span className="text-fs-12 text-slate-500">{Object.keys(ans).length} of {qs.length} answered</span><span className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${(Object.keys(ans).length / qs.length) * 100}%`, background: '#16A34A' }} /></span>
              <button type="button" onClick={() => setQs(null)} className="ml-auto text-fs-12 font-bold text-slate-600 underline">Cancel</button></div>
            {qs.map((q, i) => (<React.Fragment key={q.id}>
              {sk === '__all' && (i === 0 || qs[i - 1].skill !== q.skill) && (() => {
                const list = qs.filter((x) => x.skill === q.skill); const done = list.filter((x) => ans[x.id] != null).length;
                return <div className="sticky top-0 z-10 -mb-1 mt-2 flex items-center gap-2 rounded-lg px-3 py-1.5 text-white shadow-sm" style={{ background: '#1F3864' }}><b className="text-fs-14">{skills.findIndex((x) => x.k === q.skill) + 1}. {skills.find((x) => x.k === q.skill)?.name}</b><span className="ml-auto text-fs-12 font-bold" style={{ color: done === list.length ? '#86EFAC' : '#CBD5E1' }}>{done}/{list.length}</span></div>;
              })()}
              <fieldset className="rounded-lg border border-slate-200 p-3" data-testid={`quiz-q-${i}`}>
                <legend className="px-1 text-fs-14 font-bold text-slate-800" style={{ textTransform: "none" }}>{i + 1}. {T(q.q, q.hi.q)}</legend>
                <div className="mt-1 grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))' }}>
                  {q.order.map((oi) => (
                    <label key={oi} className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-fs-13 ${ans[q.id] === oi ? 'border-sky-500 bg-sky-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                      <input type="radio" name={q.id} checked={ans[q.id] === oi} onChange={() => setAns((a) => ({ ...a, [q.id]: oi }))} className="mt-0.5" /><span>{T(q.opts[oi], q.hi.opts[oi])}</span>
                    </label>))}
                </div>
              </fieldset></React.Fragment>))}
            <button type="button" disabled={busy} onClick={submit} className="inline-flex h-11 items-center justify-center gap-1.5 self-end rounded-lg px-5 text-fs-14 font-bold text-white disabled:opacity-50" style={{ background: '#15803D' }} data-testid="quiz-submit"><ClipboardCheck size={16} /> {busy ? 'Marking…' : sk === '__all' ? `Submit all ${[...new Set(qs.map((q) => q.skill))].length} stations` : 'Submit'}</button>
          </div>)}
          {res?.multi && (() => {
            const now = doc?.matrices?.[mid]?.emps?.find((e) => e.id === res.emp); const sc = now ? personScore(now, skills) : null;
            const R = res.multi.reduce((a, r) => ({ right: a.right + r.right, n: a.n + r.n }), { right: 0, n: 0 });
            return (
              <div className="flex flex-col gap-3 py-2" data-testid="quiz-result-all">
                <div className="flex flex-wrap items-center gap-3 rounded-xl px-4 py-3" style={{ background: '#F1F5F9' }}>
                  <div><b className="block text-fs-17" style={{ color: '#1F3864' }}>{res.empName} — full test</b><span className="text-fs-13 text-slate-600">{R.right} of {R.n} right · {res.multi.filter((r) => r.pass).length} of {res.multi.length} stations passed</span>
                    <span lang="hi" className="block text-fs-12 text-slate-600">{R.n} में से {R.right} सही · {res.multi.length} में से {res.multi.filter((r) => r.pass).length} स्टेशन पास</span></div>
                  {sc && <div className="ml-auto text-right"><b className="block font-mono text-[32px] leading-none" style={{ color: '#1F3864' }}>{sc.pct}%</b><span className="text-fs-13 font-bold">{sc.level}</span></div>}
                </div>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full border-collapse text-fs-13">
                    <thead><tr>{['Station', 'Right', 'Score', 'Result', 'Level'].map((h) => <th key={h} className="px-2 py-1.5 text-left text-fs-12 font-bold" style={{ background: '#1F3864', color: '#fff', textTransform: 'none' }}>{h}</th>)}</tr></thead>
                    <tbody>{res.multi.map((r, i) => (
                      <tr key={r.id} className={i % 2 ? 'bg-slate-50' : 'bg-white'}>
                        <td className="px-2 py-1 font-bold">{r.skillName}</td><td className="px-2 py-1 font-mono">{r.right}/{r.n}</td>
                        <td className="px-2 py-1 font-mono font-bold" style={{ color: r.pass ? '#15803D' : '#B91C1C' }}>{r.pct}%</td>
                        <td className="px-2 py-1"><span className="rounded px-1.5 text-fs-11 font-bold" style={r.pass ? { background: '#DCFCE7', color: '#166534' } : { background: '#FEE2E2', color: '#991B1B' }}>{r.pass ? 'PASS' : 'FAIL'}</span></td>
                        <td className="px-2 py-1"><span className="text-fs-15">{BALLS[r.prev] ?? '○'}</span> → <span className="text-fs-17" style={{ color: '#1F3864' }}>{BALLS[r.level]}</span> <span className="text-fs-11 text-slate-500">{BALL_TEXT[r.level]}</span></td>
                      </tr>))}</tbody>
                  </table>
                </div>
                <div className="flex gap-2"><button type="button" onClick={() => { setQs(null); setRes(null); setEmp(''); }} className="h-10 rounded-lg px-4 text-fs-13 font-bold text-white" style={{ background: '#1F3864' }}>Next person</button><button type="button" onClick={() => { setCe(res.emp); setCSk(null); setPart('cert'); }} className="h-10 rounded-lg border border-slate-300 px-4 text-fs-13 font-bold text-slate-700">Certificate</button></div>
              </div>);
          })()}
          {res && !res.multi && (<div className="flex flex-col items-center gap-2 py-4 text-center" data-testid="quiz-result">
            {res.pass ? <CheckCircle2 size={44} className="text-emerald-600" aria-hidden /> : <XCircle size={44} className="text-red-600" aria-hidden />}
            <b className="font-mono text-[40px] leading-none" style={{ color: res.pass ? '#15803D' : '#B91C1C' }}>{res.pct}%</b>
            <span className="text-fs-15 font-bold">{res.right} of {res.n} right · {res.pass ? 'PASS' : `FAIL (pass is ${PASS_PCT}%)`}</span>
            <span lang="hi" className="text-fs-14 font-semibold text-slate-700">{res.n} में से {res.right} सही · {res.pass ? 'पास' : `फेल (पास ${PASS_PCT}% पर)`}</span>
            <span className="text-fs-13 text-slate-600">{res.empName} · {res.skillName}</span>
            {res.level != null && (() => {
              const now = doc?.matrices?.[mid]?.emps?.find((e) => e.id === res.emp); const sc = now ? personScore(now, skills) : null;
              return (
                <div className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2" data-testid="quiz-level">
                  <span className="block text-fs-13 font-bold text-slate-800">{res.skillName}: level <span className="text-fs-17">{BALLS[res.prev] ?? '○'}</span> → <span className="text-fs-20" style={{ color: '#1F3864' }}>{BALLS[res.level]}</span> {BALL_TEXT[res.level]}</span>
                  <span lang="hi" className="block text-fs-12 text-slate-600">स्टेशन का लेवल क्विज़ के स्कोर से सेट हुआ ({res.right}/{res.n} सही)</span>
                  {sc && <span className="mt-1 block text-fs-13 font-bold" style={{ color: '#1F3864' }}>{res.empName}: {sc.pct}% · {sc.level}</span>}
                </div>);
            })()}
            <div className="mt-2 flex gap-2"><button type="button" onClick={start} className="h-10 rounded-lg border border-slate-300 px-4 text-fs-13 font-bold text-slate-700">Again</button><button type="button" onClick={() => { setQs(null); setRes(null); setEmp(''); }} className="h-10 rounded-lg px-4 text-fs-13 font-bold text-white" style={{ background: '#1F3864' }}>Next person</button></div>
          </div>)}
        </div>)}

      {part === 'results' && (
        <div className={card}>
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[180px]"><span className={lbl}>Person</span><select value={rf.emp} onChange={(e) => setRf({ ...rf, emp: e.target.value })} className={inp} aria-label="Result person"><option value="">Everybody</option>{emps.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
            <label className="min-w-[160px]"><span className={lbl}>Skill</span><select value={rf.skill} onChange={(e) => setRf({ ...rf, skill: e.target.value })} className={inp} aria-label="Result skill"><option value="">Every skill</option>{skills.map((s) => <option key={s.k} value={s.k}>{s.name}</option>)}</select></label>
            <button type="button" onClick={excel} disabled={!shown.length} data-lp-xl="keep" className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700 disabled:opacity-40"><Download size={14} /> Excel</button>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse" style={{ minWidth: 640 }} data-testid="quiz-results">
              <thead><tr>{['Date', 'Person', 'Skill', 'Score', 'Result', 'Best'].map((h) => <th key={h} className="border border-slate-300 px-2 py-1.5 text-left text-fs-12 font-bold" style={{ background: '#1F3864', color: '#fff' }}>{h}</th>)}</tr></thead>
              <tbody>{shown.slice(0, 300).map((r) => (
                <tr key={r.id}><td className="border border-slate-200 px-2 py-1 font-mono text-fs-12">{dmyt(r.at)}</td><td className="border border-slate-200 px-2 py-1 text-fs-13 font-semibold">{r.empName}<span className="ml-1 text-fs-11 text-slate-500">{r.code}</span></td>
                  <td className="border border-slate-200 px-2 py-1 text-fs-13">{r.skillName}</td><td className="border border-slate-200 px-2 py-1 text-right font-mono text-fs-13 font-bold">{r.pct}% <span className="font-normal text-slate-500">({r.right}/{r.n})</span></td>
                  <td className="border border-slate-200 px-2 py-1 text-fs-12 font-bold" style={{ color: r.pass ? '#15803D' : '#B91C1C' }}>{r.pass ? 'Pass' : 'Fail'}</td>
                  <td className="border border-slate-200 px-2 py-1 text-right font-mono text-fs-12">{best[`${r.emp}|${r.skill}`]?.pct}%</td></tr>))}
                {!shown.length && <tr><td colSpan={6} className="border border-slate-200 px-2 py-2 text-fs-13 text-slate-500">No quiz taken yet.</td></tr>}</tbody>
            </table>
          </div>
        </div>)}

      {part === 'cert' && (
        <div className={card} data-testid="quiz-cert">
          <div className="flex flex-wrap items-end gap-2">
            <label style={{ flex: '1 1 260px' }}><span className={lbl}>Person</span>
              <select value={ce} onChange={(e) => { setCe(e.target.value); setCSk(null); }} className={inp} aria-label="Certificate person" data-testid="cert-person">
                <option value="">Choose… ({certPeople.length} passed a quiz)</option>
                {certPeople.length > 1 && <option value="__all">Everybody who passed ({certPeople.length})</option>}
                {certPeople.map((e) => <option key={e.id} value={e.id}>{e.name}{e.code ? ` · ${e.code}` : ''} — {passedOf(e.id).length} skill(s)</option>)}
              </select></label>
            <button type="button" onClick={printCerts} disabled={!certs.length} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-fs-14 font-bold text-white disabled:opacity-40" style={{ background: '#1F3864' }} data-testid="cert-print"><Printer size={16} aria-hidden /> Print / PDF · {certs.length} certificate{certs.length === 1 ? '' : 's'}</button>
          </div>
          {ce ? (<>
            <span className={`${lbl} mt-3`}>Skills on the certificate <span style={{ textTransform: 'none' }}>(only skills passed with {PASS_PCT}% or more)</span></span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {skills.map((s) => {
                const ok = certSkills.some((x) => x.k === s.k); const r = ce !== '__all' ? passed[`${ce}|${s.k}`] : null; const on = ok && chosen(s.k);
                return (
                  <label key={s.k} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-fs-13 ${ok ? 'cursor-pointer' : 'opacity-50'}`} style={on ? { borderColor: '#16A34A', background: '#F0FDF4' } : { borderColor: '#CBD5E1', background: '#fff' }} title={ok ? '' : 'Not passed yet'}>
                    <input type="checkbox" disabled={!ok} checked={on} onChange={() => togSk(s.k)} data-testid={`cert-sk-${s.k}`} />
                    <span className="font-semibold">{s.name}</span>{r && <span className="font-mono text-fs-11 font-bold text-emerald-700">{r.pct}%</span>}{!ok && <span className="text-fs-11 text-slate-500">not passed</span>}
                  </label>);
              })}
            </div>
            {certs.length > 0 && <p className="mt-2 text-fs-12 text-slate-500">{certs.map((c) => `${c.name}: ${c.skills.length} skill(s)`).join(' · ')} · A4 landscape, English + हिंदी · in the print window choose "Save as PDF" for a file.</p>}
          </>) : <p className="mt-2 text-fs-13 text-slate-500">Pick a person — the certificate lists the skills they passed in the quiz, with the best score and its date. Tick only the skills you want on it.</p>}
        </div>)}

      {part === 'bank' && canEdit && (
        <div className={card}>
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[200px]"><span className={lbl}>Skill</span><select value={bsk} onChange={(e) => { setBsk(e.target.value); setEdit(null); }} className={inp} aria-label="Bank skill" data-testid="bank-skill">{skills.map((s) => <option key={s.k} value={s.k}>{s.name} · {(bank[s.k] || []).length}</option>)}</select></label>
            <button type="button" onClick={() => setEdit([...editList, { id: '', q: '', opts: ['', '', '', ''], ans: 0 }])} className="inline-flex h-10 items-center gap-1 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700" data-testid="bank-add"><Plus size={14} /> Question</button>
            <button type="button" disabled={!edit || busy} onClick={() => saveBank()} className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-fs-13 font-bold text-white disabled:opacity-40" style={{ background: '#15803D' }} data-testid="bank-save"><Save size={14} /> Save</button>
            {nShort > 0 && <button type="button" disabled={busy} onClick={loadStarter} className="ml-auto inline-flex h-10 items-center gap-1 rounded-lg px-3 text-fs-13 font-bold text-white" style={{ background: '#1F3864' }} data-testid="bank-starter"><BookOpen size={14} /> {nQ === 0 ? 'Load starter questions' : `Add starter questions · ${nShort} station(s) short`}</button>}
          </div>
          <div className="mt-3 flex flex-col gap-2">
            {editList.map((q, i) => (
              <div key={q.id || i} className="rounded-lg border border-slate-200 p-2.5">
                <div className="flex items-start gap-2"><span className="mt-2 font-mono text-fs-12 text-slate-400">{i + 1}</span>
                  <div className="flex flex-1 flex-col gap-1">
                    <textarea value={q.q} onChange={(e) => setQ(i, (x) => ({ ...x, q: e.target.value }))} rows={2} className="min-h-[44px] rounded-lg border border-slate-300 px-2 py-1 text-fs-13" aria-label={`Question ${i + 1}`} placeholder="Question (English)" />
                    <textarea lang="hi" value={q.qHi ?? hiOf(q).q} onChange={(e) => setQ(i, (x) => ({ ...x, qHi: e.target.value }))} rows={2} className="min-h-[44px] rounded-lg border border-slate-300 px-2 py-1 text-fs-13" aria-label={`Question ${i + 1} Hindi`} placeholder="सवाल (हिंदी)" />
                  </div>
                  <button type="button" onClick={() => setEdit(editList.filter((_, j) => j !== i))} className="mt-1 text-red-700" aria-label={`Remove question ${i + 1}`}><Trash2 size={16} /></button></div>
                <div className="mt-1.5 grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))' }}>
                  {[0, 1, 2, 3].map((oi) => (
                    <label key={oi} className="flex items-center gap-1.5 text-fs-12">
                      <input type="radio" name={`ans-${i}`} checked={Number(q.ans) === oi} onChange={() => setQ(i, (x) => ({ ...x, ans: oi }))} aria-label={`Right answer ${i + 1}.${oi + 1}`} title="the right answer" />
                      <span className="flex flex-1 flex-col gap-1">
                        <input value={q.opts[oi] || ''} onChange={(e) => setQ(i, (x) => { x.opts[oi] = e.target.value; return x; })} className="h-9 rounded-md border border-slate-300 px-2" placeholder={`Option ${oi + 1}${oi > 1 ? ' (optional)' : ''}`} aria-label={`Option ${i + 1}.${oi + 1}`} />
                        <input lang="hi" value={(q.optsHi || hiOf(q).opts)[oi] || ''} onChange={(e) => setQ(i, (x) => { const h = [...(x.optsHi || hiOf(x).opts)]; h[oi] = e.target.value; return { ...x, optsHi: h }; })} className="h-9 rounded-md border border-slate-300 px-2" placeholder={`विकल्प ${oi + 1} (हिंदी)`} aria-label={`Option ${i + 1}.${oi + 1} Hindi`} />
                      </span>
                    </label>))}
                </div>
              </div>))}
            {!editList.length && <p className="text-fs-13 text-slate-500">No question for this skill yet — + Question{nQ === 0 ? ', or Load starter questions' : ''}.</p>}
            <p className="text-fs-11 text-slate-500">Tick the right answer of each question. The options are shown in a mixed order in the quiz; the answers are marked on the server and are not shown to a login that cannot edit.</p>
          </div>
        </div>)}
    </div>
  );
}
