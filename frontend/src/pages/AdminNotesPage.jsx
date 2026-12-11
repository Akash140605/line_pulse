import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { NotebookPen, Pencil, Plus, RefreshCw, Trash2, X, Pin, Search, RotateCcw } from 'lucide-react';
import { api } from '../api';
import { notesShown, NOTE_CATS } from '../utils/adminNotes';

/**
 * Admin notes (11-12-2026, plant: "admin panel me admin notes krke ek tab do usme sb important chize likh do — admin chahe
 * to kbhi us notes ko delete kr ske, kuch add kr ske"). The important setup notes (servers, database, tasks, tunnel,
 * updates, security) — every note can be added, changed or deleted by the admin (api/adminnotes.php, store 'admin_notes').
 * Never keep passwords or keys here: the server refuses a note that looks like one.
 */
const card = 'rounded-xl border border-slate-200 bg-white shadow-sm';
const CSS = `
.an-body { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; }
.an-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); }
.an-pin { border-left: 4px solid #F2B705 !important; }
@media print { .an-noprint { display: none !important } .an-grid { display: block } .an-grid > * { break-inside: avoid; margin-bottom: 10px } }
`;

function Editor({ it, onClose, onSave, busy, err }) {
  const [f, setF] = useState({ cat: 'Other', title: '', body: '', pinned: false, ...it });
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }));
  const inp = 'h-9 w-full rounded-md border border-slate-300 px-2 text-fs-13';
  const lab = 'flex flex-col gap-1 text-fs-12 font-bold text-slate-600';
  return (
    <div className="fixed inset-0 flex items-center justify-center p-3" style={{ zIndex: 9999, background: 'rgba(15,23,42,.45)' }} role="dialog" aria-modal="true" aria-label={it?.id ? 'Edit note' : 'New note'} onClick={onClose}>
      <div className={`${card} flex w-full flex-col gap-3 p-4`} style={{ maxWidth: 720, maxHeight: '92vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()} data-testid="an-editor">
        <div className="flex items-center gap-2"><b className="text-fs-17 text-[#1F3864]">{it?.id ? 'Edit note' : 'New note'}</b>
          <button type="button" className="ml-auto rounded p-1 text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={lab}>Section<select className={inp} value={f.cat} onChange={(e) => set('cat', e.target.value)} data-testid="an-cat">{NOTE_CATS.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
          <label className="flex items-center gap-2 self-end pb-2 text-fs-13 font-bold text-slate-700"><input type="checkbox" checked={!!f.pinned} onChange={(e) => set('pinned', e.target.checked)} /> Pin on top (important)</label>
        </div>
        <label className={lab}>Title<input className={inp} value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={120} data-testid="an-title" /></label>
        <label className={lab}>Note<textarea className="w-full rounded-md border border-slate-300 p-2 font-mono text-fs-13" style={{ minHeight: 260 }} value={f.body} onChange={(e) => set('body', e.target.value)} maxLength={6000} data-testid="an-body"
          placeholder={'• one point per line\n• where it is, how it works, what to do'} /></label>
        <p className="rounded-md bg-amber-50 px-2 py-1 text-fs-12 text-amber-900">Do not write passwords, keys or tokens here — a note that looks like one is not saved.</p>
        {err && <p className="rounded-md bg-red-50 px-2 py-1 text-fs-13 font-bold text-red-700" role="alert">{err}</p>}
        <div className="flex items-center gap-2">
          {it?.updatedAt && <span className="text-fs-11 text-slate-500">last changed {it.updatedAt} · {it.updatedBy}</span>}
          <button type="button" className="ml-auto h-9 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700" onClick={onClose}>Cancel</button>
          <button type="button" disabled={busy || !f.title.trim()} className="h-9 rounded-lg bg-[#1F3864] px-4 text-fs-13 font-bold text-white disabled:opacity-50" onClick={() => onSave(f)} data-testid="an-save">{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}

function NoteCard({ n, onEdit, onDelete, busy }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!sure) return undefined; const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t); }, [sure]);
  return (
    <article className={`${card} flex flex-col gap-2 p-3 ${n.pinned ? 'an-pin' : ''}`} data-testid="an-note">
      <div className="flex items-start gap-2">
        {n.pinned && <Pin size={15} className="mt-0.5 shrink-0 text-amber-600" aria-label="Pinned" />}
        <h3 className="min-w-0 flex-1 text-fs-15 font-extrabold text-[#1F3864]">{n.title}</h3>
        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-fs-11 font-bold text-slate-600">{n.cat}</span>
      </div>
      <div className="an-body text-fs-13 text-slate-700">{n.body}</div>
      <div className="an-noprint mt-auto flex items-center gap-2 border-t border-slate-100 pt-2">
        <span className="text-fs-11 text-slate-500">{n.updatedAt ? `${n.updatedAt} · ${n.updatedBy || ''}` : ''}</span>
        <button type="button" className="ml-auto inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2 text-fs-12 font-bold text-slate-700 hover:bg-slate-50" onClick={() => onEdit(n)} data-testid="an-edit"><Pencil size={13} />Edit</button>
        <button type="button" disabled={busy} className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-fs-12 font-bold ${sure ? 'border-red-600 bg-red-600 text-white' : 'border-red-300 text-red-700 hover:bg-red-50'}`}
          onClick={() => (sure ? onDelete(n) : setSure(true))} data-testid="an-delete"><Trash2 size={13} />{sure ? 'Sure? Delete' : 'Delete'}</button>
      </div>
    </article>
  );
}

export default function AdminNotesPage() {
  const [doc, setDoc] = useState(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [showLog, setShowLog] = useState(false);
  const load = useCallback(async () => {
    try { const j = await api.adminNotes(); if (j?.ok) { setDoc(j.doc); setErr(''); } else setErr(j?.error || 'Could not load the notes'); } catch (e) { setErr(`Could not load the notes: ${e.message || e}`); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const send = async (body, after) => {
    setBusy(true);
    try { const j = await api.adminNotesPost(body); if (j?.ok) { setDoc(j.doc); setErr(''); after && after(); } else setErr(j?.error || 'Not saved'); } catch (e) { setErr(`Not saved: ${e.message || e}`); }
    setBusy(false);
  };
  const items = doc?.items || [];
  const shown = useMemo(() => notesShown(items, { q, cat }), [items, q, cat]);
  const counts = useMemo(() => items.reduce((m, n) => ({ ...m, [n.cat]: (m[n.cat] || 0) + 1 }), {}), [items]);
  const chip = (on) => `h-8 rounded-full border px-3 text-fs-12 font-bold ${on ? 'border-[#1F3864] bg-[#1F3864] text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`;

  return (
    <div className="flex flex-col gap-3 p-3" data-testid="admin-notes">
      <style>{CSS}</style>
      <div className={`${card} flex flex-wrap items-center gap-3 p-3`}>
        <NotebookPen size={22} className="text-[#1F3864]" />
        <div className="min-w-0">
          <h2 className="text-fs-18 font-extrabold text-[#1F3864]">Admin notes</h2>
          <p className="text-fs-12 text-slate-600">How Dixon MES is set up and what to know — only the admin sees and changes these. No passwords or keys here.</p>
        </div>
        <div className="an-noprint ml-auto flex flex-wrap items-center gap-2">
          <label className="relative"><Search size={14} className="absolute left-2 top-2.5 text-slate-400" />
            <input className="h-9 w-56 rounded-md border border-slate-300 pl-7 pr-2 text-fs-13" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the notes" aria-label="Search the notes" data-testid="an-search" /></label>
          <button type="button" className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#1F3864] px-3 text-fs-13 font-bold text-white" onClick={() => { setErr(''); setEdit({}); }} data-testid="an-add"><Plus size={15} />Add note</button>
          <button type="button" className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-fs-13 font-bold text-slate-700" onClick={load} title="Load again"><RefreshCw size={14} /></button>
        </div>
      </div>

      <div className="an-noprint flex flex-wrap items-center gap-2">
        <button type="button" className={chip(cat === 'all')} onClick={() => setCat('all')}>All · {items.length}</button>
        {NOTE_CATS.filter((c) => counts[c]).map((c) => <button key={c} type="button" className={chip(cat === c)} onClick={() => setCat(c)}>{c} · {counts[c]}</button>)}
      </div>

      {err && !edit && <p className="rounded-md bg-red-50 px-3 py-2 text-fs-13 font-bold text-red-700" role="alert">{err}</p>}
      {!doc && !err && <p className="p-4 text-fs-13 text-slate-500">Loading…</p>}
      {doc && !shown.length && <p className={`${card} p-4 text-fs-13 text-slate-600`}>{items.length ? 'No note matches.' : 'No notes yet — add one.'}</p>}
      <div className="an-grid">
        {shown.map((n) => <NoteCard key={n.id} n={n} busy={busy} onEdit={(x) => { setErr(''); setEdit(x); }} onDelete={(x) => send({ action: 'delete', id: x.id })} />)}
      </div>

      {doc && (
        <div className="an-noprint flex flex-wrap items-center gap-2">
          <button type="button" className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2 text-fs-12 font-bold text-slate-700" onClick={() => setShowLog((v) => !v)}>{showLog ? 'Hide' : 'Show'} change log · {(doc.log || []).length}</button>
          <button type="button" disabled={busy} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2 text-fs-12 font-bold text-slate-700" onClick={() => send({ action: 'reseed' })}
            title="Adds back the setup notes that were deleted (by title). Nothing is overwritten."><RotateCcw size={13} />Add back deleted setup notes</button>
        </div>
      )}
      {showLog && (
        <div className={`${card} p-3`}>
          <table className="w-full text-fs-12"><thead><tr className="text-left text-slate-500"><th className="py-1">When</th><th>Who</th><th>Note</th><th>What</th></tr></thead>
            <tbody>{(doc.log || []).slice(0, 100).map((l, i) => <tr key={i} className="border-t border-slate-100"><td className="py-1 font-mono">{l.at}</td><td>{l.by}</td><td>{l.title}</td><td>{l.what}</td></tr>)}</tbody></table>
        </div>
      )}
      {edit && <Editor it={edit} busy={busy} err={err} onClose={() => { setEdit(null); setErr(''); }} onSave={(f) => send({ action: 'save', item: { id: f.id, cat: f.cat, title: f.title, body: f.body, pinned: !!f.pinned } }, () => setEdit(null))} />}
    </div>
  );
}
