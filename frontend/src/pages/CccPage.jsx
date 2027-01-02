import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, RefreshCw, Pencil, Check, AlertTriangle, Copy, X } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../components/AuthGate';
import { ConfirmPopup } from '../components/Popup';
import CccSheet, { NAVY, btn } from '../components/ccc/CccSheet';
import CccSpec from '../components/ccc/CccSpec';
import CccSummary from '../components/ccc/CccSummary';
import CccOptions from '../components/ccc/CccOptions';
import CccHistory from '../components/ccc/CccHistory';
import { CccList, CccNew, CccFromCcm } from '../components/ccc/CccSaved';
import { applyOps, cccBook, freeName, moneyIn, opsOf } from '../utils/ccc';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { serverToday } from '../utils/serverTime';
import { ddt } from '../utils/fmt';

/**
 * CCC · Customer cost comparison (02-01-2027, plant: "CCM jaisa ek CCC bana do, customer cost comparison — aadhi screen me Dixon ka, aadhi me
 * competitor ka, upar model selection; multiple value alag alag daal kar multiple comparison, alag alag spec; cost me US aur China dono ki
 * currency, live dikhti bhi rahe; jab jab change kare to variance bhi store hota rahe cost ke hisaab se"). The rules: backend/lib/ccc.php.
 * Nothing has a Save button: a box that is left goes to the server as an operation, the answer carries the comparison with its history.
 */
const KEY = 'ems.ccc'; const memo = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const keep = (x) => { try { localStorage.setItem(KEY, JSON.stringify({ ...memo(), ...x })); } catch { /* storage blocked */ } };
const newId = (p) => `${p}${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 8)}`;
const fix = (s) => ({ ...s, opts: s.opts.map((o) => ({ ...o, cells: !o.cells || Array.isArray(o.cells) ? {} : o.cells })) });

/** the two rates in use, where they come from, and a fixed rate when the plant wants its own */
function Rates({ sheet, live, op, refresh, busy }) {
  const [edit, setEdit] = useState(false); const [v, setV] = useState({}); const on = sheet ? sheet.fxLive : true, fx = sheet?.fx || live?.rates || {}; const box = 'h-8 w-20 rounded border border-slate-300 bg-white px-1.5 text-right font-mono text-fs-13 font-bold';
  const bad = ['USD', 'CNY'].some((c) => !(moneyIn(v[c]).v > 0)); const upd = live?.upd ? new Date(live.upd) : null; const day = upd && !Number.isNaN(upd.getTime()) ? upd.toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }).replace(/\//g, '-') : ddt(String(live?.at || '').slice(0, 10));
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="ccc-fx">
      <span className="inline-flex items-center gap-1.5 text-fs-12 font-bold" style={{ color: on && live?.rates ? '#166534' : '#92400E' }}><span aria-hidden style={{ width: 8, height: 8, borderRadius: 9, background: on && live?.rates ? '#16A34A' : '#D97706' }} />{on ? (live?.rates ? 'Live' : 'Live rate not read') : 'Fixed rate'}</span>
      {edit ? <form className="flex flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); if (bad) return; op({ t: 'fx', live: false, rates: { USD: moneyIn(v.USD).v, CNY: moneyIn(v.CNY).v } }); setEdit(false); }}>
        {[['USD', '$1 = ₹'], ['CNY', '¥1 = ₹']].map(([c, l]) => <label key={c} className="text-fs-13 font-bold text-slate-700">{l} <input value={v[c]} onChange={(e) => setV({ ...v, [c]: e.target.value })} inputMode="decimal" className={box} aria-label={`₹ for 1 ${c}`} data-testid={`ccc-fx-${c}`} /></label>)}
        <button type="submit" disabled={bad} className={`${btn} h-8 border-transparent text-white disabled:opacity-50`} style={{ background: NAVY }} data-testid="ccc-fx-ok">Use this rate</button><button type="button" onClick={() => setEdit(false)} className={`${btn} h-8 border-slate-300 bg-white text-slate-700`}>Cancel</button></form>
        : <><b className="font-mono text-fs-13" style={{ color: NAVY }} data-testid="ccc-usd">$1 = ₹ {fx.USD ? Number(fx.USD).toFixed(2) : '—'}</b><b className="font-mono text-fs-13" style={{ color: NAVY }} data-testid="ccc-cny">¥1 = ₹ {fx.CNY ? Number(fx.CNY).toFixed(2) : '—'}</b>
          <span className="text-fs-12 text-slate-500">{!on && live?.rates ? `live now: $ ${Number(live.rates.USD).toFixed(2)}, ¥ ${Number(live.rates.CNY).toFixed(2)}` : live?.rates ? `${day}${live.stale ? ' (no internet, last rate)' : ''}` : ''}</span>
          <button type="button" onClick={refresh} disabled={busy} className="inline-flex h-8 items-center rounded-md px-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-50" aria-label="Read the live rate again" title={`Read the live rate again${live?.src ? ` — ${live.src}, one new rate a day` : ''}`}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} /></button>
          {sheet && (on ? <button type="button" onClick={() => { setV({ USD: fx.USD || '', CNY: fx.CNY || '' }); setEdit(true); }} className="h-8 rounded-md px-1.5 text-fs-12 font-bold text-slate-600 hover:bg-slate-100" title="Write a rate of your own; it stays till you go back to the live one" data-testid="ccc-fx-fix">Own rate</button>
            : <><button type="button" onClick={() => { setV({ USD: fx.USD || '', CNY: fx.CNY || '' }); setEdit(true); }} className="h-8 rounded-md px-1.5 text-fs-12 font-bold text-slate-600 hover:bg-slate-100">Change</button><button type="button" disabled={!live?.rates} onClick={() => op({ t: 'fx', live: true, rates: { USD: live.rates.USD, CNY: live.rates.CNY } })} className="h-8 rounded-md px-1.5 text-fs-12 font-bold text-emerald-800 hover:bg-slate-100 disabled:opacity-50" data-testid="ccc-fx-live">Use the live rate</button></>)}</>}
    </div>);
}

export default function CccPage() {
  const me = useAuth() || {}; const canCcm = me.role === 'admin' || (me.pages || []).includes('ccm');   // a login with CCC alone is not offered the parts of CCM
  const [list, setList] = useState(null); const [sheet, setSheet] = useState(null); const [live, setLive] = useState(null); const [models, setModels] = useState([]);
  const [tab, setTab0] = useState('sum'); const [sel, setSel] = useState({ o: '', c: '' }); const [hOpt, setHOpt] = useState(''); const [pop, setPop] = useState(''); const [spec, setSpec] = useState(null); const [ask, setAsk] = useState(null); const [msg, setMsg] = useState(null); const [st, setSt] = useState({ k: 'ok', at: '' }); const [fxBusy, setFxBusy] = useState(false); const [ren, setRen] = useState(null); const [load, setLoad] = useState(true);
  const q = useRef([]), busy = useRef(false), timer = useRef(null), id = useRef(''), one = useRef(false), alive = useRef(true), flushRef = useRef(null);
  const flash = useCallback((m) => setMsg(m), []); useEffect(() => { if (!msg) return undefined; const t = setTimeout(() => setMsg(null), msg.ok ? 5000 : 12000); return () => clearTimeout(t); }, [msg]);
  const setTab = (t) => { setTab0(t); setMsg(null); if (t === 'saved') api.ccc({ list: 1 }).then((j) => { setList(j.list || []); if (j.live) setLive(j.live); }).catch(() => {}); };
  const take = (s0) => { const s = fix(s0); setSheet(q.current.length ? applyOps(s, q.current) : s); };
  const wait = (ms) => { clearTimeout(timer.current); timer.current = setTimeout(() => flushRef.current?.(), ms); };
  // every change goes to the server in order; no answer = tried again, refused = told and left out
  const flush = async () => {
    if (busy.current || !q.current.length) return; busy.current = true; const sid = id.current, batch = q.current.slice(0, one.current ? 1 : 500); setSt({ k: 'busy' }); let next = 0;
    try { const j = await api.cccPost({ action: 'ops', id: sid, ops: batch }); if (sid === id.current) { q.current.splice(0, batch.length); take(j.sheet); setSt({ k: 'ok', at: String(j.sheet.upd).slice(11, 16) }); } }
    catch (e) {
      if (e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 408) { if (batch.length > 1) one.current = true; else { q.current.splice(0, 1); setMsg({ ok: false, text: `Not saved: ${e.message}` }); try { const j = await api.ccc({ id: sid }); if (sid === id.current) take(j.sheet); } catch { /* the next answer brings it */ } setSt({ k: 'ok', at: '' }); } }
      else { next = 5000; setSt({ k: 'err', text: e.message || String(e) }); }
    }
    busy.current = false; if (q.current.length) wait(next || 30); else one.current = false;
  };
  flushRef.current = flush;
  const op = useCallback((x) => { const L = Array.isArray(x) ? x : [x]; q.current.push(...L); setSheet((s) => (s ? applyOps(s, L) : s)); setSt({ k: 'busy' }); wait(350); }, []);
  const put = (o, i, f, text) => { const L = opsOf(o.o, i, f, text); if (!L.length) { flash({ ok: false, text: `"${text}" is not a ${f === 'p' ? 'price' : 'number'} — nothing changed.` }); return; } setMsg((m) => (m && !m.ok ? null : m)); op(L); };
  const settle = async () => { for (let k = 0; k < 60 && q.current.length; k += 1) { await flushRef.current(); if (q.current.length) await new Promise((r) => { setTimeout(r, 200); }); } return !q.current.length; };
  const open = async (sid, then) => {
    if (sid !== id.current && !(await settle())) { setMsg({ ok: false, text: 'The last changes are not saved yet (no answer from the server) — this comparison stays open until they are.' }); return; }
    try { const j = await api.ccc({ id: sid }); if (!alive.current) return; id.current = sid; q.current = []; setLive(j.live || null); const s = fix(j.sheet); setSheet(s); setSt({ k: 'ok', at: '' }); const m = memo().sel?.[sid] || {}; setSel({ o: s.opts.some((o) => o.o === m.o) ? m.o : s.opts.find((o) => o.s === 'o').o, c: s.opts.some((o) => o.o === m.c) ? m.c : s.opts.find((o) => o.s === 'c').o }); setHOpt(''); keep({ id: sid }); then?.(); }
    catch (e) { setMsg({ ok: false, text: e.message || String(e) }); if (e.status === 404 || /not in the list/.test(e.message || '')) { keep({ id: '' }); setTab0('saved'); } }
  };
  useEffect(() => {
    alive.current = true; api.modelMaster().then((j) => setModels((j.rows || []).filter((r) => r.active !== false && r.model))).catch(() => {});
    api.ccc({ list: 1 }).then(async (j) => { const l = j.list || []; setList(l); setLive(j.live || null); const want = l.find((h) => h.id === memo().id) || l[0]; if (want) await open(want.id); else setTab0('saved'); setLoad(false); }).catch((e) => { setLoad(false); setList([]); setMsg({ ok: false, text: e.message || String(e) }); });
    const t = setInterval(() => { if (!document.hidden && id.current && !q.current.length && !busy.current) { const sid = id.current; api.ccc({ id: sid }).then((j) => { if (sid === id.current && !q.current.length && !busy.current) { setLive(j.live || null); setSheet((s) => (s && s.rev === j.sheet.rev && s.fx.USD === j.sheet.fx.USD && s.fx.CNY === j.sheet.fx.CNY ? s : fix(j.sheet))); } }).catch(() => {}); } }, 60000);
    const leave = (e) => { if (q.current.length) { flushRef.current?.(); e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', leave);
    return () => { alive.current = false; clearInterval(t); window.removeEventListener('beforeunload', leave); clearTimeout(timer.current); if (q.current.length) flushRef.current?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (s, v) => setSel((x) => { const n = { ...x, [s]: v }; keep({ sel: { ...(memo().sel || {}), [id.current]: n } }); return n; });
  const refresh = async () => { setFxBusy(true); try { const j = await api.ccc({ fx: 1, force: 1 }); if (j.live) setLive(j.live); if (!j.live || j.live.stale) setMsg({ ok: false, text: 'The live rate could not be read now (no internet on the server?). The last rate stays.' }); else { setMsg({ ok: true, text: `Live rate read: $1 = ₹ ${j.live.rates.USD.toFixed(2)}, ¥1 = ₹ ${j.live.rates.CNY.toFixed(2)}.` }); if (id.current && (await settle())) await open(id.current); } } catch (e) { setMsg({ ok: false, text: e.message || String(e) }); } setFxBusy(false); };
  const make = async (x, ccm) => { if (!(await settle())) throw new Error('The last changes are not saved yet — try again in a moment.'); const j = await api.cccPost({ action: 'new', sheet: x }); setList((l) => [{ id: j.sheet.id, name: j.sheet.name, opts: [], items: j.sheet.items.length, upd: j.sheet.upd, fx: j.sheet.fx }, ...(l || [])]); await open(j.sheet.id, () => { setTab0('half'); setPop(ccm ? 'ccm' : ''); }); };
  const copy = async (h) => { try { if (!(await settle())) return; const j = await api.cccPost({ action: 'copy', id: h.id, name: freeName(`${h.name.replace(/ \(copy\)( \(\d+\))?$/, '').slice(0, 90)} (copy)`, (list || []).map((x) => x.name)) }); await open(j.sheet.id, () => { setTab0('half'); setMsg({ ok: true, text: `"${j.sheet.name}" is a copy — change it freely, the first one stays.` }); }); api.ccc({ list: 1 }).then((k) => setList(k.list || [])).catch(() => {}); } catch (e) { setMsg({ ok: false, text: e.message || String(e) }); } };
  const del = (h) => setAsk({ title: `Remove "${h.name}"?`, text: 'The comparison and its variance history go out of the list.', ok: 'Yes, remove', tone: 'red', onOk: async () => { try { if (h.id === id.current) { q.current = []; } const j = await api.cccPost({ action: 'del', id: h.id }); setList(j.list || []); if (h.id === id.current) { id.current = ''; setSheet(null); keep({ id: '' }); } } catch (e) { setMsg({ ok: false, text: e.message || String(e) }); } } });
  const S = sheet; const a = S?.opts.find((o) => o.o === sel.o) || S?.opts.find((o) => o.s === 'o'), b = S?.opts.find((o) => o.o === sel.c) || S?.opts.find((o) => o.s === 'c');
  const show = S ? tab : 'saved';
  // the spec popup: { i the item, s the side that was clicked, ids the list its arrows go through }
  const specIt = S && spec ? S.items.find((x) => x.i === spec.i) : null; const specIds = (spec?.ids || S?.items.map((x) => x.i) || []).filter((i) => S?.items.some((x) => x.i === i)), specAt = specIt ? specIds.indexOf(specIt.i) : -1;
  const closeSpec = () => { const k = spec; setSpec(null); setTimeout(() => document.querySelector(`.ccc-sp[data-i="${k?.i}"][data-col="${k?.s}sp"]`)?.focus(), 30); };
  const excel = () => downloadXlsx(buildXlsx(cccBook(S, a, b)), `CCC ${S.name.replace(/[^\w .-]+/g, ' ').replace(/ +/g, ' ').trim()}.xlsx`);
  return (
    <div className="flex flex-col gap-3 p-3" data-testid="ccc"><ConfirmPopup ask={ask} onClose={() => setAsk(null)} />
      <section className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex flex-wrap gap-1.5" role="tablist">{[['sum', 'Summary'], ['half', 'Half & half'], ['all', 'All options'], ['log', 'Variance history'], ['saved', 'Saved comparisons']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={show === k} disabled={!S && k !== 'saved'} onClick={() => setTab(k)} data-testid={`ccc-t-${k}`} className={`${btn} disabled:opacity-40 ${show === k ? 'text-white' : 'text-slate-600 hover:bg-slate-100'}`} style={show === k ? { background: NAVY, borderColor: NAVY } : { borderColor: 'transparent', background: 'transparent' }}>{l}</button>)}</div>
          <span className="ml-auto flex flex-wrap items-center gap-2">{S && <span className="inline-flex items-center gap-1 text-fs-12 font-bold" style={{ color: st.k === 'err' ? '#B91C1C' : '#64748B' }} data-testid="ccc-state" role="status">{st.k === 'busy' ? 'Saving …' : st.k === 'err' ? <><AlertTriangle size={13} /> Not saved yet, trying again</> : <><Check size={13} /> Saved{st.at ? ` ${st.at}` : ''}</>}</span>}
            <button type="button" onClick={() => setPop('new')} className={`${btn} border-transparent text-white`} style={{ background: NAVY }} data-testid="ccc-new"><Plus size={14} /> New comparison</button></span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-slate-100 pt-2">
          {S && (ren != null ? <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); if (ren.trim() && ren.trim() !== S.name) op({ t: 'name', v: ren.trim().slice(0, 100) }); setRen(null); }}><input autoFocus value={ren} onChange={(e) => setRen(e.target.value)} maxLength={100} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-fs-14 font-bold" style={{ width: 300 }} aria-label="Name of the comparison" data-testid="ccc-rename" /><button type="submit" className={`${btn} border-transparent text-white`} style={{ background: NAVY }}>OK</button></form>
            : <span className="inline-flex max-w-full items-center gap-1"><select value={S.id} onChange={(e) => open(e.target.value)} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-fs-14 font-extrabold" style={{ color: NAVY, maxWidth: 380, minWidth: 0 }} aria-label="Comparison" data-testid="ccc-pick">{[...((list || []).some((h) => h.id === S.id) ? [] : [{ id: S.id, name: S.name }]), ...(list || [])].map((h) => <option key={h.id} value={h.id}>{h.id === S.id ? S.name : h.name}</option>)}</select>
              <button type="button" onClick={() => setRen(S.name)} className="inline-flex h-9 items-center rounded-md px-2 text-slate-500 hover:bg-slate-100" aria-label="Rename" title="Rename"><Pencil size={14} /></button><button type="button" onClick={() => copy(S)} className="inline-flex h-9 items-center rounded-md px-2 text-slate-500 hover:bg-slate-100" aria-label="Copy this comparison" title="Copy this comparison" data-testid="ccc-copy"><Copy size={14} /></button></span>)}
          <span className="ml-auto"><Rates key={S?.id || 'x'} sheet={S} live={live} op={op} refresh={refresh} busy={fxBusy} /></span>
        </div>
      </section>
      {msg && createPortal(<div className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-fs-14 font-semibold shadow-2xl ${msg.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`} style={{ position: 'fixed', left: '50%', bottom: 76, transform: 'translateX(-50%)', zIndex: 1100, width: 'max-content', maxWidth: 'min(640px, calc(100vw - 24px))' }} role={msg.ok ? 'status' : 'alert'} data-testid="ccc-msg"><span className="min-w-0 flex-1">{msg.text}</span><button type="button" onClick={() => setMsg(null)} aria-label="Close the message" className="shrink-0"><X size={16} /></button></div>, document.body)}
      {load && !S ? <div className="p-4 text-fs-14 text-slate-600">Reading …</div> : show === 'saved' ? <CccList list={list} live={live} cur={S?.id || ''} onOpen={(x) => open(x, () => setTab0('sum'))} onCopy={copy} onDel={del} onNew={() => setPop('new')} />
        : show === 'sum' ? <CccSummary sheet={S} a={a} b={b} setA={(v) => choose('o', v)} setB={(v) => choose('c', v)} excel={excel} goLog={(o) => { setHOpt(o); setTab('log'); }} goHalf={() => setTab('half')} openItem={(i) => setSpec({ i, s: 'o', ids: null })} />
        : show === 'all' ? <CccOptions sheet={S} open={(o, c) => { choose('o', o); choose('c', c); setTab('half'); }} />
          : show === 'log' ? <CccHistory sheet={S} opt={hOpt} setOpt={setHOpt} today={serverToday()} />
            : <CccSheet key={S.id} sheet={S} op={op} aId={a.o} bId={b.o} setA={(v) => choose('o', v)} setB={(v) => choose('c', v)} models={models} newId={newId} openCcm={canCcm ? () => setPop('ccm') : null} flash={flash} goLog={(o) => { setHOpt(o); setTab('log'); }} excel={excel} put={put} openSpec={(i, s, ids) => setSpec({ i, s, ids })} />}
      {specIt && a && b && <CccSpec sheet={S} it={specIt} a={a} b={b} side={spec.s} op={op} put={put} newId={newId} flash={flash} pos={specAt >= 0 ? `${specAt + 1} of ${specIds.length}` : ''} onClose={closeSpec}
        onPrev={specAt > 0 ? () => setSpec((x) => ({ ...x, i: specIds[specAt - 1] })) : null} onNext={specAt >= 0 && specAt < specIds.length - 1 ? () => setSpec((x) => ({ ...x, i: specIds[specAt + 1] })) : null} />}
      {pop === 'new' && <CccNew models={models} names={(list || []).map((x) => x.name)} canCcm={canCcm} newId={newId} onClose={() => setPop('')} onMake={make} />}
      {pop === 'ccm' && canCcm && S && <CccFromCcm have={S.items} newId={newId} onClose={() => setPop('')} onTake={(L) => op({ t: 'items', o: a.o, oc: b.o, items: L })} />}
    </div>);
}
