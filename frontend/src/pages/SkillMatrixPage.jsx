import React, { useEffect, useMemo, useState } from 'react';
import { Download, GraduationCap, History, ListChecks, Pencil, Plus, Save, Trash2, Users, X, HelpCircle, ClipboardList } from 'lucide-react';
import SkillQuiz from '../components/SkillQuiz';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { useAuth } from '../components/AuthGate';
import { useOleLines } from '../components/OleParts';
import SkillRevisions from '../components/SkillRevisions';
import { BALL_TEXT, LEVELS, matrixSummary, trainingNeeds, skillSheet, SKILL_SEED, personScore } from '../utils/skillMatrix';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';

/**
 * Skill compliance (14-12-2026, plant: "ek skill ka yeh bhi bana do — skill compliance ka tab dekar, isko manage karna,
 * update karna") — the plant's Quality Skill Matrix (2.a, Nov 2026) on the screen: every person with stage, qualification,
 * experience and the Harvey ball of every skill (required / present), total, % and level; edit mode (click a ball to
 * change it, add / remove people and skills, a level of one's own), the training needs (every gap), a record of every
 * month and the Excel in the plant's layout. Store 'skill_matrix' (api/skill_matrix.php).
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const TH = { background: '#1F3864', color: '#FFFFFF' };
const th = 'border border-slate-300 px-1.5 py-1 text-fs-12 font-bold';
const td = 'border border-slate-200 px-1.5 py-1 text-fs-12';
const lbl = 'block text-fs-11 font-bold uppercase text-slate-500';
const inp = 'h-8 w-full rounded-md border border-slate-300 px-1.5 text-fs-12';
const LV_STYLE = { 'Highly Skilled': { background: '#DCFCE7', color: '#166534' }, Skilled: { background: '#DBEAFE', color: '#1E3A8A' }, 'Semi Skilled': { background: '#FEF3C7', color: '#92400E' }, Trainee: { background: '#FEE2E2', color: '#991B1B' } };
const pctColor = (p) => (p == null ? '#64748B' : p >= 90 ? '#15803D' : p >= 80 ? '#1D4ED8' : p >= 60 ? '#B45309' : '#B91C1C');
const monthName = (m) => (m ? new Date(`${m}-01T00:00:00`).toLocaleString('en-IN', { month: 'short', year: 'numeric' }) : '');

/** a Harvey ball: 0 empty … 4 full */
export function Ball({ v = 0, size = 18, gap = false }) {
  const r = size / 2 - 1.5, c = size / 2, a = (Math.min(4, Math.max(0, v)) / 4) * 2 * Math.PI;
  const x = c + r * Math.sin(a), y = c - r * Math.cos(a);
  const fill = gap ? '#DC2626' : '#3F3F46';
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`${v} of 4`} role="img" style={{ display: 'inline-block', verticalAlign: 'middle' }}>
      <circle cx={c} cy={c} r={r} fill="#fff" stroke={fill} strokeWidth="1.4" />
      {v >= 4 ? <circle cx={c} cy={c} r={r} fill={fill} /> : v > 0 ? <path d={`M${c},${c} L${c},${c - r} A${r},${r} 0 ${v > 2 ? 1 : 0} 1 ${x},${y} Z`} fill={fill} /> : null}
    </svg>
  );
}

const asObj = (x) => (x && !Array.isArray(x) ? x : {});
let seq = 0;
const newId = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

export default function SkillMatrixPage() {
  const me = useAuth() || {};
  const canEdit = me.role === 'admin' || (me.role === 'management' && !!me.oleEdit);
  const today = serverToday();
  const [doc, setDoc] = useState(null);
  const [mid, setMid] = useState('quality');
  const [m, setM] = useState(null);        // the matrix on the screen (a copy while editing)
  const [edit, setEdit] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState('matrix');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [lvF, setLvF] = useState('all');
  // 15-12-2026 (plant: "isme line-wise ka option de do"): the people of one line — the counts and % above follow it
  const LINES = useOleLines();
  const [lnF, setLnF] = useState('all');
  const [sort, setSort] = useState('order');
  const [view, setView] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 760 ? 'cards' : 'table'));
  const [person, setPerson] = useState(null);   // the person being updated in the panel (a copy)

  const load = () => api.skillMatrix().then((j) => setDoc(j?.doc || { matrices: {} })).catch((e) => setMsg(`Skill matrix could not be read: ${e.message}`));
  useEffect(() => { load(); }, []);
  const mats = asObj(doc?.matrices);
  useEffect(() => { if (!dirty) setM(mats[mid] ? JSON.parse(JSON.stringify(mats[mid])) : null); }, [doc, mid]); // eslint-disable-line react-hooks/exhaustive-deps

  const mView = useMemo(() => (m && lnF !== 'all' ? { ...m, emps: (m.emps || []).filter((e) => (lnF === 'none' ? !e.line : String(e.line || '') === lnF)) } : m), [m, lnF]);
  const S = useMemo(() => (mView ? matrixSummary(mView) : null), [mView]);
  const lineCount = (l) => (m?.emps || []).filter((e) => (l === 'none' ? !e.line : String(e.line || '') === l)).length;
  const change = (fn) => { setM((x) => { const y = JSON.parse(JSON.stringify(x)); fn(y); return y; }); setDirty(true); };
  const save = async (mm = m, what = 'saved') => {
    setMsg('Saving…');
    try { const j = await api.skillMatrixPost({ action: 'save', matrix: mm, what }); setDoc(j.doc); setDirty(false); setMsg(`Saved · ${mm.name} · ${mm.emps.length} people`); } catch (e) { setMsg(`Not saved: ${e.message}`); }
  };
  const startSeed = () => save({ ...SKILL_SEED, history: [] }, 'started from the plant file (Nov 2026)');
  const newMatrix = () => {
    const name = window.prompt('Name of the new skill matrix (department), e.g. Production, Maintenance'); if (!name) return;
    const id = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30) || newId('m');
    const mm = { id, name: name.trim(), title: `${name.trim()} Skill Matrix`, asOf: today.slice(0, 7), skills: [{ k: 's1', name: 'Skill 1', group: 'Critical' }], emps: [], history: [] };
    setMid(id); setM(mm); setEdit(true); setDirty(true);
  };
  const cycle = (e, k, f) => change((x) => { const p = x.emps.find((y) => y.id === e.id); p[f] = p[f] || {}; const v = Number(p[f][k] ?? (f === 'req' ? 4 : 0)); p[f][k] = (v + 1) % 5; });
  const snapshot = async () => {
    const month = m.asOf || today.slice(0, 7);
    const SA = matrixSummary(m);   // every line, whatever line is picked on the screen
    const h = { month, at: today, by: me.user || '', pct: SA.pct, n: SA.n, people: Object.fromEntries(SA.people.map((p) => [p.id, p.score.pct])) };
    const mm = { ...m, history: [...(m.history || []).filter((x) => x.month !== month), h].sort((a, b) => a.month.localeCompare(b.month)) };
    setM(mm); await save(mm, `month record ${month}`);
  };
  const excel = () => downloadXlsx(buildXlsx([skillSheet(m), needsSheet(m)]), `${m.title || m.name} ${m.asOf || ''}.xlsx`);
  const needsSheet = (mm) => {
    const H = (v) => ({ v, s: 'hprHead' }), C = (v) => ({ v: v ?? '', s: 'hprText' });
    return { name: 'Training needs', freezeRow: 1, cols: [20, 10, 24, 18, 10, 10, 10, 10].map((width) => ({ width })),
      rows: [['Name', 'Code', 'Stage', 'Skill', 'Group', 'Required', 'Present', 'Short by'].map(H), ...trainingNeeds(mm).map((g) => [g.name, g.code, g.stage, g.skill, g.group, g.req, g.pres, g.short].map(C))] };
  };

  if (!doc) return <div className="p-3 text-fs-13 text-slate-500">Reading the skill matrix…</div>;
  const people = (S?.people || []).filter((p) => (!q || `${p.name} ${p.code} ${p.stage}`.toUpperCase().includes(q.toUpperCase())) && (lvF === 'all' || (lvF === 'gap' ? p.score.gaps.length > 0 : p.score.level === lvF)))
    .sort((a, b) => (sort === 'low' ? (a.score.pct ?? 0) - (b.score.pct ?? 0) : sort === 'high' ? (b.score.pct ?? 0) - (a.score.pct ?? 0) : sort === 'name' ? a.name.localeCompare(b.name) : 0));
  const savePerson = async () => {
    const mm = { ...m, emps: m.emps.some((e) => e.id === person.id) ? m.emps.map((e) => (e.id === person.id ? person : e)) : [...m.emps, person] };
    setM(mm); setPerson(null); await save(mm, `updated ${person.name}`);
  };
  const skills = m?.skills || [];

  return (
    <div className="flex flex-col gap-3 p-2" data-testid="skillmx">
      <div className={`${card} flex flex-wrap items-center gap-2`}>
        <GraduationCap size={20} className="text-[#1F3864]" aria-hidden />
        <div className="min-w-0 flex-1">
          <b className="block text-fs-17 text-[#1F3864]">Skill compliance — skill matrix</b>
          <span className="inline-flex flex-wrap items-center gap-1.5 text-fs-12 text-slate-500">required vs present skill of every person ·{[4, 3, 2, 1, 0].map((v) => <span key={v} className="inline-flex items-center gap-0.5"><Ball v={v} size={13} />{v * 25}%</span>)}· Highly Skilled ≥ 90 % · Skilled ≥ 80 %</span>
        </div>
        {Object.keys(mats).length > 0 && <select value={mid} onChange={(e) => { if (dirty && !window.confirm('Changes not saved — leave them?')) return; setDirty(false); setEdit(false); setMid(e.target.value); }} className="h-9 rounded-md border border-slate-300 px-2 text-fs-13 font-bold" aria-label="Matrix">
          {Object.values(mats).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}{m && !mats[m.id] && <option value={m.id}>{m.name} (new)</option>}
        </select>}
        {canEdit && <button type="button" onClick={newMatrix} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-fs-12 font-bold text-slate-700"><Plus size={14} /> New matrix</button>}
      </div>
      {msg && <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-fs-12 font-semibold text-slate-700">{msg}</div>}

      {!m && <div className={card}>
        <b className="block text-fs-14 text-[#1F3864]">No skill matrix yet</b>
        <span className="text-fs-13 text-slate-600">Start from the plant's Quality Skill Matrix (Nov 2026: 13 people, 11 skills — read from the PDF), then keep it up to date here.</span>
        {canEdit ? <div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={startSeed} className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#1F3864] px-3 text-fs-13 font-bold text-white" data-testid="skill-seed"><Plus size={14} /> Start with the Quality matrix (Nov 2026)</button>
          <button type="button" onClick={newMatrix} className="h-9 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700">Empty matrix</button></div>
          : <span className="mt-1 block text-fs-12 text-slate-500">The admin starts it.</span>}
      </div>}

      {m && S && (<>
        <div role="tablist" aria-label="Part" className="sticky top-0 z-20 flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
          {[['matrix', 'Matrix', <Users key="i" size={15} />], ['needs', `Training needs · ${S.gaps}`, <ListChecks key="i" size={15} />], ['history', 'Month record', <History key="i" size={15} />], ['quiz', 'Quiz', <HelpCircle key="i" size={15} />], ['revisions', 'Revision history', <ClipboardList key="i" size={15} />]].map(([k, l, ic]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`skill-tab-${k}`}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-fs-13 font-bold ${tab === k ? 'bg-[#1F3864] text-white' : 'text-slate-700 hover:bg-slate-100'}`}>{ic}{l}</button>))}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {canEdit && (edit
              ? <><button type="button" disabled={!dirty} onClick={() => save()} className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-fs-13 font-bold text-white disabled:opacity-40" data-testid="skill-save"><Save size={14} /> Save{dirty ? ' changes' : ''}</button>
                <button type="button" onClick={() => { if (dirty && !window.confirm('Leave the changes?')) return; setDirty(false); setEdit(false); setM(mats[mid] ? JSON.parse(JSON.stringify(mats[mid])) : null); }} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700"><X size={14} /> Close edit</button></>
              : <button type="button" onClick={() => setEdit(true)} className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#1F3864] px-3 text-fs-13 font-bold text-white" data-testid="skill-edit"><Pencil size={14} /> Edit / update</button>)}
            <button type="button" onClick={excel} data-lp-xl="keep" className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-700 px-3 text-fs-13 font-bold text-white" data-testid="skill-excel"><Download size={14} /> Excel</button>
          </div>
        </div>

        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
          {[['People', S.n, '#1F3864'], ['Skill compliance', `${S.pct ?? '—'}%`, pctColor(S.pct)], ...LEVELS.map((l) => [l, S.levels[l], LV_STYLE[l].color]), ['Skill gaps', S.gaps, S.gaps ? '#B91C1C' : '#15803D']].map(([k, v, c]) => (
            <div key={k} className={card}><span className={lbl}>{k}</span><b className="font-mono text-fs-20" style={{ color: c }}>{v}</b></div>))}
        </div>

        {tab === 'matrix' && (<>
          <div className={`${card} flex flex-wrap items-end gap-2`}>
            <div className="basis-full flex flex-wrap items-center gap-1" role="group" aria-label="Line" data-testid="skill-lines">
              <span className="mr-1 text-fs-12 font-bold uppercase text-slate-500">Line</span>
              {['all', ...LINES.map(String), ...(lineCount('none') ? ['none'] : [])].map((l) => <button key={l} type="button" aria-pressed={lnF === l} onClick={() => setLnF(l)} data-testid={`skill-line-${l}`}
                className="h-8 rounded-lg border px-3 text-fs-12 font-bold" style={lnF === l ? { background: '#1F3864', color: '#fff', borderColor: '#1F3864' } : { background: '#fff', color: '#334155', borderColor: '#CBD5E1' }}>
                {l === 'all' ? `All lines · ${(m?.emps || []).length}` : l === 'none' ? `Line not set · ${lineCount('none')}` : `Line ${l} · ${lineCount(l)}`}</button>)}
              {lineCount('none') > 0 && canEdit && <span className="text-fs-11 text-slate-500">· set the line of a person: click the name → Line</span>}
            </div>
            <label style={{ minWidth: 170 }}><span className={lbl}>Search person / stage</span><input value={q} onChange={(e) => setQ(e.target.value)} className={inp} aria-label="Search" /></label>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Level filter">{[['all', 'All'], ...LEVELS.map((l) => [l, l]), ['gap', 'With a gap']].map(([k, l]) => <button key={k} type="button" aria-pressed={lvF === k} onClick={() => setLvF(k)} data-testid={`skill-f-${k}`}
              className="h-8 rounded-full border px-2.5 text-fs-12 font-bold" style={lvF === k ? { background: '#1F3864', color: '#fff', borderColor: '#1F3864' } : { background: '#fff', color: '#334155', borderColor: '#CBD5E1' }}>{l}{k !== 'all' && k !== 'gap' ? ` · ${S.levels[k]}` : ''}</button>)}</div>
            <label><span className={lbl}>Sort</span><select value={sort} onChange={(e) => setSort(e.target.value)} className={inp} aria-label="Sort"><option value="order">As the sheet</option><option value="low">% low → high</option><option value="high">% high → low</option><option value="name">Name</option></select></label>
            <div className="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="View">{[['table', 'Table'], ['cards', 'Cards']].map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} data-testid={`skill-view-${k}`} className="h-8 px-3 text-fs-12 font-bold" style={view === k ? { background: '#1F3864', color: '#fff' } : { background: '#fff', color: '#334155' }}>{l}</button>)}</div>
            {edit ? <>
              <label><span className={lbl}>Title</span><input value={m.title || ''} onChange={(e) => change((x) => { x.title = e.target.value; })} className={inp} aria-label="Title" /></label>
              <label><span className={lbl}>Month</span><input type="month" value={m.asOf || ''} onChange={(e) => change((x) => { x.asOf = e.target.value; })} className={inp} aria-label="Month" /></label>
              <button type="button" onClick={() => change((x) => { x.emps.push({ id: newId('e'), name: 'New person', code: '', stage: '', qual: '', exp: null, req: Object.fromEntries(x.skills.map((s) => [s.k, 4])), pres: Object.fromEntries(x.skills.map((s) => [s.k, 0])) }); })} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-fs-12 font-bold text-slate-700" data-testid="skill-add-person"><Plus size={13} /> Person</button>
              <button type="button" onClick={() => { const name = window.prompt('Skill name (e.g. Leakage)'); if (!name) return; const crit = window.confirm('Critical skill? OK = Critical · Cancel = Technical'); change((x) => { const k = newId('s'); x.skills.push({ k, name: name.trim().slice(0, 40), group: crit ? 'Critical' : 'Technical' }); x.emps.forEach((p) => { p.req = { ...(p.req || {}), [k]: 4 }; p.pres = { ...(p.pres || {}), [k]: 0 }; }); }); }} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-fs-12 font-bold text-slate-700"><Plus size={13} /> Skill</button>
              <span className="text-fs-12 text-amber-800">Edit mode: click a ball to change it (○ → ◔ → ◑ → ◕ → ● → ○), then Save.</span>
            </> : <>{canEdit && <button type="button" onClick={() => setPerson({ id: newId('e'), name: '', code: '', stage: '', qual: '', exp: null, req: Object.fromEntries(skills.map((s) => [s.k, 4])), pres: Object.fromEntries(skills.map((s) => [s.k, 0])) })} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-fs-12 font-bold text-slate-700" data-testid="skill-new-person"><Plus size={13} /> New person</button>}
              <span className="text-fs-12 text-slate-500">{m.title} · {monthName(m.asOf)} · last change {m.updatedBy || ''} {String(m.updatedAt || '').slice(0, 16)}</span></>}
          </div>
          {view === 'cards' && <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }} data-testid="skill-cards">
            {people.map((p) => { const sc = p.score; return (
              <div key={p.id} className={card} style={{ borderTop: `4px solid ${pctColor(sc.pct)}` }} data-testid={`skill-card-${p.id}`}>
                <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><b className="block text-fs-14">{p.name}</b><span className="text-fs-11 text-slate-500">{p.line ? `Line ${p.line} · ` : ''}{p.code} · {p.stage}{p.exp != null ? ` · ${p.exp} yrs` : ''}</span></div>
                  <div className="text-right"><b className="block font-mono text-fs-20" style={{ color: pctColor(sc.pct) }}>{sc.pct ?? '—'}%</b><span className="rounded px-1.5 text-fs-11 font-bold" style={LV_STYLE[sc.level]}>{sc.level}</span></div></div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"><div style={{ width: `${sc.pct || 0}%`, height: '100%', background: pctColor(sc.pct) }} /></div>
                <div className="mt-2 grid gap-1" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))' }}>
                  {skills.map((s) => { const v = Number(p.pres?.[s.k] ?? 0), r = Number(p.req?.[s.k] ?? 4); return <span key={s.k} className="flex items-center gap-1 truncate rounded px-1 text-fs-11" style={v < r ? { background: '#FEF2F2', color: '#991B1B' } : { color: '#334155' }} title={`${s.name}: ${BALL_TEXT[v]} (required ${r})`}><Ball v={v} size={13} gap={v < r} />{s.name}</span>; })}
                </div>
                <div className="mt-2 flex items-center gap-2"><span className="text-fs-11 text-slate-500">{sc.pres}/{sc.req} · {sc.gaps.length} gap{sc.gaps.length === 1 ? '' : 's'}</span>
                  {canEdit && <button type="button" onClick={() => setPerson(JSON.parse(JSON.stringify(m.emps.find((e) => e.id === p.id))))} className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg bg-[#1F3864] px-2.5 text-fs-12 font-bold text-white" data-testid={`skill-upd-${p.id}`}><Pencil size={13} /> Update</button>}</div>
              </div>); })}
            {!people.length && <div className={`${card} text-fs-13 text-slate-500`}>Nobody here.</div>}
          </div>}
          {view === 'table' && <div className={`${card} overflow-x-auto`} style={{ padding: 0 }}>
            <table className="border-collapse" style={{ minWidth: '100%' }} data-testid="skill-table">
              <thead>
                <tr>
                  <th className={th} style={{ ...TH, position: 'sticky', left: 0, zIndex: 2 }} rowSpan={2}>#</th>
                  <th className={th} style={{ ...TH, position: 'sticky', left: 30, zIndex: 2, minWidth: 140 }} rowSpan={2}>Name / code</th>
                  <th className={th} style={TH} rowSpan={2}>Stage · qualification · experience</th>
                  <th className={th} style={TH} rowSpan={2}></th>
                  {['Critical', 'Technical'].map((g) => { const n = skills.filter((s) => s.group === g).length; return n ? <th key={g} colSpan={n} className={`${th} text-center`} style={{ ...TH, background: g === 'Critical' ? '#7C2D12' : '#1F3864' }}>{g} skills</th> : null; })}
                  <th className={th} style={TH} rowSpan={2}>Total</th><th className={th} style={TH} rowSpan={2}>%</th><th className={th} style={TH} rowSpan={2}>Skill</th>
                  {edit && <th className={th} style={TH} rowSpan={2}></th>}
                </tr>
                <tr>{[...skills.filter((s) => s.group === 'Critical'), ...skills.filter((s) => s.group !== 'Critical')].map((s) => (
                  <th key={s.k} className={`${th} text-center`} style={{ ...TH, background: s.group === 'Critical' ? '#9A3412' : '#2E4A7D', minWidth: 62 }}>
                    {edit ? <><input value={s.name} onChange={(e) => change((x) => { x.skills.find((y) => y.k === s.k).name = e.target.value; })} className="h-7 w-20 rounded px-1 text-fs-11 text-slate-900" aria-label={`Skill name ${s.name}`} />
                      <button type="button" title="Remove this skill" onClick={() => { if (window.confirm(`Remove the skill "${s.name}"?`)) change((x) => { x.skills = x.skills.filter((y) => y.k !== s.k); }); }} className="ml-0.5 text-fs-11" style={{ color: '#FCA5A5' }}>✕</button></>
                      : s.name}
                    <span className="block text-fs-11 font-normal opacity-80">{S.bySkill.find((b) => b.k === s.k)?.pct ?? '—'}%</span>
                  </th>))}</tr>
              </thead>
              <tbody>
                {people.map((p, i) => {
                  const sc = p.score; const ord = [...skills.filter((s) => s.group === 'Critical'), ...skills.filter((s) => s.group !== 'Critical')];
                  return (
                    <React.Fragment key={p.id}>
                      <tr data-testid={`skill-row-${p.id}`} style={{ background: '#FFFBEB' }}>
                        <td rowSpan={2} className={`${td} text-center font-bold`} style={{ position: 'sticky', left: 0, background: '#fff', zIndex: 1 }}>{i + 1}</td>
                        <td rowSpan={2} className={td} style={{ position: 'sticky', left: 30, background: '#fff', zIndex: 1 }}>
                          {edit ? <><input value={p.name} onChange={(e) => change((x) => { x.emps.find((y) => y.id === p.id).name = e.target.value; })} className={inp} aria-label="Name" /><input value={p.code || ''} onChange={(e) => change((x) => { x.emps.find((y) => y.id === p.id).code = e.target.value; })} className={`${inp} mt-1`} placeholder="Emp. code" aria-label="Emp. code" /></>
                            : <>{canEdit ? <button type="button" onClick={() => setPerson(JSON.parse(JSON.stringify(m.emps.find((e) => e.id === p.id))))} className="block text-left text-fs-13 font-bold text-blue-700 underline" title="Update this person">{p.name}</button> : <b className="block text-fs-13">{p.name}</b>}<span className="text-fs-11 text-slate-500">{p.code}</span></>}
                        </td>
                        <td rowSpan={2} className={td} style={{ minWidth: 170 }}>
                          {edit ? <div className="flex flex-col gap-1">
                            <div className="flex gap-1"><select value={p.line || ''} onChange={(e) => change((x) => { x.emps.find((y) => y.id === p.id).line = e.target.value; })} className={inp} style={{ width: 80 }} aria-label="Line"><option value="">Line</option>{LINES.map((l) => <option key={l} value={String(l)}>L{l}</option>)}</select>
                            <input value={p.stage || ''} onChange={(e) => change((x) => { x.emps.find((y) => y.id === p.id).stage = e.target.value; })} className={inp} placeholder="Stage" aria-label="Stage" /></div>
                            <div className="flex gap-1"><input value={p.qual || ''} onChange={(e) => change((x) => { x.emps.find((y) => y.id === p.id).qual = e.target.value; })} className={inp} placeholder="Qualification" aria-label="Qualification" />
                              <input value={p.exp ?? ''} inputMode="decimal" onChange={(e) => change((x) => { const v = e.target.value; x.emps.find((y) => y.id === p.id).exp = v === '' ? null : Number(v); })} className={inp} style={{ width: 70 }} placeholder="Years" aria-label="Experience years" /></div>
                          </div> : <><b className="block text-fs-12">{p.line ? <span className="mr-1 rounded px-1 text-fs-11" style={{ background: '#E8EEF7', color: '#1F3864' }}>L{p.line}</span> : null}{p.stage}</b><span className="text-fs-11 text-slate-600">{p.qual}{p.exp != null ? ` · ${p.exp} years` : ''}</span></>}
                        </td>
                        <td className={`${td} whitespace-nowrap text-fs-11 text-slate-600`}>Required</td>
                        {ord.map((s) => { const v = Number(p.req?.[s.k] ?? 4); return <td key={s.k} className={`${td} text-center`}>{edit ? <button type="button" onClick={() => cycle(p, s.k, 'req')} title={`Required: ${BALL_TEXT[v]}`}><Ball v={v} /></button> : <Ball v={v} />}</td>; })}
                        <td className={`${td} text-center font-mono font-bold`}>{sc.req}</td>
                        <td rowSpan={2} className={`${td} text-center font-mono text-fs-15 font-bold`} style={{ color: pctColor(sc.pct) }}>{sc.pct ?? '—'}%</td>
                        <td rowSpan={2} className={`${td} text-center`} style={{ minWidth: 112 }}>
                          {edit ? <select value={p.level || ''} onChange={(e) => change((x) => { const y = x.emps.find((z) => z.id === p.id); if (e.target.value) y.level = e.target.value; else delete y.level; })} className={inp} aria-label="Level"><option value="">Auto: {sc.auto}</option>{LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}</select>
                            : <span className="rounded px-1.5 py-0.5 text-fs-12 font-bold" style={LV_STYLE[sc.level]}>{sc.level}</span>}
                        </td>
                        {edit && <td rowSpan={2} className={td}><button type="button" title="Remove this person" onClick={() => { if (window.confirm(`Remove ${p.name} from the matrix?`)) change((x) => { x.emps = x.emps.filter((y) => y.id !== p.id); }); }} className="text-red-700"><Trash2 size={15} /></button></td>}
                      </tr>
                      <tr>
                        <td className={`${td} whitespace-nowrap text-fs-11 font-bold text-slate-700`}>Present</td>
                        {ord.map((s) => { const v = Number(p.pres?.[s.k] ?? 0), r = Number(p.req?.[s.k] ?? 4); return <td key={s.k} className={`${td} text-center`} style={v < r ? { background: '#FEF2F2' } : undefined}>{edit ? <button type="button" onClick={() => cycle(p, s.k, 'pres')} title={`Present: ${BALL_TEXT[v]}`} data-testid={`skill-ball-${p.id}-${s.k}`}><Ball v={v} gap={v < r} /></button> : <span title={BALL_TEXT[v]}><Ball v={v} gap={v < r} /></span>}</td>; })}
                        <td className={`${td} text-center font-mono font-bold`} style={{ color: pctColor(sc.pct) }}>{sc.pres}</td>
                      </tr>
                    </React.Fragment>
                  );
                })}
                {!people.length && <tr><td colSpan={8 + skills.length} className={`${td} text-slate-500`}>{m.emps.length ? 'Nobody matches the search.' : 'No person yet — Edit / update → + Person.'}</td></tr>}
              </tbody>
            </table>
          </div>}
          <div className={card}>
            <b className="mb-2 block text-fs-14 text-[#1F3864]">Skill-wise coverage</b>
            <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
              {S.bySkill.map((s) => <div key={s.k}>
                <div className="flex items-center gap-1 text-fs-12"><b>{s.name}</b><span className="text-slate-500">· {s.group}</span><span className="ml-auto font-mono font-bold" style={{ color: pctColor(s.pct) }}>{s.pct ?? '—'}%</span></div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100"><div style={{ width: `${s.pct || 0}%`, height: '100%', background: pctColor(s.pct) }} /></div>
                <span className="text-fs-11 text-slate-500">{s.full} fully skilled · {s.gaps} with a gap</span>
              </div>)}
            </div>
          </div>
        </>)}

        {tab === 'needs' && <div className={`${card} overflow-x-auto`}>
          <b className="mb-2 block text-fs-14 text-[#1F3864]">Training needs — every skill under its required level</b>
          <table className="w-full border-collapse" style={{ minWidth: 640 }} data-testid="skill-needs">
            <thead><tr>{['Person', 'Code', 'Stage', 'Skill', 'Group', 'Required', 'Present', 'Short by'].map((h) => <th key={h} className={`${th} text-left`} style={TH}>{h}</th>)}</tr></thead>
            <tbody>{trainingNeeds(m).map((g) => <tr key={`${g.id}|${g.k}`}><td className={`${td} font-bold`}>{g.name}</td><td className={td}>{g.code}</td><td className={td}>{g.stage}</td><td className={td}>{m.skills.find((s) => s.k === g.k)?.name}</td><td className={td}>{g.group}</td>
              <td className={`${td} text-center`}><Ball v={g.req} /></td><td className={`${td} text-center`}><Ball v={g.pres} gap /></td><td className={`${td} text-center font-bold`} style={{ color: '#B91C1C' }}>{g.short} step{g.short > 1 ? 's' : ''}</td></tr>)}
              {!S.gaps && <tr><td colSpan={8} className={`${td} text-slate-500`}>No gap — everybody has the required skill.</td></tr>}</tbody>
          </table>
        </div>}

        {tab === 'quiz' && <SkillQuiz doc={doc} m={mats[mid] || m} mid={mid} canEdit={canEdit} setDoc={setDoc}
          onRaise={(eid, k, lvl) => { const mm = JSON.parse(JSON.stringify(mats[mid])); const e = mm.emps.find((x) => x.id === eid); if (!e) return; e.pres = { ...(e.pres || {}), [k]: Math.max(Number(e.pres?.[k] || 0), lvl) }; save(mm, `quiz passed: ${e.name} · ${mm.skills.find((x) => x.k === k)?.name || k} raised to ${lvl}`); }} />}
        {tab === 'revisions' && <SkillRevisions doc={doc} m={m} mid={mid} />}
        {tab === 'history' && <div className={card}>
          <div className="mb-2 flex flex-wrap items-center gap-2"><b className="text-fs-14 text-[#1F3864]">Month record</b>
            <span className="text-fs-12 text-slate-500">keep this month's compliance, to see the trend month by month</span>
            {canEdit && <button type="button" onClick={snapshot} disabled={dirty} className="ml-auto inline-flex h-9 items-center gap-1 rounded-lg bg-[#1F3864] px-3 text-fs-13 font-bold text-white disabled:opacity-40" data-testid="skill-snapshot"><Save size={14} /> Keep {monthName(m.asOf)} record</button>}</div>
          <div className="overflow-x-auto">
            <table className="border-collapse" style={{ minWidth: 480 }} data-testid="skill-history">
              <thead><tr><th className={`${th} text-left`} style={TH}>Person</th>{(m.history || []).map((h) => <th key={h.month} className={th} style={TH}>{monthName(h.month)}</th>)}</tr></thead>
              <tbody>
                <tr><td className={`${td} font-bold`}>Whole matrix</td>{(m.history || []).map((h) => <td key={h.month} className={`${td} text-center font-mono font-bold`} style={{ color: pctColor(h.pct) }}>{h.pct}% · {h.n}</td>)}</tr>
                {m.emps.map((e) => <tr key={e.id}><td className={td}>{e.name}</td>{(m.history || []).map((h) => <td key={h.month} className={`${td} text-center font-mono`} style={{ color: pctColor(h.people?.[e.id]) }}>{h.people?.[e.id] != null ? `${h.people[e.id]}%` : '—'}</td>)}</tr>)}
                {!(m.history || []).length && <tr><td className={`${td} text-slate-500`}>No month kept yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>}
      </>)}

      {person && m && <div role="dialog" aria-modal="true" aria-label={`Update ${person.name}`} className="fixed inset-0 z-50 flex items-stretch justify-end" style={{ background: 'rgba(15,23,42,.45)' }} onClick={() => setPerson(null)} data-testid="skill-panel">
        <div className="flex h-full w-full flex-col bg-white shadow-2xl" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-2 border-b border-slate-200 p-3" style={{ background: '#1F3864', color: '#fff' }}>
            <b className="min-w-0 flex-1 truncate text-fs-15">Update · {person.name || 'New person'}</b>
            {(() => { const sc = personScore(person, m.skills); return <span className="rounded px-1.5 font-mono text-fs-13 font-bold" style={{ background: '#fff', color: pctColor(sc.pct) }}>{sc.pct ?? '—'}% · {sc.level}</span>; })()}
            <button type="button" onClick={() => setPerson(null)} aria-label="Close" className="ml-1"><X size={18} /></button>
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            <div className="grid gap-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
              {[['name', 'Name'], ['code', 'Emp. code'], ['stage', 'Stage'], ['qual', 'Qualification']].map(([k, l]) => <label key={k}><span className={lbl}>{l}</span><input value={person[k] || ''} onChange={(e) => setPerson({ ...person, [k]: e.target.value })} className={inp} aria-label={l} /></label>)}
              <label><span className={lbl}>Line</span><select value={person.line || ''} onChange={(e) => setPerson({ ...person, line: e.target.value })} className={inp} aria-label="Line" data-testid="skill-person-line"><option value="">Not set</option>{LINES.map((l) => <option key={l} value={String(l)}>Line {l}</option>)}</select></label>
              <label><span className={lbl}>Experience (years)</span><input value={person.exp ?? ''} inputMode="decimal" onChange={(e) => setPerson({ ...person, exp: e.target.value === '' ? null : Number(e.target.value) })} className={inp} aria-label="Experience" /></label>
              <label><span className={lbl}>Level</span><select value={person.level || ''} onChange={(e) => { const y = { ...person }; if (e.target.value) y.level = e.target.value; else delete y.level; setPerson(y); }} className={inp} aria-label="Person level"><option value="">Auto: {personScore(person, m.skills).auto}</option>{LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}</select></label>
            </div>
            <div className="mt-3 flex flex-col gap-2">
              {m.skills.map((s) => { const r = Number(person.req?.[s.k] ?? 4), v = Number(person.pres?.[s.k] ?? 0); return (
                <div key={s.k} className="rounded-lg border p-2" style={{ borderColor: v < r ? '#FCA5A5' : '#E2E8F0', background: v < r ? '#FEF2F2' : '#fff' }}>
                  <div className="flex items-center gap-2"><b className="text-fs-13">{s.name}</b><span className="text-fs-11 text-slate-500">{s.group}</span><span className="ml-auto text-fs-11 text-slate-600">{BALL_TEXT[v]}</span></div>
                  {[['pres', 'Present', v], ['req', 'Required', r]].map(([f, l, cur]) => <div key={f} className="mt-1 flex items-center gap-1"><span className="w-16 shrink-0 text-fs-11 font-bold text-slate-500">{l}</span>
                    {[0, 1, 2, 3, 4].map((n) => <button key={n} type="button" aria-pressed={cur === n} onClick={() => setPerson({ ...person, [f]: { ...(person[f] || {}), [s.k]: n } })} data-testid={`skill-set-${f}-${s.k}-${n}`}
                      className="flex h-9 flex-1 items-center justify-center rounded-md border" style={cur === n ? { background: '#DBEAFE', borderColor: '#1D4ED8' } : { background: '#fff', borderColor: '#CBD5E1' }} title={BALL_TEXT[n]}><Ball v={n} size={18} gap={f === 'pres' && n < r} /></button>)}</div>)}
                </div>); })}
            </div>
            {m.emps.some((e) => e.id === person.id) && <button type="button" onClick={() => { if (window.confirm(`Remove ${person.name} from the matrix?`)) { const mm = { ...m, emps: m.emps.filter((e) => e.id !== person.id) }; setM(mm); setPerson(null); save(mm, `removed ${person.name}`); } }} className="mt-3 inline-flex h-9 items-center gap-1 rounded-lg border border-red-300 px-3 text-fs-13 font-bold text-red-700"><Trash2 size={14} /> Remove person</button>}
          </div>
          <div className="flex gap-2 border-t border-slate-200 p-3">
            <button type="button" onClick={() => setPerson(null)} className="h-10 flex-1 rounded-lg border border-slate-300 text-fs-14 font-bold text-slate-700">Cancel</button>
            <button type="button" disabled={!String(person.name || '').trim() || dirty} onClick={savePerson} className="inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 text-fs-14 font-bold text-white disabled:opacity-40" data-testid="skill-panel-save"><Save size={15} /> Save</button>
          </div>
          {dirty && <span className="px-3 pb-2 text-fs-11 text-amber-800">Save or close the table edit first.</span>}
        </div>
      </div>}
    </div>
  );
}
