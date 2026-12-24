import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ScanBarcode, Search, X } from 'lucide-react';
import { api } from '../api';
import { modelOptions, companiesOf, filterModels, looksLikeBarcode, codeMatchLocal } from '../utils/modelPick';

/**
 * 07-12-2026: model picker of Quality entry (rejection / rework rows) — any model of the line, not only this hour's:
 * search by name / company / code, company chips, or scan the piece's barcode (model and company filled from it).
 * The line's MES models come from models.php (with code and company), plus the model master rows of this line.
 */
export function useLineModelList(line, on = true) {
  const [st, setSt] = useState({ mes: [], master: [], err: '' });
  useEffect(() => {
    if (!on || !line) return undefined;
    let live = true;
    api.lineModels(line).then((ms) => { if (live) setSt((s) => ({ ...s, mes: Array.isArray(ms) ? ms : [], err: '' })); })
      .catch((e) => { if (live) setSt((s) => ({ ...s, err: String(e?.message || e) })); });
    api.modelMaster().then((j) => { if (live) setSt((s) => ({ ...s, master: Array.isArray(j?.rows) ? j.rows : [] })); }).catch(() => {});
    return () => { live = false; };
  }, [line, on]);
  return st;
}

/** the model of a scanned barcode: the server first (the piece among the line's scans, else the model code in it), else the codes we have */
export async function lookupBarcode(line, code, opts = []) {
  try {
    const j = await api.barcodeModel(line, code);
    if (j?.model) return { model: j.model, company: j.company || '', via: j.found, at: j.at || '', several: [] };
    if (Array.isArray(j?.several) && j.several.length) return { model: null, several: j.several.map((m) => ({ model: m.model, company: m.company || '' })) };
  } catch { /* the line database may be off: the codes we have */ }
  const o = codeMatchLocal(code, opts);
  return o ? { model: o.model, company: o.company, via: 'code', several: [] } : { model: null, several: [] };
}

const CHIPS = 7;   // company chips shown; the rest in "More…"
const GROUP = { hour: 'This hour', day: 'Today', all: 'All models of the line' };
const keyOf = (a) => a.map((m) => `${m.model}:${m.quantity ?? ''}`).join('|');

export function useModelOptions(line, hour = [], day = []) {
  const { mes, master, err } = useLineModelList(line);
  const hk = keyOf(hour), dk = keyOf(day);
  const opts = useMemo(() => modelOptions({ hour, day, mes, master, line }), [hk, dk, mes, master, line]); // eslint-disable-line react-hooks/exhaustive-deps
  return { opts, err };
}

// 24-12-2026: noneLabel — a first choice that clears the model (Loss entry: "No model ran" in an idle hour, "Model…" otherwise)
export default function ModelPicker({ value = '', onChange, line, hour = [], day = [], label = 'Model', invalid = false, className = '', placeholder = 'Model…', noneLabel = '' }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [co, setCo] = useState('');
  const [act, setAct] = useState(0);
  const [msg, setMsg] = useState(null);   // { tone: 'ok'|'bad'|'busy', text, several? }
  const [pos, setPos] = useState(null);
  const btn = useRef(null), pop = useRef(null), inp = useRef(null), listRef = useRef(null);
  const { opts, err } = useModelOptions(line, hour, day);
  const cur = opts.find((o) => o.model === value);
  const companies = useMemo(() => companiesOf(opts), [opts]);
  const list = useMemo(() => (open ? filterModels(opts, q, co, 120) : []), [open, opts, q, co]);

  const place = () => {
    const b = btn.current?.getBoundingClientRect();
    if (!b) return;
    const w = Math.min(window.innerWidth - 16, Math.max(b.width, 420));
    const below = window.innerHeight - b.bottom - 12, above = b.top - 12;
    const up = below < 300 && above > below;
    const maxH = Math.max(220, Math.min(460, up ? above : below));
    setPos({ left: Math.max(8, Math.min(b.left, window.innerWidth - w - 8)), width: w, maxH, ...(up ? { bottom: window.innerHeight - b.top + 4 } : { top: b.bottom + 4 }) });
  };
  useLayoutEffect(() => { if (open) place(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return undefined;
    const out = (e) => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const re = () => place();
    document.addEventListener('mousedown', out);
    window.addEventListener('resize', re);
    window.addEventListener('scroll', re, true);
    setTimeout(() => inp.current?.focus(), 0);
    return () => { document.removeEventListener('mousedown', out); window.removeEventListener('resize', re); window.removeEventListener('scroll', re, true); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAct(0); }, [q, co]);
  useEffect(() => { listRef.current?.querySelector(`[data-i="${act}"]`)?.scrollIntoView({ block: 'nearest' }); }, [act]);

  const close = () => { setOpen(false); setQ(''); setMsg(null); setTimeout(() => btn.current?.focus(), 0); };
  const pick = (model, info = {}) => { onChange?.(model, info); close(); };
  const scan = async (code) => {
    setMsg({ tone: 'busy', text: `Looking up barcode ${code}…` });
    const r = await lookupBarcode(line, code, opts);
    if (r.model) { pick(r.model, { company: r.company, via: r.via, code }); return; }
    setMsg(r.several.length ? { tone: 'bad', text: `Barcode ${code} fits several models — pick one:`, several: r.several } : { tone: 'bad', text: `No model found for barcode ${code} — search by name instead.` });
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAct((a) => Math.min(a + 1, list.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAct((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const t = q.trim();
      // a scanner types the barcode and Enter: a barcode that is not a model name is looked up
      if (t && looksLikeBarcode(t) && !list.some((o) => o.model.toUpperCase() === t.toUpperCase())) { scan(t); return; }
      if (list[act]) pick(list[act].model, { company: list[act].company, via: 'list' });
    }
  };

  return (
    <>
      <button type="button" ref={btn} aria-label={label} aria-haspopup="listbox" aria-expanded={open} title={value || placeholder} data-model={value || ''}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => { if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setOpen(true); } }}
        className={`lp-mp-btn ${className} ${invalid ? 'border-red-400' : ''}`}>
        <span className="min-w-0 flex-1 text-left">
          <span className={`block truncate ${value ? 'font-semibold text-slate-900' : 'text-slate-500'}`}>{value || placeholder}</span>
          {value && (cur?.company || cur?.code) && <span className="block truncate text-fs-11 font-bold uppercase tracking-wide text-slate-500">{[cur.company, cur.code].filter(Boolean).join(' · ')}</span>}
        </span>
        <ChevronDown size={15} className="shrink-0 text-slate-500" aria-hidden />
      </button>
      {open && pos && createPortal(
        <div ref={pop} role="dialog" aria-label={`${label} — pick a model`} className="lp-mp-pop" style={{ left: pos.left, width: pos.width, maxHeight: pos.maxH, top: pos.top, bottom: pos.bottom }}>
          <div className="lp-mp-search">
            <Search size={16} className="shrink-0 text-slate-400" aria-hidden />
            <input ref={inp} value={q} onChange={(e) => { setQ(e.target.value); setMsg(null); }} onKeyDown={onKey} aria-label="Search model, company or code — or scan a barcode"
              placeholder="Search model, company, code — or scan" className="min-w-0 flex-1 bg-transparent text-fs-15 outline-none" autoComplete="off" spellCheck={false} />
            {q && <button type="button" aria-label="Clear search" onClick={() => { setQ(''); inp.current?.focus(); }} className="rounded p-1 text-slate-400 hover:bg-slate-100"><X size={15} /></button>}
            <span className="hidden items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-fs-11 font-bold text-slate-600 sm:inline-flex" title="A barcode scanner works here: scan the qty's label"><ScanBarcode size={13} aria-hidden /> scan ok</span>
          </div>
          {companies.length > 1 && (
            // the companies of this hour / today / the line first as chips; every other brand in "More…"
            <div className="lp-mp-cos" role="group" aria-label="Company">
              {['', ...companies.slice(0, CHIPS), ...(co && !companies.slice(0, CHIPS).includes(co) ? [co] : [])].map((c) => (
                <button key={c || 'all'} type="button" aria-pressed={co === c} onClick={() => { setCo(c); inp.current?.focus(); }} className={`lp-mp-co ${co === c ? 'is-on' : ''}`}>{c || 'All companies'}</button>
              ))}
              {companies.length > CHIPS && (
                <select aria-label="More companies" value="" onChange={(e) => { if (e.target.value) setCo(e.target.value); inp.current?.focus(); }} className="lp-mp-co lp-mp-more">
                  <option value="">More… ({companies.length - CHIPS})</option>
                  {companies.slice(CHIPS).sort((a, b) => a.localeCompare(b)).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              )}
            </div>
          )}
          {msg && (
            <div className={`px-3 py-1.5 text-fs-13 font-semibold ${msg.tone === 'bad' ? 'bg-red-50 text-red-800' : msg.tone === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-sky-50 text-sky-900'}`} role="status">
              {msg.text}
              {msg.several && <div className="mt-1 flex flex-wrap gap-1">{msg.several.map((m) => <button key={m.model} type="button" onClick={() => pick(m.model, { company: m.company, via: 'code' })} className="rounded border border-red-300 bg-white px-2 py-0.5 font-bold text-slate-900 hover:bg-red-100">{m.model}{m.company ? ` · ${m.company}` : ''}</button>)}</div>}
            </div>
          )}
          <div ref={listRef} role="listbox" aria-label="Models" className="lp-mp-list">
            {noneLabel && !q.trim() && <button type="button" role="option" aria-selected={!value} data-testid="mp-none" onClick={() => pick('', { via: 'none' })} className={`lp-mp-item ${!value ? 'is-cur' : ''}`}><span className="min-w-0 flex-1 truncate italic text-slate-600">{noneLabel}</span></button>}
            {list.length === 0 && <div className="px-3 py-4 text-center text-fs-13 text-slate-500">{q && looksLikeBarcode(q) ? 'Press Enter to look up this barcode' : err && !opts.length ? 'Model list could not be read — type the model name' : 'No model matches'}</div>}
            {list.map((o, i) => (
              <div key={o.model}>
                {(i === 0 || list[i - 1].group !== o.group) && <div className="lp-mp-group">{GROUP[o.group]}{o.group === 'all' && line ? ` ${line}` : ''}</div>}
                <button type="button" role="option" aria-selected={o.model === value} data-i={i} onMouseEnter={() => setAct(i)} onClick={() => pick(o.model, { company: o.company, via: 'list' })}
                  className={`lp-mp-item ${i === act ? 'is-act' : ''} ${o.model === value ? 'is-cur' : ''}`}>
                  <span className="min-w-0 flex-1 truncate font-mono font-bold text-slate-900">{o.model}</span>
                  {o.qty > 0 && <span className="shrink-0 font-mono text-fs-12 font-bold text-emerald-700">{o.qty} qty</span>}
                  {o.company && <span className="lp-mp-cochip">{o.company}</span>}
                  {o.code && <span className="hidden shrink-0 font-mono text-fs-11 text-slate-400 sm:inline">{o.code}</span>}
                </button>
              </div>
            ))}
          </div>
          {q.trim() && !looksLikeBarcode(q) && !list.some((o) => o.model.toUpperCase() === q.trim().toUpperCase()) && (
            <button type="button" onClick={() => pick(q.trim(), { via: 'typed' })} className="border-t border-slate-200 px-3 py-2 text-left text-fs-13 font-semibold text-blue-700 hover:bg-blue-50">Use “{q.trim()}” as written</button>
          )}
          <div className="lp-mp-foot">↑↓ move · Enter pick · Esc close · scanner: scan the label</div>
        </div>,
        document.body,
      )}
    </>
  );
}

/**
 * 07-12-2026: "Scan piece" — scan each repaired / rejected piece: its model is looked up and handed to onModel
 * (the form adds a row of 1 or +1 on that model's row). The box stays open for the next scan.
 */
export function ScanPiece({ line, hour = [], day = [], onModel, label = 'Scan qty' }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState(null);
  const [n, setN] = useState(0);
  const inp = useRef(null);
  const { opts } = useModelOptions(line, hour, day);
  useEffect(() => { if (open) setTimeout(() => inp.current?.focus(), 0); }, [open]);
  const go = async () => {
    const c = code.trim();
    if (!c) return;
    setMsg({ tone: 'busy', text: `Looking up ${c}…` });
    const r = await lookupBarcode(line, c, opts);
    if (r.model) { onModel(r.model, { company: r.company, via: r.via, code: c }); setN((x) => x + 1); setMsg({ tone: 'ok', text: `✓ ${r.model}${r.company ? ` · ${r.company}` : ''} — +1` }); }
    else setMsg({ tone: 'bad', text: r.several.length ? `${c}: several models (${r.several.map((m) => m.model).join(', ')}) — add the row by hand` : `${c}: no model found` });
    setCode('');
    inp.current?.focus();
  };
  if (!open) {
    return <button type="button" data-testid="scan-piece" onClick={() => setOpen(true)} title="Scan the label of each unit: its model is found and the row filled (+1 per unit)"
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-600 bg-white px-3 text-fs-14 font-bold text-emerald-800 hover:bg-emerald-50"><ScanBarcode size={15} aria-hidden /> {label}</button>;
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50/60 px-2 py-1" data-testid="scan-box">
      <ScanBarcode size={16} className="text-emerald-700" aria-hidden />
      <input ref={inp} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } if (e.key === 'Escape') setOpen(false); }}
        aria-label="Scan the piece barcode" placeholder="Scan the barcode…" autoComplete="off" spellCheck={false}
        className="h-8 w-56 min-w-0 rounded border border-emerald-300 bg-white px-2 font-mono text-fs-14 outline-none focus:border-emerald-600" />
      {n > 0 && <span className="text-fs-12 font-bold text-emerald-800">{n} scanned</span>}
      {msg && <span role="status" className={`text-fs-13 font-semibold ${msg.tone === 'bad' ? 'text-red-700' : msg.tone === 'ok' ? 'text-emerald-800' : 'text-sky-800'}`}>{msg.text}</span>}
      <button type="button" aria-label="Close scanning" onClick={() => { setOpen(false); setMsg(null); setN(0); }} className="rounded p-1 text-slate-500 hover:bg-white"><X size={15} /></button>
    </div>
  );
}
