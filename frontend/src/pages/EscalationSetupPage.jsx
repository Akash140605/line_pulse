import { ddt } from '../utils/fmt';
import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Save, RotateCcw, Copy, Pencil, X, History, ArrowUp, ArrowDown, Box, Users } from 'lucide-react';
import { api, LINE_IDS } from '../api';
import { useAuth } from '../components/AuthGate';
import EscChart from '../components/EscChart';
import { matrixFor, hasOwnMatrix, toMin, splitMin, fmtMin, LEVEL_COLORS, peopleFor, matrixRoles, normPos } from '../utils/escalation';

/**
 * Escalation matrix — admin setup (09-12-2026, plant: "admin mein setup mein sab manage karne ka dena"):
 *   Chart    the levels, the people of each level and the time of each breakdown type; one matrix for every line, and
 *            a line can have its own (copy of the every-line one, then change it)
 *   Types    the breakdown types (B1 line stopped, B2 line running with a problem …)
 *   People   who each role goes to on each line: the logins with that position (Setup → Users → Position); a role
 *            nobody holds yet goes to the admin (09-12-2026: "abhi sab admin par rakhna")
 *   History  who saved what, when
 * Saved through api/escalation.php (admin login only). The Breakdown escalation page and the Maintenance system read it.
 */
const inp = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-fs-13';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-fs-13 font-bold';
const clone = (x) => JSON.parse(JSON.stringify(x));

export default function EscalationSetupPage() {
  const [cfg, setCfg] = useState(null);
  const [err, setErr] = useState('');
  const [line, setLine] = useState('0');
  const [tab, setTab] = useState('chart');
  const [edit, setEdit] = useState(null);   // levels being edited (copy)
  const [types, setTypes] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const canEdit = useAuth()?.role === 'admin';   // 21-12-2026: a management login given this page sees it; only the admin changes it
  const [motion, setMotion] = useState(() => { try { return localStorage.getItem('esc3dStill') !== '1'; } catch { return true; } });
  const flipMotion = () => setMotion((m) => { try { localStorage.setItem('esc3dStill', m ? '1' : '0'); } catch { /* private mode */ } return !m; });
  // 26-12-2026: an answer without the matrix said "undefined is not valid JSON" — a plain message instead
  const load = () => api.escMatrix().then((j) => { if (!j || !j.types) throw new Error('Could not read the escalation matrix — press Refresh'); setCfg(j); setTypes(clone(j.types)); setErr(''); }).catch((e) => setErr(e.message || 'Could not read the matrix'));
  useEffect(() => { load(); }, []);
  const own = cfg && (line === '0' || hasOwnMatrix(cfg, line));
  const levels = useMemo(() => (cfg ? matrixFor(cfg, line) : []), [cfg, line]);

  const save = async (next, what) => {
    setBusy(true); setMsg('');
    try { const j = await api.saveEscMatrix(next, what); setCfg(j); setTypes(clone(j.types)); setEdit(null); setMsg(`Saved — ${what}`); }
    catch (e) { setMsg(`Not saved: ${e.message || e}`); }
    setBusy(false);
  };
  const withLevels = (lv) => ({ types: cfg.types, matrices: { ...cfg.matrices, [line]: { levels: lv.map((l, i) => ({ ...l, level: i + 1 })) } } });
  const lineName = line === '0' ? 'every assembly line' : `Assembly Line ${line}`;

  if (err) return <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-fs-14 text-red-800">{err}</div>;
  if (!cfg) return <div className="p-6 text-fs-14 text-slate-500">Reading the escalation matrix…</div>;

  const setLv = (i, f) => setEdit((e) => e.map((l, j) => (j === i ? f(clone(l)) : l)));
  const codes = cfg.types.map((t) => t.code);

  return (
    <div className="flex flex-col gap-3" data-testid="esc-setup">
      <section className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
        <h2 className="mr-2 text-fs-18 font-extrabold text-[#1F3864]">Line breakdown escalation</h2>
        <span className="text-fs-13 text-slate-500">{levels.length} levels · {levels.reduce((a, l) => a + l.boxes.length, 0)} boxes{cfg.updatedAt ? ` · saved ${ddt(cfg.updatedAt)} by ${cfg.updatedBy}` : ' · plant default, not saved yet'}</span>
        <div className="ml-auto flex flex-wrap gap-1" role="tablist" aria-label="Escalation setup">
          {[['chart', 'Chart'], ['people', 'People'], ['types', 'Breakdown types'], ['history', 'History']].filter(([k]) => canEdit || k === 'chart' || k === 'people').map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setEdit(null); }} className={`${btn} ${tab === k ? 'bg-[#1F3864] text-white' : 'border border-slate-300 bg-white text-slate-700'}`}>{l}</button>
          ))}
        </div>
      </section>
      {msg && <p role="status" className="rounded-md bg-slate-100 px-3 py-2 text-fs-13 font-semibold text-slate-700">{msg}</p>}

      {tab === 'chart' && (
        <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Line">
            {['0', ...LINE_IDS.map(String)].map((l) => (
              <button key={l} type="button" role="tab" aria-selected={line === l} onClick={() => { setLine(l); setEdit(null); }}
                className={`${btn} ${line === l ? 'bg-[#1F3864] text-white' : 'border border-slate-300 bg-white text-slate-700'}`}>
                {l === '0' ? 'All assembly lines (default)' : `Assembly Line ${l}`}{l !== '0' && hasOwnMatrix(cfg, l) ? ' · own' : ''}
              </button>
            ))}
            <span className="ml-auto flex flex-wrap gap-1.5">
              {canEdit && !edit && own && <button type="button" onClick={() => setEdit(clone(levels))} className={`${btn} bg-[#1F3864] text-white`}><Pencil size={14} aria-hidden /> Edit {lineName}</button>}
              {canEdit && !edit && !own && <button type="button" disabled={busy} onClick={() => save(withLevels(clone(levels)), `Line ${line}: own matrix (copy of every line)`)} className={`${btn} bg-[#1F3864] text-white`}><Copy size={14} aria-hidden /> Make own matrix for Line {line}</button>}
              {canEdit && !edit && line !== '0' && hasOwnMatrix(cfg, line) && <button type="button" disabled={busy} onClick={() => { const m = { ...cfg.matrices }; delete m[line]; save({ types: cfg.types, matrices: m }, `Line ${line}: back to the every-line matrix`); }} className={`${btn} border border-slate-300 bg-white text-slate-700`}><RotateCcw size={14} aria-hidden /> Use every-line matrix</button>}
            </span>
          </div>
          {canEdit && !own && !edit && <p className="rounded-md bg-sky-50 px-3 py-2 text-fs-13 text-sky-900">Assembly Line {line} uses the matrix of all assembly lines. Make its own to change people or times for this line only.</p>}
          {edit && <div className="flex flex-wrap items-center justify-end gap-2 text-fs-12 font-semibold text-slate-600">
            <span className="font-bold text-[#C2410C]">Escalate if not fixed in the time shown for each level</span>
            {cfg.types.map((t) => <span key={t.code} className="inline-flex items-center gap-1 rounded border border-slate-300 px-1.5 py-0.5"><span className="rounded px-1 text-fs-11 font-extrabold text-white" style={{ background: t.color }}>{t.code}</span>{t.label}</span>)}
          </div>}

          {!edit && (
            <div className="flex items-center gap-2">
              <span className="rounded-lg px-3 py-1.5 text-fs-16 font-extrabold text-white" style={{ background: '#0B2545' }} data-testid="esc-line-title">{line === '0' ? 'All assembly lines' : `Assembly Line ${line}`} — breakdown escalation</span>
              {line !== '0' && <span className="text-fs-12 font-semibold text-slate-500">{hasOwnMatrix(cfg, line) ? 'own matrix of this line' : 'same as all assembly lines'}</span>}
              <span className="flex-1" />
              <button type="button" onClick={flipMotion} aria-pressed={motion} className={`${btn} border border-slate-300 bg-white text-slate-700`}><Box size={14} aria-hidden /> {motion ? 'Motion on' : 'Motion off'}</button>
            </div>
          )}
          {!edit && <EscChart levels={levels} types={cfg.types} motion={motion} whoFor={(role) => peopleFor(cfg, role, line)} />}

          {edit && (
            <div className="flex flex-col gap-2" data-testid="esc-edit">
              {edit.map((l, i) => (
                <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-2 lg:grid-cols-[70px_1fr_auto]">
                  <div className="flex flex-col items-center gap-1">
                    <span className="inline-flex h-8 w-12 items-center justify-center rounded text-fs-13 font-extrabold text-white" style={{ background: LEVEL_COLORS[Math.min(9, i)] }}>L{i + 1}</span>
                    <span className="flex gap-0.5">
                      <button type="button" aria-label={`Move level ${i + 1} up`} disabled={i === edit.length - 1} onClick={() => setEdit((e) => { const n = [...e]; [n[i], n[i + 1]] = [n[i + 1], n[i]]; return n; })} className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"><ArrowUp size={14} /></button>
                      <button type="button" aria-label={`Move level ${i + 1} down`} disabled={i === 0} onClick={() => setEdit((e) => { const n = [...e]; [n[i], n[i - 1]] = [n[i - 1], n[i]]; return n; })} className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"><ArrowDown size={14} /></button>
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {l.boxes.map((b, k) => (
                      <div key={k} className="flex flex-wrap items-center gap-1.5">
                        <input aria-label={`Level ${i + 1} role ${k + 1}`} className={`${inp} w-56 font-bold`} value={b.role} placeholder="Role (e.g. Plant Head)" onChange={(e) => setLv(i, (x) => { x.boxes[k].role = e.target.value; return x; })} />
                        <input aria-label={`Level ${i + 1} name ${k + 1}`} className={`${inp} w-40`} value={b.name} placeholder="Name" onChange={(e) => setLv(i, (x) => { x.boxes[k].name = e.target.value; return x; })} />
                        <input aria-label={`Level ${i + 1} phone ${k + 1}`} className={`${inp} w-36`} value={b.phone} placeholder="Phone / WhatsApp" onChange={(e) => setLv(i, (x) => { x.boxes[k].phone = e.target.value; return x; })} />
                        <input aria-label={`Level ${i + 1} email ${k + 1}`} className={`${inp} w-52`} value={b.email} placeholder="Email" onChange={(e) => setLv(i, (x) => { x.boxes[k].email = e.target.value; return x; })} />
                        <button type="button" aria-label={`Remove ${b.role || 'box'}`} onClick={() => setLv(i, (x) => { x.boxes.splice(k, 1); return x; })} className="rounded p-1.5 text-red-700 hover:bg-red-50"><X size={14} /></button>
                      </div>
                    ))}
                    <button type="button" onClick={() => setLv(i, (x) => { x.boxes.push({ role: '', name: '', phone: '', email: '' }); return x; })} className="self-start text-fs-12 font-bold text-blue-700 hover:underline">+ Person / role at this level</button>
                    <div className="flex flex-wrap items-center gap-3 text-fs-12 font-semibold text-slate-600">
                      Told by: {[['app', 'MES app'], ['email', 'Email'], ['whatsapp', 'WhatsApp']].map(([k2, lab]) => (
                        <label key={k2} className="inline-flex items-center gap-1"><input type="checkbox" checked={!!l.notify?.[k2]} onChange={(e) => setLv(i, (x) => { x.notify = { ...(x.notify || {}), [k2]: e.target.checked }; return x; })} />{lab}</label>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <label className="inline-flex items-center gap-1.5 text-fs-12 font-bold text-slate-700"><input type="checkbox" checked={!!l.atOnce} onChange={(e) => setLv(i, (x) => { x.atOnce = e.target.checked; return x; })} />Report at once</label>
                    {!l.atOnce && codes.map((c) => {
                      const s = splitMin(l.times?.[c]);
                      return (
                        <span key={c} className="inline-flex items-center gap-1">
                          <span className="rounded px-1 text-fs-11 font-extrabold text-white" style={{ background: cfg.types.find((t) => t.code === c)?.color }}>{c}</span>
                          <input aria-label={`Level ${i + 1} ${c} time`} type="number" min="0" className={`${inp} w-20 text-right`} value={s.n}
                            onChange={(e) => setLv(i, (x) => { x.times = { ...x.times, [c]: toMin(e.target.value, s.unit) }; return x; })} />
                          <select aria-label={`Level ${i + 1} ${c} unit`} className={inp} value={s.unit} onChange={(e) => setLv(i, (x) => { x.times = { ...x.times, [c]: toMin(s.n, e.target.value) }; return x; })}>
                            <option value="min">min</option><option value="hr">hr</option><option value="day">days</option>
                          </select>
                        </span>
                      );
                    })}
                    <button type="button" onClick={() => setEdit((e) => e.filter((_, j) => j !== i))} className="inline-flex items-center gap-1 text-fs-12 font-bold text-red-700 hover:underline"><Trash2 size={13} aria-hidden /> Remove level</button>
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={edit.length >= 10} onClick={() => setEdit((e) => [...e, { level: e.length + 1, boxes: [{ role: '', name: '', phone: '', email: '' }], times: Object.fromEntries(codes.map((c) => [c, null])), atOnce: false, notify: { app: true, email: true, whatsapp: false } }])} className={`${btn} border border-slate-300 bg-white text-slate-700`}><Plus size={14} aria-hidden /> Add level on top</button>
                <span className="ml-auto flex gap-2">
                  <button type="button" onClick={() => setEdit(null)} className={`${btn} border border-slate-300 bg-white text-slate-700`}>Cancel</button>
                  <button type="button" disabled={busy} onClick={() => save(withLevels(edit), `${line === '0' ? 'Every line' : `Line ${line}`}: ${edit.length} levels saved`)} className={`${btn} bg-emerald-700 text-white`}><Save size={14} aria-hidden /> Save {lineName}</button>
                </span>
              </div>
              <p className="text-fs-12 text-slate-500">Level 1 is the floor (told first). A time is counted from the moment the line stopped; a level with no time for a type is skipped for that type. Rows with no role are dropped on save.</p>
            </div>
          )}
        </section>
      )}

      {tab === 'people' && (
        <section className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3" data-testid="esc-people">
          <h3 className="flex items-center gap-2 text-fs-15 font-extrabold text-slate-800"><Users size={16} aria-hidden /> Who gets each level, line by line</h3>
          <p className="text-fs-13 text-slate-600">A box goes to the logins whose <b>Position</b> is its role (Setup → Users → Position) and whose lines take in the line. A role nobody holds yet goes to the <b>admin</b> — for now everything stays on the admin until positions are set.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-fs-13">
              <thead><tr className="bg-slate-50 text-left text-slate-600"><th className="px-2 py-1.5">Level</th><th className="px-2 py-1.5">Role / position</th>{LINE_IDS.map((l) => <th key={l} className="px-2 py-1.5">Line {l}</th>)}</tr></thead>
              <tbody>
                {matrixFor(cfg, '0').flatMap((l) => l.boxes.map((b, k) => (
                  <tr key={`${l.level}-${k}`} className="border-t border-slate-100 align-top">
                    <td className="px-2 py-1.5"><span className="rounded px-1.5 py-0.5 text-fs-12 font-extrabold text-white" style={{ background: LEVEL_COLORS[Math.min(9, l.level - 1)] }}>L{l.level}</span></td>
                    <td className="px-2 py-1.5 font-bold">{b.role}</td>
                    {LINE_IDS.map((ln) => {
                      const lvOwn = matrixFor(cfg, ln).find((x) => x.boxes.some((y) => normPos(y.role) === normPos(b.role)));
                      if (!lvOwn) return <td key={ln} className="px-2 py-1.5 text-slate-400">not in Line {ln}'s matrix</td>;
                      const w = peopleFor(cfg, b.role, ln);
                      return <td key={ln} className={`px-2 py-1.5 ${w.fallback ? 'text-amber-800' : 'font-semibold text-blue-900'}`}>{w.fallback ? `→ ${w.people.map((p) => p.display).join(', ') || 'Admin'} (admin)` : w.people.map((p) => p.display).join(', ')}</td>;
                    })}
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
          {(() => {
            const roles = matrixRoles(cfg).map(normPos);
            const odd = (cfg.people || []).filter((p) => !roles.includes(normPos(p.position)));
            return odd.length ? <p className="rounded-md bg-amber-50 px-3 py-2 text-fs-12 text-amber-900">Position not in the matrix (not told of any breakdown): {odd.map((p) => `${p.display} — ${p.position}`).join(' · ')}</p> : null;
          })()}
        </section>
      )}

      {tab === 'types' && canEdit && types && (
        <section className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3">
          <p className="text-fs-13 text-slate-600">The kinds of breakdown a ticket can be raised as. Each level has its own time for each type.</p>
          {types.map((t, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <input aria-label={`Type ${i + 1} code`} className={`${inp} w-20 font-bold uppercase`} value={t.code} onChange={(e) => setTypes((x) => x.map((y, j) => (j === i ? { ...y, code: e.target.value } : y)))} />
              <input aria-label={`Type ${i + 1} name`} className={`${inp} w-96`} value={t.label} onChange={(e) => setTypes((x) => x.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
              <input aria-label={`Type ${i + 1} colour`} type="color" className="h-9 w-12 rounded border border-slate-300" value={t.color} onChange={(e) => setTypes((x) => x.map((y, j) => (j === i ? { ...y, color: e.target.value } : y)))} />
              <button type="button" aria-label={`Remove type ${t.code}`} disabled={types.length < 2} onClick={() => setTypes((x) => x.filter((_, j) => j !== i))} className="rounded p-1.5 text-red-700 hover:bg-red-50 disabled:opacity-30"><Trash2 size={14} /></button>
            </div>
          ))}
          <div className="flex gap-2">
            <button type="button" disabled={types.length >= 6} onClick={() => setTypes((x) => [...x, { code: `B${x.length + 1}`, label: '', color: '#1F3864' }])} className={`${btn} border border-slate-300 bg-white text-slate-700`}><Plus size={14} aria-hidden /> Add type</button>
            <button type="button" disabled={busy} onClick={() => save({ types, matrices: cfg.matrices }, `Breakdown types: ${types.map((t) => t.code).join(', ')}`)} className={`${btn} ml-auto bg-emerald-700 text-white`}><Save size={14} aria-hidden /> Save types</button>
          </div>
          <p className="text-fs-12 text-slate-500">A new type starts with no time at any level — set its times on the Chart (Edit).</p>
        </section>
      )}

      {tab === 'history' && canEdit && (
        <section className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3">
          <h3 className="flex items-center gap-2 text-fs-15 font-extrabold text-slate-800"><History size={16} aria-hidden /> Changes</h3>
          {(cfg.history || []).length ? (
            <table className="w-full text-fs-13">
              <thead><tr className="bg-slate-50 text-left text-slate-600"><th className="px-2 py-1.5">When</th><th className="px-2 py-1.5">Who</th><th className="px-2 py-1.5">What</th></tr></thead>
              <tbody>{cfg.history.map((h, i) => <tr key={i} className="border-t border-slate-100"><td className="px-2 py-1.5 font-mono">{ddt(h.at)}</td><td className="px-2 py-1.5">{h.by}</td><td className="px-2 py-1.5">{h.what}</td></tr>)}</tbody>
            </table>
          ) : <p className="text-fs-13 text-slate-500">Not changed yet — the plant default is in use.</p>}
          <button type="button" disabled={busy} onClick={() => { if (window.confirm('Put the plant default back for every line? Own line matrices are removed.')) api.resetEscMatrix().then((j) => { setCfg(j); setTypes(clone(j.types)); setMsg('Plant default put back'); }).catch((e) => setMsg(`Not done: ${e.message || e}`)); }}
            className={`${btn} self-start border border-red-300 bg-white text-red-700`}><RotateCcw size={14} aria-hidden /> Back to plant default</button>
        </section>
      )}
      <p className="text-fs-12 text-slate-500">Times shown as {fmtMin(30)} · {fmtMin(240)} · {fmtMin(2880)}. The people of each level (their login's Position) see the breakdown on the Breakdown escalation page; email / WhatsApp sending needs the mail and WhatsApp connection of the plant.</p>
    </div>
  );
}
