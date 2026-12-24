import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRightLeft, CheckCircle2, Download, FileUp, Pencil, Search, UserMinus, UserPlus, UserCheck, X } from 'lucide-react';
import { api } from '../api';
import { readSheetFile } from '../utils/sheetRead';
import { readPeopleSheet, importPreview, importRecords, deptHeads, peopleSheetRows, PEOPLE_CATS } from '../utils/deptPeople';

/**
 * Department people (24-12-2026, plant: "har department me jo jo hain unki details bhi to dalni pdhegi … upload kren sheet to apni
 * apni jgh chle jayenge but manual bhi manage … pehli bar import excel preview … jo reh jayenge unko manual department ka option").
 * The people of every budget department: import an Excel (preview first: new / moved / changed / left / not placed, each row's
 * department can be chosen before saving), download the list (it reads back), add / edit / move / mark left by hand.
 */
const card = 'rounded-xl border border-slate-200 bg-white p-3 shadow-sm';
const inp = 'h-9 rounded-md border border-slate-300 px-2 text-fs-13';
const th = 'border-b-2 border-slate-300 bg-slate-100 px-2 py-2 text-left text-fs-12 font-extrabold text-slate-700 whitespace-nowrap';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-fs-13 font-bold';
const ST = {
  new: ['New', '#DBEAFE', '#1E40AF'], moved: ['Moved', '#EDE9FE', '#5B21B6'], changed: ['Details changed', '#FEF3C7', '#92400E'],
  back: ['Back (was left)', '#DCFCE7', '#166534'], gone: ['Left (in sheet)', '#FEE2E2', '#991B1B'], same: ['No change', '#F1F5F9', '#475569'],
};
const HOW = { sheet: 'from sheet', kept: 'as before', rule: 'by rule', '': '' };
const PAGE = 250;

function DeptSelect({ value, onChange, depts, options, disabled, testid }) {
  const first = (options || []).map((id) => depts.find((d) => d.id === id)).filter(Boolean);
  return (
    <select value={value || ''} disabled={disabled} onChange={(e) => onChange(e.target.value)} data-testid={testid}
      className={`${inp} w-full min-w-[190px] ${value ? '' : 'border-red-400 bg-red-50 font-bold text-red-800'}`} aria-label="Budget department">
      <option value="">— choose department —</option>
      {first.length > 0 && <optgroup label="Suggested">{first.map((d) => <option key={`s${d.id}`} value={d.id}>{d.name}</option>)}</optgroup>}
      <optgroup label="All departments">{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>
    </select>
  );
}

function PersonForm({ init, depts, onSave, onClose, busy }) {
  const [f, setF] = useState(init);
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }));
  const isNew = !init.code;
  const ok = String(f.code || '').trim() && String(f.name || '').trim();
  return (
    <div className={`${card} border-blue-300`} data-testid="dp-form">
      <div className="mb-2 flex items-center gap-2"><b className="text-fs-14" style={{ color: '#1F3864' }}>{isNew ? 'Add person' : `Edit ${init.code}`}</b>
        <button type="button" onClick={onClose} className="ml-auto grid h-8 w-8 place-items-center rounded-md hover:bg-slate-100" aria-label="Close"><X size={16} /></button></div>
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
        {[['code', 'PAYCODE *'], ['name', 'Name *'], ['company', 'Company'], ['desig', 'Designation'], ['dept', 'Sheet DEPT'], ['sub', 'Sheet SUB-DEPT'], ['doj', 'Date of joining']].map(([k, l]) => (
          <label key={k}><span className="block text-fs-11 font-bold uppercase text-slate-500">{l}</span>
            <input value={f[k] || ''} disabled={k === 'code' && !isNew} onChange={(e) => set(k, e.target.value)} className={`${inp} w-full`} data-testid={`dp-f-${k}`} /></label>))}
        <label><span className="block text-fs-11 font-bold uppercase text-slate-500">Category</span>
          <select value={f.cat || 'Unskilled'} onChange={(e) => set('cat', e.target.value)} className={`${inp} w-full`}>{PEOPLE_CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label style={{ gridColumn: 'span 2' }}><span className="block text-fs-11 font-bold uppercase text-slate-500">Budget department</span>
          <DeptSelect value={f.bd} onChange={(v) => set('bd', v)} depts={depts} testid="dp-f-bd" /></label>
      </div>
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={`${btn} border-slate-300 bg-white text-slate-700`}>Cancel</button>
        <button type="button" disabled={!ok || busy} onClick={() => onSave({ ...f, code: String(f.code).trim(), name: String(f.name).trim() })} className={`${btn} border-transparent text-white disabled:opacity-50`} style={{ background: '#1F3864' }} data-testid="dp-f-save">Save person</button>
      </div>
    </div>
  );
}

export default function DeptPeople({ depts, people, setPeople, log, setLog }) {
  const [q, setQ] = useState('');
  const [fd, setFd] = useState('all');
  const [showLeft, setShowLeft] = useState(false);
  const [sel, setSel] = useState(() => new Set());
  const [moveTo, setMoveTo] = useState('');
  const [pv, setPv] = useState(null);          // import preview { file, rows, left, n }
  const [pvF, setPvF] = useState('all');
  const [markLeft, setMarkLeft] = useState(true);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [limit, setLimit] = useState(PAGE);
  const [grp, setGrp] = useState('');
  const lastClick = useRef(-1);
  const fileRef = useRef(null);
  const name = useMemo(() => Object.fromEntries(depts.map((d) => [d.id, d.name])), [depts]);
  useEffect(() => { setSel(new Set()); setLimit(PAGE); lastClick.current = -1; }, [fd, q, showLeft, pv, pvF, grp]);
  useEffect(() => { setGrp(''); }, [pv?.file, fd, pvF]);

  const all = useMemo(() => Object.values(people || {}), [people]);
  const working = all.filter((p) => p.act !== false);
  const open = working.filter((p) => !p.bd || !name[p.bd]);
  const nLeft = all.length - working.length;

  const save = async (set, what) => {
    setBusy(true); setMsg({ ok: true, text: 'Saving…' });
    try {
      let j = null;
      for (let i = 0; i < set.length; i += 1500) j = await api.budgetPost({ action: 'people', set: set.slice(i, i + 1500), what });
      setPeople(j?.people || {}); setLog(j?.log || []);
      setMsg({ ok: true, text: `Saved · ${what}` }); return true;
    } catch (e) { setMsg({ ok: false, text: `Not saved: ${e.message}` }); return false; } finally { setBusy(false); }
  };

  const onFile = async (f) => {
    if (!f) return;
    setMsg(null);
    try {
      const list = readPeopleSheet(await readSheetFile(f));
      const p = importPreview(list, people, depts);
      setPv({ file: f.name, ...p }); setPvF(p.n.open ? 'open' : 'all'); setMarkLeft(true);
    } catch (e) { setMsg({ ok: false, text: `Sheet not read: ${e.message}` }); }
    if (fileRef.current) fileRef.current.value = '';
  };
  const pvSet = (codes, bd) => setPv((o) => ({ ...o, rows: o.rows.map((r) => (codes.has(r.code) ? { ...r, bd } : r)), n: { ...o.n, open: o.rows.filter((r) => !r.left && !(codes.has(r.code) ? bd : r.bd)).length } }));
  const applyImport = async () => {
    const set = importRecords(pv, markLeft);
    if (await save(set, `import ${pv.file} · ${pv.n.all} people${markLeft && pv.n.left ? ` · ${pv.n.left} left` : ''}`)) setPv(null);
  };
  const download = async () => {
    const XLSX = await import('xlsx');
    const rows = peopleSheetRows(people, depts);
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ PAYCODE: '', NAME: '', COMPANY: '', DEPT: '', 'SUB-DEPT': '', DESIG: '', CADRE: '', DOJ: '', 'BUDGET DEPARTMENT': '', STATUS: '' }]);
    ws['!cols'] = [10, 26, 24, 12, 16, 16, 14, 12, 34, 10].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Department people');
    const dl = XLSX.utils.json_to_sheet(depts.map((d) => ({ 'BUDGET DEPARTMENT': d.name })));
    XLSX.utils.book_append_sheet(wb, dl, 'Departments');
    XLSX.writeFile(wb, 'department_people.xlsx');
  };

  // ---------- the list (or the preview) on screen
  const ql = q.trim().toLowerCase();
  const hit = (p) => !ql || [p.code, p.name, p.company, p.desig, p.dept, p.sub, name[p.bd]].some((v) => String(v || '').toLowerCase().includes(ql));
  const gOf = (p) => [p.dept, p.sub].filter(Boolean).join(' · ') || '—';
  const base = pv
    ? pv.rows.filter((r) => (pvF === 'all' || (pvF === 'open' ? !r.bd && !r.left : r.status === pvF)))
    : all.filter((p) => (showLeft ? true : p.act !== false) && (fd === 'all' || (fd === 'none' ? (!p.bd || !name[p.bd]) && p.act !== false : p.bd === fd)))
      .sort((a, b) => (a.act === false) - (b.act === false) || String(a.name).localeCompare(String(b.name)));
  const groups = useMemo(() => { const m = new Map(); for (const p of base) m.set(gOf(p), (m.get(gOf(p)) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]); }, [base]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = base.filter((p) => (!grp || gOf(p) === grp) && hit(p));
  const page = shown.slice(0, limit);
  const allSel = shown.length > 0 && shown.every((p) => sel.has(p.code));
  // a click selects one; shift + click selects the run from the last click (e.g. the first 100 of Assembly → Line-1)
  const toggle = (c, i, shift) => {
    const from = lastClick.current;
    setSel((s) => {
      const n = new Set(s); const on = !n.has(c);
      if (shift && from >= 0) { const [a, b] = [Math.min(from, i), Math.max(from, i)]; for (const p of page.slice(a, b + 1)) { if (on) n.add(p.code); else n.delete(p.code); } }
      else if (on) n.add(c); else n.delete(c);
      return n;
    });
    lastClick.current = i;
  };

  return (
    <div className="flex flex-col gap-3" data-testid="deptpeople">
      <section className={`${card} flex flex-wrap items-center gap-2`}>
        <b className="text-fs-15" style={{ color: '#1F3864' }}>Department people</b>
        <span className="rounded bg-slate-100 px-2 py-0.5 text-fs-12 font-bold text-slate-700" data-testid="dp-working">{working.length} working</span>
        {open.length > 0 && <button type="button" onClick={() => { setPv(null); setFd('none'); }} className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-fs-12 font-bold text-red-800" data-testid="dp-open"><AlertTriangle size={12} /> {open.length} not placed</button>}
        {nLeft > 0 && <span className="rounded bg-slate-100 px-2 py-0.5 text-fs-12 font-semibold text-slate-500">{nLeft} left</span>}
        <span className="ml-auto flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept=".xlsx,.csv,.txt" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} data-testid="dp-file" />
          <button type="button" onClick={() => fileRef.current?.click()} className={`${btn} border-transparent text-white`} style={{ background: '#1F3864' }} data-testid="dp-import"><FileUp size={15} /> Import Excel</button>
          <button type="button" onClick={download} className={`${btn} border-slate-300 bg-white text-slate-700`} data-testid="dp-download"><Download size={15} /> Download list</button>
          <button type="button" onClick={() => setForm({ code: '', name: '', cat: 'Unskilled', bd: fd !== 'all' && fd !== 'none' ? fd : '' })} className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`} data-testid="dp-add"><UserPlus size={15} /> Add person</button>
        </span>
        <div className="w-full text-fs-12 text-slate-500">Import the attendance sheet (or any Excel with PAYCODE and NAME). Everyone goes to their department by itself; a <b>BUDGET DEPARTMENT</b> column (as in the downloaded list) places people exactly. Whoever cannot be placed (e.g. Assembly → Line-1 or Line-2) waits in red for a department.</div>
      </section>

      {msg && <div className={`rounded-lg border px-3 py-2 text-fs-13 font-semibold ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`} data-testid="dp-msg">{msg.text}</div>}
      {form && <PersonForm init={form} depts={depts} busy={busy} onClose={() => setForm(null)}
        onSave={async (f) => { if (!form.code && people[f.code] && !window.confirm(`${f.code} is already in the list (${people[f.code].name}). Overwrite?`)) return; if (await save([{ ...f, act: true }], `${form.code ? 'edit' : 'add'} ${f.code} ${f.name} → ${name[f.bd] || 'not placed'}`)) setForm(null); }} />}

      {pv ? (
        <section className={`${card} border-blue-300`} data-testid="dp-preview">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <b className="text-fs-15" style={{ color: '#1F3864' }}>Import preview · {pv.file}</b>
            <span className="text-fs-12 text-slate-500">{pv.n.all} people in the sheet · nothing is saved until you press Save</span>
            <button type="button" onClick={() => setPv(null)} className="ml-auto grid h-8 w-8 place-items-center rounded-md hover:bg-slate-100" aria-label="Close preview"><X size={16} /></button>
          </div>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {[['all', `All · ${pv.n.all}`, '#F1F5F9', '#334155'], ['open', `Not placed · ${pv.n.open}`, '#FEE2E2', '#991B1B'],
              ...Object.entries(ST).filter(([k]) => pv.n[k]).map(([k, [l, bg, fg]]) => [k, `${l} · ${pv.n[k]}`, bg, fg])].map(([k, l, bg, fg]) => (
              <button key={k} type="button" onClick={() => setPvF(k)} className="rounded-md px-2.5 py-1 text-fs-12 font-bold" style={{ background: bg, color: fg, outline: pvF === k ? `2px solid ${fg}` : 'none' }} data-testid={`dp-pvf-${k}`}>{l}</button>))}
          </div>
          {pv.n.left > 0 && (
            <label className="mb-2 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-fs-13 text-amber-900">
              <input type="checkbox" checked={markLeft} onChange={(e) => setMarkLeft(e.target.checked)} className="mt-0.5" data-testid="dp-markleft" />
              <span><b>{pv.n.left} people of the list are not in this sheet</b> — mark them as left (they stay in the list, shown as Left; nothing is deleted).
                <span className="block text-fs-12 text-amber-800">{pv.left.slice(0, 12).map((p) => `${p.code} ${p.name || ''}`).join(' · ')}{pv.left.length > 12 ? ` · +${pv.left.length - 12} more` : ''}</span></span>
            </label>)}
        </section>
      ) : (
        <section className={card}>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setFd('all')} className="rounded-md border px-2 py-1 text-fs-12 font-bold" style={fd === 'all' ? { background: '#1F3864', color: '#fff', borderColor: '#1F3864' } : { borderColor: '#CBD5E1', color: '#334155' }}>All · {working.length}</button>
            {open.length > 0 && <button type="button" onClick={() => setFd('none')} className="rounded-md border px-2 py-1 text-fs-12 font-bold" style={fd === 'none' ? { background: '#991B1B', color: '#fff', borderColor: '#991B1B' } : { borderColor: '#FCA5A5', background: '#FEF2F2', color: '#991B1B' }}>Not placed · {open.length}</button>}
            {depts.map((d) => {
              const h = deptHeads(people, d.id).total; const plan = (d.qty || []).reduce((a, v) => a + (Number(v) || 0), 0);
              const tone = !plan ? ['#E2E8F0', '#F8FAFC', '#334155'] : h === plan ? ['#86EFAC', '#F0FDF4', '#166534'] : h < plan ? ['#FCD34D', '#FFFBEB', '#92400E'] : ['#C4B5FD', '#F5F3FF', '#5B21B6'];
              const on = fd === d.id;
              return <button key={d.id} type="button" onClick={() => setFd(d.id)} title={plan ? `${h} people · plan ${plan}` : `${h} people`} className="rounded-md border px-2 py-1 text-fs-12 font-semibold" style={on ? { background: '#1F3864', color: '#fff', borderColor: '#1F3864' } : { borderColor: tone[0], background: tone[1], color: tone[2] }} data-testid={`dp-chip-${d.id}`}>{d.name} · {h}{plan ? `/${plan}` : ''}</button>;
            })}
          </div>
          <div className="mt-1 text-fs-11 text-slate-500">people / plan heads — green: as plan · amber: short · violet: more than plan</div>
        </section>
      )}

      <section className={card}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="relative" style={{ flex: '1 1 240px', maxWidth: 360 }}><Search size={14} className="absolute left-2 top-2.5 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code, name, company, department…" className={`${inp} w-full pl-7`} data-testid="dp-search" /></span>
          {groups.length > 1 && <select value={grp} onChange={(e) => setGrp(e.target.value)} className={inp} style={{ maxWidth: 280 }} aria-label="Sheet group" data-testid="dp-grp">
            <option value="">All sheet groups</option>{groups.map(([g, c]) => <option key={g} value={g}>{g} · {c}</option>)}</select>}
          {!pv && <label className="flex items-center gap-1 text-fs-12 font-semibold text-slate-600"><input type="checkbox" checked={showLeft} onChange={(e) => setShowLeft(e.target.checked)} /> show left</label>}
          <span className="text-fs-12 text-slate-500">{shown.length} shown · shift + click selects a run</span>
          {sel.size > 0 && (
            <span className="ml-auto flex flex-wrap items-center gap-1.5 rounded-md bg-blue-50 px-2 py-1" data-testid="dp-bulk">
              <b className="text-fs-12 text-blue-900">{sel.size} selected</b>
              <span style={{ width: 220 }}><DeptSelect value={moveTo} onChange={setMoveTo} depts={depts} testid="dp-moveto" /></span>
              <button type="button" disabled={!moveTo || busy} onClick={async () => {
                if (pv) { pvSet(sel, moveTo); setSel(new Set()); return; }
                if (await save([...sel].map((code) => ({ code, bd: moveTo })), `move ${sel.size} → ${name[moveTo]}`)) setSel(new Set());
              }} className={`${btn} h-8 border-blue-300 bg-white text-blue-800 disabled:opacity-50`} data-testid="dp-move"><ArrowRightLeft size={14} /> Move</button>
              {!pv && <button type="button" disabled={busy} onClick={async () => { if (!window.confirm(`Mark ${sel.size} people as left?`)) return; if (await save([...sel].map((code) => ({ code, act: false })), `${sel.size} marked left`)) setSel(new Set()); }} className={`${btn} h-8 border-red-300 bg-white text-red-700`} data-testid="dp-bulkleft"><UserMinus size={14} /> Left</button>}
            </span>)}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse" style={{ minWidth: 980 }}>
            <thead><tr>
              <th className={th} style={{ width: 34 }}><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(shown.map((p) => p.code)))} aria-label="Select all shown" title="Select all shown" /></th>
              {['PAYCODE', 'Name', 'Category', 'Company', 'Designation', 'Sheet dept · sub', 'Budget department', pv ? 'Import' : 'Status', ''].map((h) => <th key={h} className={th}>{h}</th>)}
            </tr></thead>
            <tbody>
              {page.map((p, i) => {
                const left = pv ? p.left : p.act === false;
                return (
                  <tr key={p.code} className={`border-b border-slate-100 ${left ? 'opacity-60' : ''} ${sel.has(p.code) ? 'bg-blue-50' : ''}`} data-testid="dp-row">
                    <td className="px-2 py-1"><input type="checkbox" checked={sel.has(p.code)} onChange={() => {}} onClick={(e) => toggle(p.code, i, e.shiftKey)} aria-label={`Select ${p.code}`} /></td>
                    <td className="px-2 py-1 font-mono text-fs-12">{p.code}</td>
                    <td className="px-2 py-1 text-fs-13 font-semibold">{p.name}</td>
                    <td className="px-2 py-1 text-fs-12">{p.cat}</td>
                    <td className="px-2 py-1 text-fs-12 text-slate-600">{p.company}</td>
                    <td className="px-2 py-1 text-fs-12 text-slate-600">{p.desig}</td>
                    <td className="px-2 py-1 text-fs-12 text-slate-600">{[p.dept, p.sub].filter(Boolean).join(' · ')}</td>
                    <td className="px-2 py-1" style={{ width: 250 }}>
                      {pv ? <div><DeptSelect value={p.bd} onChange={(v) => pvSet(new Set([p.code]), v)} depts={depts} options={p.options} disabled={p.left} testid={`dp-pvbd-${p.code}`} />
                        {p.bd && p.how && <span className="text-fs-11 text-slate-400">{HOW[p.how]}{p.status === 'moved' && p.prevBd ? ` · was ${name[p.prevBd] || p.prevBd}` : ''}</span>}</div>
                        : <DeptSelect value={name[p.bd] ? p.bd : ''} disabled={busy || left} onChange={(v) => save([{ code: p.code, bd: v }], `${p.code} ${p.name} → ${name[v] || 'not placed'}`)} depts={depts} testid={`dp-bd-${p.code}`} />}
                    </td>
                    <td className="px-2 py-1 whitespace-nowrap">
                      {pv ? <span className="rounded px-2 py-0.5 text-fs-11 font-bold" style={{ background: ST[p.status][1], color: ST[p.status][2] }}>{ST[p.status][0]}</span>
                        : left ? <span className="rounded bg-slate-200 px-2 py-0.5 text-fs-11 font-bold text-slate-600">Left</span>
                          : <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-fs-11 font-bold text-emerald-800"><CheckCircle2 size={11} /> Working</span>}
                    </td>
                    <td className="px-1 py-1 whitespace-nowrap">
                      {!pv && <>
                        <button type="button" onClick={() => setForm({ ...p })} className="inline-grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100" aria-label={`Edit ${p.code}`}><Pencil size={14} /></button>
                        <button type="button" disabled={busy} onClick={() => save([{ code: p.code, act: left }], `${p.code} ${p.name} ${left ? 'working again' : 'left'}`)} className={`inline-grid h-8 w-8 place-items-center rounded-md ${left ? 'text-emerald-700 hover:bg-emerald-50' : 'text-slate-500 hover:bg-red-50 hover:text-red-700'}`} aria-label={left ? `${p.code} working again` : `Mark ${p.code} left`} title={left ? 'Working again' : 'Mark left'}>{left ? <UserCheck size={15} /> : <UserMinus size={15} />}</button>
                      </>}
                    </td>
                  </tr>);
              })}
              {!page.length && <tr><td colSpan={10} className="px-2 py-6 text-center text-fs-13 text-slate-500">{all.length || pv ? 'Nobody here.' : 'No people yet — press Import Excel and choose the attendance sheet (or Add person).'}</td></tr>}
            </tbody>
          </table>
        </div>
        {shown.length > limit && <button type="button" onClick={() => setLimit((l) => l + PAGE)} className={`${btn} mt-2 border-slate-300 bg-white text-slate-700`}>Show {Math.min(PAGE, shown.length - limit)} more</button>}
        {pv && (
          <div className="sticky bottom-0 mt-2 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white pt-2">
            {pv.n.open > 0 ? <span className="inline-flex items-center gap-1 text-fs-13 font-bold text-red-700"><AlertTriangle size={14} /> {pv.n.open} not placed — choose their department (select many → Move), or save and place them later</span>
              : <span className="inline-flex items-center gap-1 text-fs-13 font-bold text-emerald-700"><CheckCircle2 size={14} /> everyone has a department</span>}
            <button type="button" onClick={() => setPv(null)} className={`${btn} ml-auto border-slate-300 bg-white text-slate-700`}>Cancel</button>
            <button type="button" disabled={busy} onClick={applyImport} className={`${btn} h-10 border-transparent px-5 text-white disabled:opacity-50`} style={{ background: '#1F3864' }} data-testid="dp-apply">Save {pv.n.all} people{markLeft && pv.n.left ? ` · ${pv.n.left} left` : ''}</button>
          </div>)}
      </section>

      {!pv && log?.length > 0 && (
        <section className={card}>
          <div className="mb-1 text-fs-12 font-extrabold text-slate-600">Changes</div>
          <div className="max-h-40 overflow-y-auto text-fs-12 text-slate-600">
            {[...log].reverse().map((l, i) => <div key={i}><span className="font-mono text-slate-400">{String(l.at).slice(0, 16).replace('T', ' ')}</span> · <b>{l.by}</b> · {l.what}</div>)}
          </div>
        </section>)}
    </div>
  );
}
