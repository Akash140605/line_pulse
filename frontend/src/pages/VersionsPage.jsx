import React, { useCallback, useEffect, useState } from 'react';
import { GitBranch, RefreshCw, Upload, KeyRound, RotateCcw, Server } from 'lucide-react';
import { api } from '../api';

/**
 * Versions (10-12-2026, plant: "development server 111 hai, host 162 pe kiya — admin pe version management bna do").
 * Publish the software as it is now on this server (.111) as a new version; the host (.162) takes it by itself within
 * 2 minutes (its task "Dixon MES update", backend/admin/release_pull.php). History, back to an older version, which
 * version every host runs, and the release key the host needs. Only code goes: never the password files, the data
 * folder or a database (api/release.php, lib/release.php).
 */
const card = 'rounded-xl border border-slate-200 bg-white p-4 shadow-sm';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-fs-13 font-bold disabled:opacity-50';
const mb = (n) => (n == null ? '—' : `${(n / 1048576).toFixed(1)} MB`);
const ago = (t) => { if (!t) return ''; const s = (Date.now() - new Date(t.replace(' ', 'T')).getTime()) / 1000; return s < 90 ? 'just now' : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 172800 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`; };

export default function VersionsPage() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [notes, setNotes] = useState('');
  const [msg, setMsg] = useState('');
  const [key, setKey] = useState('');
  const load = useCallback(async (showKey) => {
    try { const j = await api.release({ what: 'status', ...(showKey ? { key: 1 } : {}) }); setD(j); setErr(''); if (showKey) setKey(j.key); } catch (e) { setErr(String(e.message || e)); }
  }, []);
  useEffect(() => { load(); const t = setInterval(() => load(), 20000); return () => clearInterval(t); }, [load]);
  const act = async (body, label) => {
    setBusy(label); setMsg('');
    try { const j = await api.releasePost(body); if (j.key) setKey(j.key); setMsg(j.version ? `Published ${j.version.version}: ${j.version.changed} files changed (${j.version.count} files, ${mb(j.version.size)}). The host takes it within 2 minutes.` : 'Done.'); setNotes(''); await load(); }
    catch (e) { setMsg(`Not done: ${e.message || e}`); }
    setBusy('');
  };
  const P = d?.published;
  const hosts = d?.hosts || [];
  return (
    <div className="flex flex-col gap-3" data-testid="versions">
      <div className={`${card} flex flex-wrap items-center gap-3`}>
        <GitBranch size={20} className="text-violet-600" aria-hidden />
        <b className="text-fs-18 text-[#1F3864]">Versions</b>
        <span className="text-fs-13 text-slate-500">publish from this server (development) · the host (192.168.2.162) updates itself within 2 minutes · only code goes, never passwords, data or databases</span>
        <button type="button" className={`${btn} ml-auto border-slate-300 bg-white`} onClick={() => load()}><RefreshCw size={14} aria-hidden /> Refresh</button>
      </div>
      {err && <div className={`${card} text-red-700`}>{err}</div>}

      <div className="grid gap-3 md:grid-cols-3">
        <div className={card}>
          <div className="text-fs-12 font-bold uppercase text-slate-500">Published (current) version</div>
          <div className="font-mono text-fs-22 font-extrabold text-[#1F3864]" data-testid="ver-current">{P?.version || '— nothing yet'}</div>
          {P && <div className="text-fs-12 text-slate-600">{P.at} · {P.by} · build {P.build} · {P.count} files ({mb(P.size)}){P.notes ? <div className="mt-1 italic">“{P.notes}”</div> : null}</div>}
        </div>
        <div className={card}>
          <div className="text-fs-12 font-bold uppercase text-slate-500">This server</div>
          <div className="font-mono text-fs-16 font-bold">{d?.local?.server || '…'}</div>
          <div className="text-fs-12 text-slate-600">screen build {d?.local?.build || '—'}{d?.local?.isHost ? <> · host: runs <b>{d.local.applied?.version || '— not yet'}</b> ({d.local.applied?.at || ''})</> : ' · development server (publishes)'}</div>
        </div>
        <div className={card}>
          <div className="text-fs-12 font-bold uppercase text-slate-500">Release key (for the host's setup)</div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <code className="rounded bg-slate-100 px-2 py-1 text-fs-12" data-testid="ver-key">{key || d?.key || 'made at the first Publish'}</code>
            {d?.key && !key && <button type="button" className={`${btn} border-slate-300 bg-white`} onClick={() => load(true)}><KeyRound size={14} aria-hidden /> Show</button>}
            {key && <button type="button" className={`${btn} border-slate-300 bg-white`} onClick={() => { try { navigator.clipboard.writeText(key); setMsg('Key copied.'); } catch { /* no clipboard */ } }}>Copy</button>}
            {d?.key && <button type="button" className={`${btn} border-amber-300 bg-amber-50 text-amber-800`} disabled={!!busy} onClick={() => { if (window.confirm('Make a new release key? The host stops updating until its config/release.php gets the new key (setup_release_162.ps1).')) act({ action: 'newkey' }, 'key'); }}>New key</button>}
          </div>
        </div>
      </div>

      <div className={`${card} flex flex-col gap-2`}>
        <b className="text-[#1F3864]"><Upload size={15} className="mr-1 inline" aria-hidden />Publish the software as it is now on this server</b>
        <div className="flex flex-wrap items-center gap-2">
          <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="What changed (e.g. Scan station test mode, HVIR filters)…" className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-fs-13" data-testid="ver-notes" />
          <button type="button" disabled={!!busy || d?.local?.isHost} onClick={() => act({ action: 'publish', notes }, 'pub')} className={`${btn} border-violet-700 bg-violet-700 text-white`} data-testid="ver-publish">{busy === 'pub' ? 'Publishing…' : 'Publish'}</button>
        </div>
        {d?.local?.isHost && <div className="text-fs-12 text-amber-700">This server is a host (it takes versions from the development server): publish on 192.168.2.111.</div>}
        {msg && <div className="text-fs-13 font-semibold text-slate-700" data-testid="ver-msg">{msg}</div>}
        <div className="text-fs-12 text-slate-500">Test first on this server; then Publish. The host keeps a copy of every file it replaces (_to_delete\release_backup). To go back, use “Make current again” on an older version below.</div>
      </div>

      <div className={card}>
        <b className="text-[#1F3864]"><Server size={15} className="mr-1 inline" aria-hidden />Hosts</b>
        <div className="overflow-x-auto"><table className="mt-2 w-full text-fs-13" data-testid="ver-hosts"><thead><tr className="text-left text-slate-500"><th>Server</th><th>IP</th><th>Runs version</th><th>Last report</th><th>Internet link</th><th>Result</th></tr></thead>
          <tbody>{hosts.map((h) => { const behind = P && h.version !== P.version; return (
            <tr key={h.host} className="border-t border-slate-100"><td className="py-1 font-bold">{h.host}</td><td className="font-mono">{h.ip}</td>
              <td className="font-mono" style={{ color: behind ? '#B45309' : '#15803D' }}>{h.version || '—'}{behind ? ' (not the current one yet)' : ' ✓'}</td>
              <td>{h.seen} <span className="text-slate-500">{ago(h.seen)}</span></td>
              {/* 12-12-2026: the server's tunnel (internet) link, as it reported it */}
              <td>{/^https:\/\//.test(h.tunnel || '') ? <a href={`${h.tunnel}/ems-dashboard/frontend/dist/`} target="_blank" rel="noopener" className="break-all text-blue-700 underline" data-testid="ver-tunnel">{h.tunnel.replace('https://', '')}</a> : <span className="text-slate-500">—</span>}</td>
              <td style={{ color: h.ok ? '#334155' : '#B91C1C' }}>{h.msg}</td></tr>); })}
            {!hosts.length && <tr><td colSpan={6} className="py-2 text-slate-500">No host has reported yet. On 192.168.2.162 run deploy\lan2\setup_release_162.ps1 once (as Administrator) with the release key.</td></tr>}</tbody></table></div>
      </div>

      <div className={card}>
        <b className="text-[#1F3864]">History</b>
        <div className="overflow-x-auto"><table className="mt-2 w-full text-fs-13" data-testid="ver-history"><thead><tr className="text-left text-slate-500"><th>Version</th><th>When</th><th>By</th><th>Build</th><th className="text-right">Changed</th><th className="pl-3">Notes</th><th /></tr></thead>
          <tbody>{(d?.history || []).map((h) => (
            <tr key={h.version} className="border-t border-slate-100"><td className="py-1 font-mono font-bold">{h.version}{P?.version === h.version ? <span className="ml-1 rounded bg-violet-100 px-1 text-fs-11 text-violet-800">current</span> : null}</td><td>{h.at}</td><td>{h.by}</td><td className="font-mono">{h.build}</td><td className="text-right">{h.changed}</td><td className="pl-3">{h.notes}</td>
              <td className="text-right">{P?.version !== h.version && !d?.local?.isHost && <button type="button" className={`${btn} h-8 border-slate-300 bg-white`} disabled={!!busy} onClick={() => { if (window.confirm(`Make ${h.version} the current version again? The host goes back to its files within 2 minutes.`)) act({ action: 'repub', version: h.version }, 'repub'); }}><RotateCcw size={13} aria-hidden /> Make current again</button>}</td></tr>))}
            {!d?.history?.length && <tr><td colSpan={7} className="py-2 text-slate-500">Nothing published yet.</td></tr>}</tbody></table></div>
      </div>

      {d?.local?.isHost && d.local.log?.length > 0 && (
        <div className={card}><b className="text-[#1F3864]">Update log of this host</b><pre className="mt-2 overflow-auto rounded bg-slate-50 p-2 text-fs-12">{d.local.log.join('\n')}</pre></div>
      )}
    </div>
  );
}
