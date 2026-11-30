import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Globe, Play, Square, RefreshCw, Copy, Save, Trash2 } from 'lucide-react';
import { api } from '../api';

/**
 * 30-11-2026: remote access — the Cloudflare tunnel of this PC, managed by the admin: is it running, its address,
 * start / stop, and the settings of a named tunnel (the same address always). Changes only work from inside the plant.
 */
const card = 'rounded-xl border border-slate-200 bg-white p-4 shadow-sm';
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-fs-14 font-bold disabled:opacity-50';
const inp = 'h-9 w-full rounded-md border border-slate-300 px-2 text-fs-14';

export default function TunnelPage() {
  const [t, setT] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [host, setHost] = useState('');
  const [token, setToken] = useState('');
  const [copied, setCopied] = useState(false);
  const hostTouched = useRef(false);
  const load = useCallback(async () => {
    try { const r = await api.tunnel(); setT(r?.tunnel || null); setErr(''); if (!hostTouched.current) setHost(r?.tunnel?.hostname || ''); }
    catch (e) { setErr(e?.message || 'The tunnel status could not be read.'); }
  }, []);
  useEffect(() => { load(); const id = setInterval(load, 8000); return () => clearInterval(id); }, [load]);
  const act = async (key, body, okText) => {
    setBusy(key); setMsg(null);
    try {
      const r = await api.tunnelDo(body); setT(r?.tunnel || null); setMsg({ text: okText });
      // a quick tunnel writes its address a few seconds after it starts
      if (body.action === 'start') [2500, 6000, 11000].forEach((ms) => setTimeout(load, ms));
    } catch (e) { setMsg({ bad: true, text: e?.message || 'That did not work.' }); }
    setBusy('');
  };
  const copy = async () => { try { await navigator.clipboard.writeText(t.url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ } };

  if (!t && !err) return <div className={`${card} text-fs-14 font-semibold text-slate-600`}>Reading the tunnel status…</div>;
  const run = !!t?.ours;   // the tunnel this page started (another cloudflared on the PC is shown as a warning)
  return (
    <div className="flex flex-col gap-3" role="region" aria-label="Remote access" data-testid="tunnel-page" style={{ maxWidth: 980 }}>
      {err && <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-fs-14 font-semibold text-red-800">{err}</div>}
      {t && <>
        <section className={card} style={{ borderLeft: `5px solid ${run ? '#059669' : '#94A3B8'}` }}>
          <div className="flex flex-wrap items-center gap-3">
            <Globe size={22} aria-hidden="true" className={run ? 'text-emerald-600' : 'text-slate-400'} />
            <div className="min-w-0 flex-1">
              <div className="text-fs-18 font-extrabold text-slate-900" data-testid="tunnel-state">{run ? 'Tunnel is running' : 'Tunnel is stopped'}{run && t.mode ? <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-fs-12 font-bold uppercase text-slate-700">{t.mode === 'named' ? 'named' : 'quick'}</span> : null}</div>
              <div className="text-fs-13 font-semibold text-slate-600">
                {!t.installed ? 'cloudflared is not installed on this PC.' : run ? `Runs in the background · started ${t.startedAt}${t.by ? ` by ${t.by}` : ''} · leads to the remote door (${t.target.replace('http://', '')})` : `Dixon MES can be opened from outside the plant only while the tunnel runs.${t.stoppedAt ? ` Last stopped ${t.stoppedAt}.` : ''}`}
              </div>
            </div>
            <button type="button" onClick={load} className={`${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-100`} aria-label="Read the status again"><RefreshCw size={15} aria-hidden="true" /> Refresh</button>
          </div>
          {t.door === false && <p role="alert" className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">The remote door of this PC ({t.target.replace('http://', '')}) is not open — the tunnel may only lead there, so it cannot be started. Apache has to be running with its remote-door settings.</p>}
          {t.others > 0 && (
            <p role="alert" data-testid="tunnel-other" className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-fs-13 font-semibold text-amber-900">
              {t.others === 1 ? 'Another cloudflared is' : `${t.others} other cloudflared are`} running on this PC that this page did not start (for example in a command window){!run && t.url ? <> — its address: <span className="font-mono">{t.url}</span></> : null}.
              {' '}If it leads to the plant port (8080) instead of the remote door, logins through it are refused and it shows every site of this PC's web server. Close it on the PC; use the tunnel of this page.
            </p>)}
          {run && t.url && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2">
              <span className="text-fs-12 font-extrabold uppercase text-emerald-800">Address</span>
              <a href={t.url} target="_blank" rel="noreferrer" data-testid="tunnel-url" className="min-w-0 break-all font-mono text-fs-15 font-bold text-blue-800 underline">{t.url}</a>
              <button type="button" onClick={copy} className={`${btn} ml-auto h-8 border border-slate-300 bg-white text-slate-700 hover:bg-slate-100`}><Copy size={14} aria-hidden="true" /> {copied ? 'Copied' : 'Copy'}</button>
            </div>)}
          {run && !t.url && t.ours && t.mode === 'quick' && <p className="mt-2 text-fs-13 font-semibold text-amber-800">The address is being made — it shows here in a few seconds.</p>}
          {run && !t.url && t.ours && t.mode === 'named' && <p className="mt-2 text-fs-13 font-semibold text-slate-600">Fill the address of the named tunnel below to show it here.</p>}
          <p className="mt-2 text-fs-13 font-semibold text-slate-600" data-testid="tunnel-keep">{t.keep ? 'Kept running: if the tunnel stops by itself (or the PC restarts) it is started again within a minute. "Stop tunnel" switches that off.' : 'Not kept running: a tunnel started here is watched and restarted by itself; one stopped with the button stays stopped.'}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {!run && <button type="button" disabled={!!busy || !t.installed} data-testid="tunnel-start-quick" onClick={() => act('quick', { action: 'start', mode: 'quick' }, 'Quick tunnel started.')} className={`${btn} bg-blue-800 text-white hover:bg-blue-900`}><Play size={15} aria-hidden="true" /> {busy === 'quick' ? 'Starting…' : 'Start quick tunnel'}</button>}
            {!run && <button type="button" disabled={!!busy || !t.installed || !t.hasToken} data-testid="tunnel-start-named" title={t.hasToken ? 'Start the named tunnel (same address always)' : 'Save the token of the named tunnel below first'} onClick={() => act('named', { action: 'start', mode: 'named' }, 'Named tunnel started.')} className={`${btn} bg-emerald-700 text-white hover:bg-emerald-800`}><Play size={15} aria-hidden="true" /> {busy === 'named' ? 'Starting…' : 'Start named tunnel'}</button>}
            {run && <button type="button" disabled={!!busy} data-testid="tunnel-stop" onClick={() => act('stop', { action: 'stop' }, 'Tunnel stopped.')} className={`${btn} bg-red-700 text-white hover:bg-red-600`}><Square size={15} aria-hidden="true" /> {busy === 'stop' ? 'Stopping…' : 'Stop tunnel'}</button>}
            {msg && <span role="status" data-testid="tunnel-msg" className={`text-fs-13 font-semibold ${msg.bad ? 'text-red-700' : 'text-emerald-700'}`}>{msg.text}</span>}
          </div>
        </section>

        <section className={card} style={{ borderLeft: `5px solid ${t.remoteWrite ? '#D97706' : '#94A3B8'}` }}>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="text-fs-16 font-extrabold text-dixon-navy" data-testid="tunnel-rw-state">Through the tunnel: {t.remoteWrite ? 'full work — entries can be saved' : 'read only'}</h3>
              <p className="mt-0.5 text-fs-13 font-semibold text-slate-600">{t.remoteWrite
                ? 'Anyone who has the address AND a login can save entries, RCA, plans and settings from anywhere. Users, passwords, security and this page stay inside the plant. Every change is in the activity log, marked "(remote)".'
                : 'A visitor through the tunnel can look at everything his login allows, but cannot save. Switch on to work from outside the plant.'}</p>
            </div>
            <button type="button" disabled={!!busy} data-testid="tunnel-rw" aria-pressed={!!t.remoteWrite} onClick={() => act('rw', { action: 'remoteWrite', on: !t.remoteWrite }, t.remoteWrite ? 'Read only again through the tunnel.' : 'Saving through the tunnel is allowed now.')}
              className={`${btn} ${t.remoteWrite ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100' : 'bg-amber-600 text-white hover:bg-amber-700'}`}>{t.remoteWrite ? 'Make it read only' : 'Allow saving'}</button>
          </div>
        </section>

        <section className={card}>
          <h3 className="text-fs-16 font-extrabold text-dixon-navy">Named tunnel — the same address always</h3>
          <p className="mt-1 text-fs-13 font-semibold text-slate-600">A quick tunnel gets a new random address at every start and Cloudflare may close it at any time. A named tunnel belongs to the plant's own Cloudflare account and keeps its address. Once, in the Cloudflare dashboard:</p>
          <ol className="mt-1 list-decimal pl-5 text-fs-13 font-semibold text-slate-700">
            <li>Zero Trust → Networks → Tunnels → Create a tunnel (Cloudflared) and give it a name.</li>
            <li>Copy the token of the tunnel (the long word after <span className="font-mono">--token</span> in the install command).</li>
            <li>Public hostname: your address (e.g. mes.yourdomain.com) → Service <span className="font-mono">HTTP</span>, URL <span className="font-mono">{t.target.replace('http://', '')}</span>.</li>
          </ol>
          <div className="mt-3 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            <label className="text-fs-13 font-bold text-slate-700">Address (host name)
              <input value={host} onChange={(e) => { hostTouched.current = true; setHost(e.target.value); }} placeholder="mes.yourdomain.com" data-testid="tunnel-host" className={`${inp} mt-1 font-mono`} autoComplete="off" /></label>
            <label className="text-fs-13 font-bold text-slate-700">Tunnel token {t.hasToken && <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-fs-12 font-bold text-emerald-800">saved</span>}
              <input type="password" value={token} onChange={(e) => setToken(e.target.value.trim())} placeholder={t.hasToken ? 'leave empty to keep the saved one' : 'paste the token'} data-testid="tunnel-token" className={`${inp} mt-1 font-mono`} autoComplete="new-password" /></label>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" disabled={!!busy} data-testid="tunnel-save" onClick={async () => { await act('save', { action: 'named', hostname: host, token }, 'Saved.'); setToken(''); hostTouched.current = false; }} className={`${btn} bg-blue-800 text-white hover:bg-blue-900`}><Save size={15} aria-hidden="true" /> Save</button>
            {t.hasToken && <button type="button" disabled={!!busy} onClick={() => act('forget', { action: 'forget' }, 'Token deleted.')} className={`${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-100`}><Trash2 size={15} aria-hidden="true" /> Delete the saved token</button>}
            <span className="text-fs-12 font-semibold text-slate-500">The token stays on this PC (backend/data), is never shown again and is not sent back to any browser.</span>
          </div>
        </section>
        <p className="text-fs-12 font-semibold text-slate-500">This page can only be changed from inside the plant.</p>
      </>}
    </div>
  );
}
