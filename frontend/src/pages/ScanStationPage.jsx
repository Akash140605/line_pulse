import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { serverToday } from '../utils/serverTime';
import { buildXlsx, downloadXlsx } from '../utils/xlsxWriter';
import { scan as ruleScan, newSession, describe, validate, learn, trySamples, ERR } from '../utils/scanRules';
import { useAuth } from '../components/AuthGate';

/**
 * Scan Station (10-12-2026, plant: "scanning wala software … admin se access de dena, design wese hi rkhna … test mode me
 * bna do, abhi live me mt change krna"). The Dixon Scan Station desktop program (Documents\DixonScanStation) on a Dixon MES
 * page: the same screen (line, company, model list, MODEL → SERIAL NO. → CARTON, counters, reports, model screen) and the
 * same rules and texts (utils/scanRules.js = Rules.cs). TEST MODE ONLY: pieces, rejections and models go to the TEST
 * database (api/scanstation.php); the line database is only read (models, duplicate check, "line database" report).
 */
const NAVY = '#0B1424';
const BLUE = '#2563EB';
const nf = (v) => (v == null ? '—' : Number(v).toLocaleString('en-IN'));
const pct = (a, b) => (b > 0 ? ((a / b) * 100).toFixed(1) : '—');
const hhmm = (t) => String(t || '').slice(11, 19);
const dmy = (d) => { const [y, m, dd] = String(d).split('-'); const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m) - 1]; return `${dd}-${mon}-${y}`; };
const wd = (d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${d}T00:00:00`).getDay()];
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const STEPS = [[1, 'MODEL'], [2, 'SERIAL NO.'], [3, 'CARTON']];
const TONE = { info: BLUE, ok: '#16A34A', bad: '#DC2626', warn: '#D97706' };
const lsGet = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

let audio = null;
function beep(ok) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(); const g = audio.createGain();
    o.frequency.value = ok ? 1250 : 330; o.type = ok ? 'sine' : 'square';
    g.gain.value = 0.08; o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + (ok ? 0.12 : 0.45));
  } catch { /* no sound */ }
}

const btnS = 'inline-flex items-center justify-center gap-1.5 rounded border border-slate-400 bg-white px-2 text-fs-13 font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-40';

export default function ScanStationPage() {
  const me = useAuth();
  const isAdmin = (me?.role || 'admin') === 'admin';
  const today = serverToday();
  const [line, setLineS] = useState(() => lsGet('lp.scan.line', '3'));
  const [station, setStation] = useState(() => lsGet('lp.scan.station', 'Web-1'));
  const [tab, setTab] = useState('scan');
  const [M, setM] = useState(null);          // { models, companies, source, at, db }
  const [online, setOnline] = useState(null);
  const [err, setErr] = useState('');
  const [co, setCo] = useState('');
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(null);    // highlighted in the list
  const [model, setModel] = useState(null);  // in use
  const [sess, setSess] = useState(null);
  const [banner, setBanner] = useState({ tone: 'info', text: 'Choose a model and press Enter.' });
  const [counts, setCounts] = useState({ ok: 0, rej: 0 });
  const [T, setT] = useState(null);          // today in TEST
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState('');
  const [edit, setEdit] = useState(null);    // model screen: { model } | company screen: { company }
  const scanRef = useRef(null); const searchRef = useRef(null);
  const setLine = (l) => { setLineS(l); lsSet('lp.scan.line', l); };

  useEffect(() => { const t = setInterval(() => setClock(new Date().toLocaleTimeString('en-GB')), 1000); return () => clearInterval(t); }, []);

  const loadModels = useCallback(async () => {
    setErr('');
    try { const j = await api.scanStation({ line, what: 'models' }); setM(j); setOnline(!String(j.source || '').startsWith('saved')); }
    catch (e) { setErr(String(e.message || e)); setOnline(false); }
  }, [line]);
  const loadToday = useCallback(async () => { try { setT(await api.scanStation({ line, what: 'today', day: serverToday() })); } catch { /* next time */ } }, [line]);
  useEffect(() => { setM(null); setModel(null); setSess(null); setPick(null); setCounts({ ok: 0, rej: 0 }); setBanner({ tone: 'info', text: 'Choose a model and press Enter.' }); loadModels(); loadToday(); }, [loadModels, loadToday]);
  // the last model of the line comes back
  useEffect(() => { if (!M || model) return; const id = Number(lsGet(`lp.scan.model${line}`, 0)); const m = (M.models || []).find((x) => x.mmId === id); if (m) { setPick(m.mmId); use(m); } }, [M]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    if (!M) return [];
    const k = q.trim().toLowerCase();
    return (M.models || []).filter((m) => (!co || String(m.companyId) === co) && (!k || m.model.toLowerCase().includes(k) || m.code.toLowerCase().includes(k)));
  }, [M, co, q]);

  function use(m) {
    if (!m) return;
    setModel(m); setSess(newSession(m)); lsSet(`lp.scan.model${line}`, String(m.mmId));
    setBanner(m.mBlocked || m.cBlocked ? { tone: 'bad', text: `Model ${m.model} is BLOCKED in the master.` } : { tone: 'info', text: `Model ${m.model} ready. ${m.panel ? 'Scan the MODEL label.' : 'Scan the SERIAL NUMBER.'}` });
    setTimeout(() => scanRef.current?.focus(), 50);
  }

  const reject = (r) => {
    setCounts((c) => ({ ...c, rej: c.rej + 1 })); beep(false);
    setBanner({ tone: 'bad', text: r.message });
    if (r.error) api.scanPost({ action: 'reject', line: Number(line), mmId: model.mmId, barcode: r.scanned, error: r.error, station }).then(loadToday).catch(() => {});
  };

  async function onScan(raw) {
    if (!model || !sess || busy) return;
    let r = ruleScan(model, sess, raw);
    if (!r.ok) { if (r.error || r.message !== 'Empty scan.') reject(r); return; }
    // a new serial: packed before? (TEST, and the line read only)
    if (sess.step === 2 && sess.productScans === 0) {
      setBusy(true);
      try {
        const d = await api.scanPost({ action: 'check', line: Number(line), product: r.scanned });
        if (d.dup) { setBusy(false); reject({ ...r, ok: false, error: ERR.duplicate, message: `This serial number is already packed${d.where === 'line' ? ' on the line' : ' (test)'}.` }); return; }
        if (d.liveError) setBanner({ tone: 'warn', text: `Line not reachable for the duplicate check — checked in TEST only. ${r.message}` });
      } catch (e) { setBusy(false); setBanner({ tone: 'warn', text: `Duplicate check failed: ${e.message || e}` }); return; }
      setBusy(false);
    }
    if (!r.complete) { setSess(r.session); if (!(sess.step === 2 && banner.tone === 'warn')) setBanner({ tone: 'info', text: r.message }); beep(true); return; }
    // the last carton: the server checks the whole piece again and saves it in TEST
    setBusy(true);
    try {
      const s = r.session;
      const j = await api.scanPost({ action: 'piece', line: Number(line), mmId: model.mmId, component: s.component, product: s.product, cartons: s.cartons, station });
      if (j.ok) { setCounts((c) => ({ ...c, ok: c.ok + 1 })); beep(true); setBanner({ tone: 'ok', text: `Piece OK — saved (TEST). ${s.product}` }); setSess(newSession(model)); loadToday(); }
      else { setCounts((c) => ({ ...c, rej: c.rej + 1 })); beep(false); setBanner({ tone: 'bad', text: j.message || 'Not saved.' }); loadToday(); }
    } catch (e) { setBanner({ tone: 'bad', text: `Not saved: ${e.message || e}` }); }
    setBusy(false);
  }

  // keys of the desktop program: Esc clears the piece, F2 model search, F5 reload
  useEffect(() => {
    const k = (e) => {
      if (edit) return;
      if (e.key === 'F2') { e.preventDefault(); searchRef.current?.focus(); }
      else if (e.key === 'F5') { e.preventDefault(); loadModels(); loadToday(); }
      else if (e.key === 'Escape' && model) { setSess(newSession(model)); setBanner({ tone: 'info', text: 'Piece cleared. Start again.' }); scanRef.current?.focus(); }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [edit, model, loadModels, loadToday]);

  const company = (M?.companies || []).find((c) => String(c.companyId) === co);
  const pickM = (M?.models || []).find((m) => m.mmId === pick) || null;
  const rulesOf = model || pickM;

  return (
    <div className="flex flex-col gap-0 rounded-xl border border-slate-300 bg-slate-50 shadow-sm" data-testid="scan-station" style={{ minHeight: 720 }}>
      {/* title bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-t-xl px-4 py-2 text-white" style={{ background: NAVY, borderBottom: '4px solid #F97316' }}>
        <div className="flex h-11 w-11 items-center justify-center rounded-md text-fs-22" style={{ background: '#C2410C' }} aria-hidden>📦</div>
        <div className="font-extrabold tracking-wide" style={{ fontSize: 26 }}>DIXON&nbsp; SCAN STATION</div>
        <label className="ml-2 flex items-center gap-2 text-fs-14 font-bold">Line
          <select value={line} onChange={(e) => setLine(e.target.value)} className="h-9 rounded border-0 px-2 text-fs-16 font-bold" style={{ minWidth: 150, color: "#0F172A", background: "#FFFFFF" }} data-testid="scan-line">
            {['1', '2', '3', '4'].map((l) => <option key={l} value={l}>Line {l}</option>)}
          </select>
        </label>
        <span className="rounded px-3 py-1.5 text-fs-13 font-extrabold" style={{ background: online == null ? '#475569' : online ? '#15803D' : '#B91C1C' }}>● {online == null ? '…' : online ? 'ONLINE' : 'OFFLINE'}</span>
        <span className="rounded px-4 py-1.5 font-extrabold" style={{ background: '#F59E0B', color: '#fff', fontSize: 19 }} data-testid="scan-mode">TEST MODE</span>
        <div className="text-fs-12 leading-tight text-slate-200">
          <button type="button" className="font-bold text-white hover:underline" title="Name of this scanning PC" onClick={() => { const n = window.prompt('Station name (this PC):', station); if (n && n.trim()) { setStation(n.trim().slice(0, 40)); lsSet('lp.scan.station', n.trim().slice(0, 40)); } }}>{station}</button> · Line {line}
          <div>Saving to the test database</div>
        </div>
        <div className="ml-auto font-mono font-extrabold" style={{ fontSize: 26 }}>{clock}</div>
      </div>

      {err && <div className="ml-2 mr-2 mt-3 rounded border border-red-300 bg-red-50 p-2 text-fs-13 text-red-800">{err}</div>}

      <div className="lp-scan-grid grid flex-1 gap-3 p-3" style={{ gridTemplateColumns: 'minmax(300px, 410px) 1fr' }}>
        {/* left: company, model list, buttons, rules */}
        <div className="flex min-w-0 flex-col gap-2">
          <label className="text-fs-13 font-bold text-slate-700">🏢 Company
            <select value={co} onChange={(e) => setCo(e.target.value)} className="mt-1 h-9 w-full rounded border border-slate-400 bg-white px-2 text-fs-14">
              <option value="">All companies</option>
              {(M?.companies || []).map((c) => <option key={c.companyId} value={c.companyId}>{c.title}{c.blocked ? '   [BLOCKED]' : ''}{c.test ? '  (TEST)' : ''}</option>)}
            </select>
          </label>
          <label className="text-fs-13 font-bold text-slate-700">🔎 Model <span className="font-normal">(type name or code, F2)</span>
            <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { use(pickM || list[0]); } if (e.key === 'ArrowDown' && list.length) { e.preventDefault(); const i = list.findIndex((m) => m.mmId === pick); setPick(list[Math.min(list.length - 1, i + 1)].mmId); } if (e.key === 'ArrowUp' && list.length) { e.preventDefault(); const i = list.findIndex((m) => m.mmId === pick); setPick(list[Math.max(0, i - 1)].mmId); } }}
              className="mt-1 h-9 w-full rounded border border-slate-400 bg-white px-2 text-fs-14 font-normal" data-testid="scan-search" />
          </label>
          <div className="overflow-auto rounded border border-slate-400 bg-white font-mono text-fs-13" style={{ height: 260 }} role="listbox" aria-label="Models" data-testid="scan-models">
            {!M && !err && <div className="p-2 text-slate-500">Loading models…</div>}
            {list.map((m) => (
              <div key={m.mmId} role="option" aria-selected={pick === m.mmId} onClick={() => setPick(m.mmId)} onDoubleClick={() => use(m)}
                className="cursor-default truncate px-1.5" style={pick === m.mmId ? { background: BLUE, color: '#fff' } : m.mBlocked || m.cBlocked ? { color: '#B91C1C' } : undefined}>
                {m.model}  ({m.code}){m.mBlocked || m.cBlocked ? '  [BLOCKED]' : ''}{m.test ? '  · TEST' : ''}
              </div>
            ))}
            {M && !list.length && <div className="p-2 text-slate-500">No model.</div>}
          </div>
          <button type="button" onClick={() => use(pickM || list[0])} disabled={!list.length} className="flex h-12 items-center justify-center gap-2 rounded font-extrabold text-white disabled:opacity-50" style={{ background: BLUE, fontSize: 17 }} data-testid="scan-use">▶ Use this model&nbsp;(Enter)</button>
          <div className="grid grid-cols-3 gap-1.5">
            <button type="button" className={`${btnS} h-9`} style={{ background: '#DCFCE7' }} disabled={!isAdmin || !M} onClick={() => setEdit({ model: { mmId: 0, companyId: Number(co) || 0, model: '', code: '', len: 20, clen: 20, np: 1, nc: 1, vs: 0, ve: 0, mBlocked: false } })} title={isAdmin ? '' : 'Admin only'} data-testid="scan-addmodel">📦 Add model</button>
            <button type="button" className={`${btnS} h-9`} disabled={!isAdmin || !pickM} onClick={() => setEdit({ model: { ...pickM } })} title={isAdmin ? '' : 'Admin only'}>💾 Edit model</button>
            <button type="button" className={`${btnS} h-9`} onClick={() => { loadModels(); loadToday(); }}>🔄 Reload (F5)</button>
            <button type="button" className={`${btnS} h-9`} disabled={!isAdmin || !M} onClick={() => setEdit({ company: { companyId: 0, title: '', panel: true, blocked: false } })}>🏢 Add company</button>
            <button type="button" className={`${btnS} h-9`} disabled={!isAdmin || !company} onClick={() => setEdit({ company: { ...company } })} title={company ? '' : 'Choose a company first'}>🏢 Edit company</button>
            <span />
          </div>
          <div className="flex-1 overflow-auto rounded border border-slate-400 bg-white p-2 text-fs-13 leading-snug" style={{ minHeight: 140, background: '#F8FAFF' }} data-testid="scan-rules">
            {rulesOf ? (<><div className="mb-1 font-mono text-fs-12 text-slate-600">· {rulesOf.model}  (code {rulesOf.code}, MMId {rulesOf.mmId}){rulesOf.test ? ' · TEST' : ''}</div>{describe(rulesOf).map((t, i) => <div key={i} className="mb-1">{t}</div>)}</>) : <span className="text-slate-500">The rules of the model appear here.</span>}
          </div>
          <div className="text-fs-12 font-bold text-slate-600">Scanning rules — {model ? 'model in use' : 'model chosen in the list'}</div>
        </div>

        {/* right: Scan | Reports */}
        <div className="flex min-w-0 flex-col rounded border border-slate-300 bg-white">
          <div className="flex border-b border-slate-300 bg-slate-100" role="tablist">
            {[['scan', '📦 Scan'], ['reports', '📊 Reports']].map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className="px-6 py-2 text-fs-15 font-bold" style={tab === k ? { background: '#fff', borderBottom: '3px solid #F97316' } : { color: '#334155' }} data-testid={`scan-tab-${k}`}>{t}</button>)}
          </div>
          {tab === 'scan' ? (
            <div className="flex flex-col gap-2 p-3" onClick={(e) => { if (!['INPUT', 'SELECT', 'BUTTON', 'TEXTAREA'].includes(e.target.tagName)) scanRef.current?.focus(); }}>
              <div className="lp-scan-steps grid grid-cols-3 gap-2">
                {STEPS.filter(([n]) => n > 1 || !model || model.panel).map(([n, t]) => {
                  const st = !sess ? 'wait' : sess.step === n ? 'now' : sess.step > n ? 'done' : 'wait';
                  return <div key={n} className="flex h-14 items-center justify-center rounded font-extrabold text-white" style={{ fontSize: 21, background: st === 'now' ? BLUE : st === 'done' ? '#16A34A' : '#94A3B8' }} data-testid={`scan-step-${n}`} data-state={st}>{n}&nbsp; {t}</div>;
                })}
              </div>
              <label className="text-fs-12 font-bold text-slate-600">SCAN <span className="font-normal">(cursor must be in this box)</span>
                <input ref={scanRef} autoComplete="off" spellCheck={false} disabled={!model || busy}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const v = e.currentTarget.value; e.currentTarget.value = ''; onScan(v); } }}
                  placeholder={model ? 'Scan here…' : 'Choose a model first'} className="lp-scan-input mt-1 h-14 w-full rounded border-2 border-slate-400 px-3 font-mono outline-none focus:border-blue-600" style={{ fontSize: 30, background: '#FEFCE8' }} data-testid="scan-input" />
              </label>
              <div className="flex min-h-[96px] items-center gap-4 rounded px-5 py-4 text-white" style={{ background: TONE[banner.tone] }} data-testid="scan-banner" data-tone={banner.tone}>
                <span aria-hidden style={{ fontSize: 44 }}>{banner.tone === 'ok' ? '✔' : banner.tone === 'bad' ? '✖' : banner.tone === 'warn' ? '⚠' : '▶'}</span>
                <div className="flex-1 text-center font-extrabold" style={{ fontSize: 26 }}>{banner.text}</div>
              </div>
              <div className="grid grid-cols-2 gap-x-6 font-mono text-fs-14 text-slate-800">
                <div>Model&nbsp;&nbsp; {sess?.component || '—'}</div><div>Serial&nbsp; {sess?.product || '—'}</div>
                <div>Carton&nbsp; {sess?.cartons?.join(', ') || '—'}</div><div>Session: {counts.ok} OK · {counts.rej} rejected</div>
              </div>
              <div className="lp-scan-tiles grid gap-2" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
                {[['PACKED TODAY', nf(T?.packed), '#16A34A', '✅'], ['REJECTED TODAY', nf(T?.rejected), '#DC2626', '❌'], ['SESSION OK / REJ', `${counts.ok} / ${counts.rej}`, '#0F172A', '🔄'], ['MODELS TODAY', nf(T?.byModel?.length), BLUE, '📦'], ['LAST PIECE', T?.last ? hhmm(T.last.t) : '—', '#0F172A', '✔']].map(([k, v, c, i]) => (
                  <div key={k} className="rounded border border-slate-200 bg-white p-2 shadow-sm"><div className="text-fs-12 font-bold text-slate-500">{k}</div><div className="flex items-end justify-between"><span className="font-extrabold" style={{ color: c, fontSize: 24 }}>{v}</span><span aria-hidden style={{ fontSize: 22 }}>{i}</span></div></div>
                ))}
              </div>
              <div className="lp-scan-lists grid gap-2" style={{ gridTemplateColumns: '1fr 220px' }}>
                <div className="min-w-0">
                  <div className="text-fs-12 font-bold text-slate-600">Recent scans (this line, TEST)</div>
                  <div className="overflow-auto rounded border border-slate-300" style={{ maxHeight: 260 }}>
                    <table className="w-full text-fs-12" data-testid="scan-recent"><thead><tr className="text-left text-white" style={{ background: '#1E293B' }}>{['Time', 'Result', 'Model', 'Serial number', 'Carton', 'Message'].map((h) => <th key={h} className="whitespace-nowrap px-2 py-1">{h}</th>)}</tr></thead>
                      <tbody>{(T?.recent || []).map((r, i) => <tr key={i} className="border-t border-slate-100" style={r.result === 'OK' ? undefined : { background: '#FEF2F2' }}><td className="px-2 py-0.5 font-mono">{hhmm(r.t)}</td><td className="px-2 font-bold" style={{ color: r.result === 'OK' ? '#15803D' : '#B91C1C' }}>{r.result}</td><td className="px-2">{r.model}</td><td className="px-2 font-mono">{r.serial}</td><td className="px-2 font-mono">{r.carton}</td><td className="px-2">{r.msg}</td></tr>)}
                        {!T?.recent?.length && <tr><td colSpan={6} className="px-2 py-2 text-slate-500">No scan today yet.</td></tr>}</tbody></table>
                  </div>
                </div>
                <div>
                  <div className="text-fs-12 font-bold text-slate-600">Today by model (TEST)</div>
                  <table className="w-full rounded border border-slate-300 text-fs-12"><thead><tr className="text-left text-white" style={{ background: '#1E293B' }}><th className="px-2 py-1">Model</th><th className="px-2 text-right">Pieces</th><th className="px-2 text-right">Share</th></tr></thead>
                    <tbody>{(T?.byModel || []).map((x) => <tr key={x.mmId} className="border-t border-slate-100"><td className="truncate px-2">{x.model}</td><td className="px-2 text-right">{nf(x.n)}</td><td className="px-2 text-right">{pct(x.n, T.packed)}%</td></tr>)}
                      <tr className="border-t border-slate-300 font-bold"><td className="px-2">Total</td><td className="px-2 text-right">{nf(T?.packed || 0)}</td><td /></tr></tbody></table>
                </div>
              </div>
            </div>
          ) : <Reports line={line} models={M?.models || []} companies={M?.companies || []} today={today} />}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-4 border-t border-slate-300 px-3 py-1 text-fs-12 text-slate-600">
        <span>{station}</span><span style={{ color: online ? '#15803D' : '#B91C1C' }}>Line {line}: {online == null ? '…' : online ? 'online' : 'offline'}</span>
        <span>{M ? `${(M.models || []).length} models (${M.source})` : ''}</span><span>Saving to: TEST database ({M?.db || '…'})</span>
        <span>TEST: scans are not counted by the dashboard. Duplicates are also checked against the line (read only). Nothing is written to the line database.</span>
      </div>

      {edit?.model && <ModelScreen m0={edit.model} models={M?.models || []} companies={M?.companies || []} line={line} onClose={() => setEdit(null)} onNewCompany={() => setEdit({ company: { companyId: 0, title: '', panel: true, blocked: false }, back: edit.model })}
        onSaved={async (id) => { setEdit(null); await loadModels(); setPick(id); }} />}
      {edit?.company && <CompanyScreen c0={edit.company} line={line} onClose={() => setEdit(edit.back ? { model: edit.back } : null)} onSaved={async (id) => { await loadModels(); setEdit(edit.back ? { model: { ...edit.back, companyId: id } } : null); setCo(edit.back ? co : String(id)); }} />}
    </div>
  );
}

function Modal({ title, children, onClose, wide }) {
  return (
    <div className="fixed inset-0 flex items-center justify-center p-4" style={{ background: "rgba(15,23,42,0.55)", zIndex: 9999 }} role="dialog" aria-modal="true" aria-label={title}>
      <div className="flex max-h-full w-full flex-col overflow-hidden rounded-lg bg-white shadow-xl" style={{ maxWidth: wide ? 1180 : 520 }}>
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-4 py-2"><b className="text-fs-15">{title}</b><button type="button" onClick={onClose} className="px-2 text-fs-18" aria-label="Close">✕</button></div>
        {children}
      </div>
    </div>
  );
}

const fld = 'h-9 rounded border border-slate-400 px-2 text-fs-14';

function ModelScreen({ m0, models, companies, line, onClose, onSaved, onNewCompany }) {
  const [m, setMm] = useState(() => ({ ...m0, vs: m0.vs || 0, ve: m0.ve || 0 }));
  const [fixed, setFixed] = useState(() => (m0.vs || 0) > 0);
  const [smp, setSmp] = useState({ label: '', serial: '', carton: '' });
  const [test, setTest] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const c = companies.find((x) => x.companyId === m.companyId);
  const full = { ...m, vs: fixed ? m.vs : 0, ve: fixed ? m.ve : 0, panel: c ? c.panel : true, cBlocked: c ? c.blocked : false, company: c?.title || '' };
  const v = validate(full, models);
  const set = (k, val) => setMm((o) => ({ ...o, [k]: val }));
  const num = (k, lo, hi) => (e) => set(k, Math.max(lo, Math.min(hi, Number(e.target.value) || 0)));
  const save = async () => {
    setBusy(true); setMsg('');
    try {
      const j = await api.scanPost({ action: 'model', line: Number(line), model: full });
      if (j.ok) onSaved(j.mmId); else setMsg((j.errors || []).join(' '));
    } catch (e) { setMsg(String(e.message || e)); }
    setBusy(false);
  };
  return (
    <Modal title={m.mmId ? `Edit model (TEST) — MMId ${m.mmId}` : 'Add model (TEST)'} onClose={onClose} wide>
      <div className="grid gap-4 overflow-auto p-4" style={{ gridTemplateColumns: '1fr 1fr' }} data-testid="scan-model-screen">
        <div className="grid items-center gap-x-3 gap-y-2 text-fs-14" style={{ gridTemplateColumns: '170px 1fr' }}>
          <b>Company</b><span className="flex gap-2"><select className={`${fld} flex-1`} value={m.companyId || ''} onChange={(e) => set('companyId', Number(e.target.value))}><option value="" />{companies.map((x) => <option key={x.companyId} value={x.companyId}>{x.title}{x.test ? ' (TEST)' : ''}</option>)}</select><button type="button" className={`${btnS} h-9 px-3`} onClick={onNewCompany}>New…</button></span>
          <b>Model name</b><input className={fld} value={m.model} onChange={(e) => set('model', e.target.value)} data-testid="mm-name" />
          <b>Model code</b><input className={fld} value={m.code} onChange={(e) => set('code', e.target.value.trim())} data-testid="mm-code" />
          <span /><span className="text-fs-12 text-slate-500">The part of the serial number that identifies this model, e.g. 1N57 or MWMSA075.</span>
          <b>Serial number length</b><span><input type="number" className={`${fld} w-24`} value={m.len} onChange={num('len', 0, 200)} /> characters (0 = any length)</span>
          <b>Carton barcode length</b><span><input type="number" className={`${fld} w-24`} value={m.clen} onChange={num('clen', 0, 200)} /> characters (0 = any length)</span>
          <span>Serial labels per piece</span><span><input type="number" className={`${fld} w-24`} value={m.np} onChange={num('np', 1, 10)} /> normally 1</span>
          <span>Carton labels per piece</span><span><input type="number" className={`${fld} w-24`} value={m.nc} onChange={num('nc', 1, 10)} /> normally 1</span>
          <span /><label className="flex items-center gap-2"><input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} /> Model code at a fixed position in the serial number</label>
          <span>Code position</span><span className="flex items-center gap-2">from character <input type="number" disabled={!fixed} className={`${fld} w-20`} value={m.vs} onChange={num('vs', 0, 200)} /> to <input type="number" disabled={!fixed} className={`${fld} w-20`} value={m.ve} onChange={num('ve', 0, 200)} /></span>
          <span /><span className="text-fs-12 text-slate-500">Only used when the company does not scan the model label. Leave off to accept the code anywhere in the serial.</span>
          <span /><label className="flex items-center gap-2 text-red-700"><input type="checkbox" checked={!!m.mBlocked} onChange={(e) => set('mBlocked', e.target.checked)} /> Blocked (cannot be scanned)</label>
        </div>
        <div className="flex min-w-0 flex-col gap-2 text-fs-13">
          <b>Scanning rules for this model</b>
          <div className="rounded border border-slate-400 p-2" style={{ background: '#EFF6FF' }}>{describe(full).map((t, i) => <div key={i} className="mb-1">{t}</div>)}</div>
          <fieldset className="rounded border border-slate-300 p-2"><legend className="px-1">Fill from real labels (optional)</legend>
            {[['label', 'Model label'], ['serial', 'Serial'], ['carton', 'Carton']].map(([k, t]) => <label key={k} className="mb-1 flex items-center gap-2"><span className="w-24">{t}</span><input className={`${fld} flex-1 font-mono`} value={smp[k]} onChange={(e) => setSmp((o) => ({ ...o, [k]: e.target.value }))} /></label>)}
            <div className="mt-1 flex justify-center gap-2">
              <button type="button" className={`${btnS} h-8 px-3`} onClick={() => { const l = learn(full, smp.label, smp.serial, smp.carton, fixed); setMm((o) => ({ ...o, len: l.model.len, clen: l.model.clen, code: l.model.code, vs: l.model.vs, ve: l.model.ve })); setTest(l.notes); }}>Set lengths from these labels</button>
              <button type="button" className={`${btnS} h-8 px-3`} onClick={() => setTest(trySamples(full, smp.label, smp.serial, smp.carton).lines)} data-testid="mm-try">Test these labels</button>
            </div>
          </fieldset>
          <b>Label test</b>
          <div className=" rounded border border-slate-300 bg-slate-50 p-2 font-mono text-fs-12" style={{ minHeight: 60, whiteSpace: 'pre-wrap' }} data-testid="mm-test">{test.join('\n')}</div>
          <b>Checks before saving</b>
          <div className="rounded border p-2" style={{ background: v.errors.length ? '#FEF2F2' : '#F0FDF4', borderColor: v.errors.length ? '#FCA5A5' : '#86EFAC' }} data-testid="mm-checks">
            {v.errors.map((t) => <div key={t} className="text-red-700">✗ {t}</div>)}
            {v.warnings.map((t) => <div key={t} className="text-amber-700">⚠ {t}</div>)}
            {!v.errors.length && <div className="text-emerald-700">✓ Ready to save.</div>}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3">
        <span className="flex-1 text-fs-13 text-slate-600">TEST: saved only in the test database. The line and the dashboard are not changed.{msg && <b className="ml-2 text-red-700">{msg}</b>}</span>
        <button type="button" className={`${btnS} h-10 px-6`} onClick={onClose}>Cancel</button>
        <button type="button" disabled={busy || v.errors.length > 0} onClick={save} className="h-10 rounded px-8 font-bold text-white disabled:opacity-50" style={{ background: BLUE }} data-testid="mm-save">Save model</button>
      </div>
    </Modal>
  );
}

function CompanyScreen({ c0, line, onClose, onSaved }) {
  const [c, setC] = useState(c0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const save = async () => {
    setBusy(true); setMsg('');
    try { const j = await api.scanPost({ action: 'company', line: Number(line), company: c }); if (j.ok) onSaved(j.companyId); else setMsg(j.error || 'Not saved'); }
    catch (e) { setMsg(String(e.message || e)); }
    setBusy(false);
  };
  return (
    <Modal title={c.companyId ? `Edit company (TEST) — ${c0.title}` : 'Add company (TEST)'} onClose={onClose}>
      <div className="flex flex-col gap-3 p-4 text-fs-14" data-testid="scan-company-screen">
        <label className="flex flex-col gap-1 font-bold">Company name<input className={`${fld} font-normal`} value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} data-testid="co-name" /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!c.panel} onChange={(e) => setC({ ...c, panel: e.target.checked })} /> The model label is scanned first (AllowPanelScan)</label>
        <label className="flex items-center gap-2 text-red-700"><input type="checkbox" checked={!!c.blocked} onChange={(e) => setC({ ...c, blocked: e.target.checked })} /> Blocked (no model of this company can be scanned)</label>
        <div className="text-fs-12 text-slate-500">TEST: saved only in the test database. The line is not changed.{msg && <b className="ml-2 text-red-700">{msg}</b>}</div>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
        <button type="button" className={`${btnS} h-10 px-6`} onClick={onClose}>Cancel</button>
        <button type="button" disabled={busy || !c.title.trim()} onClick={save} className="h-10 rounded px-8 font-bold text-white disabled:opacity-50" style={{ background: BLUE }} data-testid="co-save">Save company</button>
      </div>
    </Modal>
  );
}

/** Reports tab: TEST database or the line database (read only), as the desktop program */
function Reports({ line, models, companies, today }) {
  const [src, setSrc] = useState('test');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [co, setCo] = useState('');
  const [R, setR] = useState(null);
  const [sub, setSub] = useState('daily');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('Choose a day or period and press Show.');
  const byId = useMemo(() => Object.fromEntries(models.map((m) => [m.mmId, m])), [models]);
  const show = async (f = from, t = to) => {
    setBusy(true); setMsg('Loading…');
    try { const j = await api.scanStation({ line, what: 'report', from: f, to: t, src }); setR(j); setMsg(`Loaded in ${j.sec} s from ${src === 'test' ? 'the TEST database' : `Line ${line} — production (line database, read only)`}.`); }
    catch (e) { setR(null); setMsg(String(e.message || e)); }
    setBusy(false);
  };
  const quick = (f, t) => { setFrom(f); setTo(t); show(f, t); };
  const monthStart = today.slice(0, 8) + '01';
  const lastMonthEnd = addDays(monthStart, -1);
  const S = useMemo(() => {
    if (!R) return null;
    const okCo = (id) => !co || String(byId[id]?.companyId) === co;
    const P = R.pieces.filter((p) => okCo(p[2])); const J = R.rejects.filter((r) => okCo(r[1]));
    const days = {}; const mods = {}; const hours = {}; const rej = {}; const dm = {};
    for (const [d, h, id, name, n, first, last] of P) {
      const x = days[d] || (days[d] = { d, n: 0, rej: 0, models: new Set(), first, last, hrs: {} });
      x.n += n; x.models.add(id); if (first < x.first) x.first = first; if (last > x.last) x.last = last; x.hrs[h] = (x.hrs[h] || 0) + n;
      const m = mods[id] || (mods[id] = { id, name: byId[id]?.model || name || `MMId ${id}`, n: 0, rej: 0, days: new Set(), first, last });
      m.n += n; m.days.add(d); if (first < m.first) m.first = first; if (last > m.last) m.last = last;
      hours[h] = (hours[h] || 0) + n; dm[`${d}|${id}`] = (dm[`${d}|${id}`] || 0) + n;
    }
    for (const [d, id, msgT, n] of J) {
      (days[d] || (days[d] = { d, n: 0, rej: 0, models: new Set(), first: '', last: '', hrs: {} })).rej += n;
      if (mods[id]) mods[id].rej += n;
      rej[msgT || '(no message)'] = (rej[msgT || '(no message)'] || 0) + n;
    }
    const D = Object.values(days).sort((a, b) => a.d.localeCompare(b.d));
    const Mo = Object.values(mods).sort((a, b) => b.n - a.n);
    const tot = D.reduce((a, x) => a + x.n, 0); const totR = D.reduce((a, x) => a + x.rej, 0);
    const Rj = Object.entries(rej).sort((a, b) => b[1] - a[1]);
    const prodDays = D.filter((x) => x.n > 0);
    const best = prodDays.reduce((a, x) => (!a || x.n > a.n ? x : a), null);
    return { D, Mo, tot, totR, Rj, hours, dm, prodDays, best };
  }, [R, co, byId]);
  const one = from === to;
  const exportX = () => {
    if (!S) return;
    const H = (a) => a.map((v) => ({ v, s: 'head' }));
    const bestH = (x) => { const e = Object.entries(x.hrs).sort((a, b) => b[1] - a[1])[0]; return e ? `${String(e[0]).padStart(2, '0')}:00–${String(Number(e[0]) + 1).padStart(2, '0')}:00 (${e[1]})` : ''; };
    const sheets = [
      { name: 'Summary', cols: [{ width: 26 }, { width: 30 }], rows: [[{ v: `Dixon Scan Station — Line ${line}`, s: 'title' }], [{ v: `${src === 'test' ? 'TEST database' : 'Line database (read only)'} · ${dmy(from)}${one ? '' : ` to ${dmy(to)}`}`, s: 'subtitle' }], [],
        ...[['Pieces packed', S.tot], ['Rejected scans', S.totR], ['Reject rate %', S.tot + S.totR ? Number(((S.totR / (S.tot + S.totR)) * 100).toFixed(1)) : 0], ['Models', S.Mo.length], ['Production days', S.prodDays.length], ['Average per day', S.prodDays.length ? Math.round(S.tot / S.prodDays.length) : 0]].map(([k, v]) => [{ v: k, s: 'metaLabel' }, { v, s: 'int' }])] },
      { name: 'Daily production', cols: [16, 10, 10, 10, 9, 11, 11, 24].map((w) => ({ width: w })), freezeRow: 1, rows: [H(['Date', 'Pieces', 'Rejected', 'Reject %', 'Models', 'First scan', 'Last scan', 'Best hour']), ...S.D.map((x) => [{ v: `${dmy(x.d)} ${wd(x.d)}`, s: 'text' }, { v: x.n, s: 'int' }, { v: x.rej, s: 'int' }, { v: pct(x.rej, x.n + x.rej), s: 'text' }, { v: x.models.size, s: 'int' }, { v: hhmm(x.first), s: 'text' }, { v: hhmm(x.last), s: 'text' }, { v: bestH(x), s: 'text' }])] },
      { name: 'Model-wise quantity', cols: [30, 10, 9, 10, 8, 11, 20, 20].map((w) => ({ width: w })), freezeRow: 1, rows: [H(['Model', 'Pieces', 'Share %', 'Rejected', 'Days', 'Avg / day', 'First scan', 'Last scan']), ...S.Mo.map((m) => [{ v: m.name, s: 'text' }, { v: m.n, s: 'int' }, { v: pct(m.n, S.tot), s: 'text' }, { v: m.rej, s: 'int' }, { v: m.days.size, s: 'int' }, { v: Math.round(m.n / Math.max(1, m.days.size)), s: 'int' }, { v: m.first, s: 'text' }, { v: m.last, s: 'text' }])] },
      one ? { name: 'Hourly', cols: [{ width: 16 }, { width: 10 }], rows: [H(['Hour', 'Pieces']), ...Object.entries(S.hours).sort((a, b) => a[0] - b[0]).map(([h, n]) => [{ v: `${String(h).padStart(2, '0')}:00`, s: 'text' }, { v: n, s: 'int' }])] }
        : { name: 'Day x model', cols: [{ width: 30 }, ...S.D.map(() => ({ width: 11 }))], freezeRow: 1, rows: [H(['Model', ...S.D.map((x) => dmy(x.d))]), ...S.Mo.map((m) => [{ v: m.name, s: 'text' }, ...S.D.map((x) => ({ v: S.dm[`${x.d}|${m.id}`] || 0, s: 'int' }))])] },
      { name: 'Rejections', cols: [{ width: 56 }, { width: 10 }, { width: 10 }], rows: [H(['Reason (Tab_FalseScan text)', 'Scans', 'Share %']), ...S.Rj.map(([k, n]) => [{ v: k, s: 'text' }, { v: n, s: 'int' }, { v: pct(n, S.totR), s: 'text' }])] },
    ];
    downloadXlsx(buildXlsx(sheets), `DixonScan Line${line} ${src === 'test' ? 'TEST' : 'LINE'} ${from}${one ? '' : `_${to}`}.xlsx`);
  };
  const chart = !S ? [] : (one || S.D.length <= 1) ? Object.entries(S.hours).sort((a, b) => a[0] - b[0]).map(([h, n]) => [`${String(h).padStart(2, '0')}h`, n]) : S.D.map((x) => [dmy(x.d).slice(0, 6), x.n]);
  const max = Math.max(1, ...chart.map((c) => c[1]));
  const qb = 'h-9 rounded border border-slate-300 bg-slate-100 px-4 text-fs-13 hover:bg-slate-200';
  return (
    <div className="flex flex-col gap-2 p-3 text-fs-13" data-testid="scan-reports">
      <div className="flex flex-wrap items-center gap-2">
        <b>Data</b>
        <select value={src} onChange={(e) => setSrc(e.target.value)} className={fld} data-testid="rep-src"><option value="test">TEST database (this station's test scans)</option><option value="line">Line {line} — production (line database, read only)</option></select>
        <b>From</b><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={fld} />
        <b>To</b><input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={fld} />
        <button type="button" className={qb} onClick={() => quick(today, today)}>Today</button>
        <button type="button" className={qb} onClick={() => quick(addDays(today, -1), addDays(today, -1))}>Yesterday</button>
        <button type="button" className={qb} onClick={() => quick(addDays(today, -6), today)}>Last 7 days</button>
        <button type="button" className={qb} onClick={() => quick(monthStart, today)}>This month</button>
        <button type="button" className={qb} onClick={() => quick(lastMonthEnd.slice(0, 8) + '01', lastMonthEnd)}>Last month</button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <b>Company</b><select value={co} onChange={(e) => setCo(e.target.value)} className={fld}><option value="">All companies</option>{companies.map((c) => <option key={c.companyId} value={c.companyId}>{c.title}</option>)}</select>
        <button type="button" disabled={busy} onClick={() => show()} className="h-9 rounded px-6 font-bold text-white disabled:opacity-50" style={{ background: BLUE }} data-testid="rep-show">🔎 Show</button>
        <button type="button" disabled={!S} onClick={exportX} className="h-9 rounded px-5 font-bold text-white disabled:opacity-50" style={{ background: '#16A34A' }} data-testid="rep-excel">⬇ Download Excel report</button>
        <span className="text-slate-500">{msg}</span>
      </div>
      <div className="grid grid-cols-6 gap-2">
        {[['PIECES PACKED', S ? nf(S.tot) : '—', '#16A34A', S && S.D.length === 1 ? `${dmy(S.D[0].d)} ${wd(S.D[0].d)}` : ''], ['REJECTED SCANS', S ? nf(S.totR) : '—', '#DC2626', S?.Rj[0] ? `top: ${S.Rj[0][0]}` : ''], ['REJECT RATE', S ? `${pct(S.totR, S.tot + S.totR)} %` : '—', '#DC2626', 'of all scans'],
          ['MODELS', S ? nf(S.Mo.length) : '—', BLUE, S?.Mo[0] ? `top: ${S.Mo[0].name}` : ''], ['PRODUCTION DAYS', S ? nf(S.prodDays.length) : '—', '#0F172A', S?.best ? `best ${dmy(S.best.d).slice(0, 6)}: ${nf(S.best.n)}` : ''], ['AVG / DAY', S && S.prodDays.length ? nf(Math.round(S.tot / S.prodDays.length)) : '—', '#0F172A', 'pieces per production day']].map(([k, v, c, sub2]) => (
          <div key={k} className="rounded border border-slate-200 bg-white p-2 shadow-sm"><div className="text-fs-12 font-bold text-slate-500">{k}</div><div className="font-extrabold" style={{ color: c, fontSize: 22 }}>{v}</div><div className="truncate text-fs-11 text-slate-500" title={sub2}>{sub2}</div></div>
        ))}
      </div>
      <div className="flex border-b border-slate-300">
        {[['daily', 'Daily production'], ['model', 'Model-wise quantity'], ['dm', 'Day × model'], ['hourly', 'Hourly'], ['rej', 'Rejections']].map(([k, t]) => <button key={k} type="button" onClick={() => setSub(k)} className="px-4 py-1.5 font-bold" style={sub === k ? { background: '#fff', border: '1px solid #CBD5E1', borderBottom: 'none' } : { color: '#334155' }}>{t}</button>)}
      </div>
      {S && (sub === 'daily' || sub === 'hourly') && chart.length > 0 && (
        <svg viewBox={`0 0 ${Math.max(400, chart.length * 70)} 220`} className="w-full" style={{ maxHeight: 260 }} role="img" aria-label="Pieces chart">
          {chart.map(([k, n], i) => { const h = (n / max) * 170; const x = 30 + i * 70; return (<g key={k}><rect x={x} y={190 - h} width={52} height={h} fill={BLUE}><title>{`${k}: ${n}`}</title></rect><text x={x + 26} y={184 - h} textAnchor="middle" fontSize="12">{n}</text><text x={x + 26} y={208} textAnchor="middle" fontSize="12">{k}</text></g>); })}
          <line x1="20" y1="190" x2={Math.max(400, chart.length * 70)} y2="190" stroke="#94A3B8" />
        </svg>
      )}
      {S && (
        <div className="overflow-auto rounded border border-slate-300" style={{ maxHeight: 360 }}>
          <table className="w-full text-fs-12" data-testid="rep-table">
            {sub === 'daily' && (<><thead><tr className="text-left text-white" style={{ background: '#1E293B' }}>{['Date', 'Pieces', 'Rejected', 'Reject %', 'Models', 'First scan', 'Last scan', 'Best hour'].map((h) => <th key={h} className="px-2 py-1">{h}</th>)}</tr></thead>
              <tbody>{S.D.map((x) => { const e = Object.entries(x.hrs).sort((a, b) => b[1] - a[1])[0]; return <tr key={x.d} className="border-t border-slate-100"><td className="px-2">{dmy(x.d)} {wd(x.d)}</td><td className="px-2">{nf(x.n)}</td><td className="px-2">{nf(x.rej)}</td><td className="px-2">{pct(x.rej, x.n + x.rej)}</td><td className="px-2">{x.models.size}</td><td className="px-2 font-mono">{hhmm(x.first)}</td><td className="px-2 font-mono">{hhmm(x.last)}</td><td className="px-2">{e ? `${String(e[0]).padStart(2, '0')}:00–${String(Number(e[0]) + 1).padStart(2, '0')}:00 (${e[1]})` : ''}</td></tr>; })}
                <tr className="border-t border-slate-300 font-bold"><td className="px-2">Total</td><td className="px-2">{nf(S.tot)}</td><td className="px-2">{nf(S.totR)}</td><td className="px-2">{pct(S.totR, S.tot + S.totR)}</td><td className="px-2">{S.Mo.length}</td><td colSpan={3} /></tr></tbody></>)}
            {sub === 'model' && (<><thead><tr className="text-left text-white" style={{ background: '#1E293B' }}>{['Model', 'Pieces', 'Share %', 'Rejected', 'Days', 'Avg / day', 'First scan', 'Last scan'].map((h) => <th key={h} className="px-2 py-1">{h}</th>)}</tr></thead>
              <tbody>{S.Mo.map((m) => <tr key={m.id} className="border-t border-slate-100"><td className="px-2">{m.name}</td><td className="px-2">{nf(m.n)}</td><td className="px-2">{pct(m.n, S.tot)}</td><td className="px-2">{nf(m.rej)}</td><td className="px-2">{m.days.size}</td><td className="px-2">{nf(Math.round(m.n / Math.max(1, m.days.size)))}</td><td className="px-2 font-mono">{m.first}</td><td className="px-2 font-mono">{m.last}</td></tr>)}</tbody></>)}
            {sub === 'dm' && (<><thead><tr className="text-left text-white" style={{ background: '#1E293B' }}><th className="px-2 py-1">Model</th>{S.D.map((x) => <th key={x.d} className="px-2 text-right">{dmy(x.d).slice(0, 6)}</th>)}</tr></thead>
              <tbody>{S.Mo.map((m) => <tr key={m.id} className="border-t border-slate-100"><td className="px-2">{m.name}</td>{S.D.map((x) => <td key={x.d} className="px-2 text-right">{S.dm[`${x.d}|${m.id}`] || ''}</td>)}</tr>)}</tbody></>)}
            {sub === 'hourly' && (<><thead><tr className="text-left text-white" style={{ background: '#1E293B' }}><th className="px-2 py-1">Hour</th><th className="px-2">Pieces</th></tr></thead>
              <tbody>{Object.entries(S.hours).sort((a, b) => a[0] - b[0]).map(([h, n]) => <tr key={h} className="border-t border-slate-100"><td className="px-2">{String(h).padStart(2, '0')}:00–{String(Number(h) + 1).padStart(2, '0')}:00</td><td className="px-2">{nf(n)}</td></tr>)}</tbody></>)}
            {sub === 'rej' && (<><thead><tr className="text-left text-white" style={{ background: '#1E293B' }}><th className="px-2 py-1">Reason</th><th className="px-2">Scans</th><th className="px-2">Share %</th></tr></thead>
              <tbody>{S.Rj.map(([k, n]) => <tr key={k} className="border-t border-slate-100"><td className="px-2">{k}</td><td className="px-2">{nf(n)}</td><td className="px-2">{pct(n, S.totR)}</td></tr>)}{!S.Rj.length && <tr><td colSpan={3} className="px-2 py-2 text-slate-500">No rejected scan.</td></tr>}</tbody></>)}
          </table>
        </div>
      )}
    </div>
  );
}
