import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Smartphone, Download, CheckCircle2, Share, MoreVertical, ExternalLink, User, Mail, Phone } from 'lucide-react';
import { api } from '../api';
import DesktopAppButtons from './DesktopAppButtons';
import { canPrompt, promptInstall, onPwaChange, isStandalone, platformOf, secure, savedLead, keepLead, leadProblem } from '../utils/pwaInstall';

/*
 * "Install app" (12-12-2026): first the name, e-mail and mobile number (kept by the admin — page App downloads), then the
 * install itself: Chrome's own Install box when the phone offers it, otherwise the steps for this phone. On the plain
 * LAN address the install needs the secure (https) link of this server, which the form's answer gives.
 */
const inp = 'h-11 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-fs-15 text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20';

export function InstallAppButton({ className = '', label = 'Install app', onClick }) {
  const [open, setOpen] = useState(false);
  if (isStandalone()) return null;
  return (
    <>
      <button type="button" data-testid="install-app" onClick={() => { if (onClick) onClick(); setOpen(true); }} className={className}>
        <Smartphone size={16} aria-hidden /> {label}
      </button>
      {open && <InstallAppDialog onClose={() => setOpen(false)} />}
    </>
  );
}

export default function InstallAppDialog({ onClose }) {
  const kept = savedLead();
  const [f, setF] = useState({ name: kept?.name || '', email: kept?.email || '', mobile: kept?.mobile || '' });
  const [step, setStep] = useState(kept ? 'install' : 'form');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState(kept?.url || null);
  const [, tick] = useState(0);
  const plat = platformOf();
  useEffect(() => onPwaChange(() => tick((n) => n + 1)), []);
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);

  const send = async (e) => {
    e.preventDefault();
    const p = leadProblem(f);
    if (p) { setErr(p); return; }
    setErr(''); setBusy(true);
    try {
      const j = await api.appLeadSend({ ...f, device: navigator.userAgent.slice(0, 160), how: canPrompt() ? 'prompt' : plat === 'ios' ? 'ios' : 'manual' });
      setUrl(j.url || null);
      keepLead({ ...f, url: j.url || null });
      setStep('install');
    } catch (ex) { setErr(ex.message || 'Could not send — please try again'); }
    setBusy(false);
  };
  const install = async () => { const r = await promptInstall(); if (r === 'accepted') setStep('done'); };
  const onLan = !secure();
  const httpsUrl = url && onLan ? url : null;

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4" onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" aria-label="Install the Line Pulse app" onClick={(e) => e.stopPropagation()}
        className="w-full overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:max-w-md sm:rounded-2xl" style={{ maxHeight: '92vh', paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: '#0F2554' }}>
          <img src="pwa/icon-192.png" alt="" className="h-11 w-11 rounded-xl" />
          <div className="min-w-0 flex-1"><b className="block text-fs-16">Dixon Line Pulse</b><span className="text-fs-12 text-sky-200">Install the app on your phone</span></div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 hover:bg-white/15"><X size={18} /></button>
        </div>

        {step === 'form' && (
          <form onSubmit={send} className="flex flex-col gap-3 p-4" noValidate>
            <p className="text-fs-13 text-slate-600">Before the download, please tell us who you are.</p>
            <label className="text-fs-13 font-bold text-slate-800" htmlFor="ia-name">Name</label>
            <div className="relative" style={{ marginTop: -8 }}><User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
              <input id="ia-name" className={inp} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" placeholder="Your full name" maxLength={60} /></div>
            <label className="text-fs-13 font-bold text-slate-800" htmlFor="ia-email">E-mail</label>
            <div className="relative" style={{ marginTop: -8 }}><Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
              <input id="ia-email" type="email" inputMode="email" className={inp} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" autoCapitalize="none" placeholder="name@dixoninfo.com" maxLength={80} /></div>
            <label className="text-fs-13 font-bold text-slate-800" htmlFor="ia-mob">Mobile number</label>
            <div className="relative" style={{ marginTop: -8 }}><Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
              <input id="ia-mob" type="tel" inputMode="tel" className={inp} value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} autoComplete="tel" placeholder="10-digit mobile" maxLength={16} /></div>
            {err && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-fs-13 font-semibold text-red-800">{err}</div>}
            <button type="submit" disabled={busy} className="mt-1 flex h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 text-fs-16 font-bold text-white hover:bg-blue-800 disabled:opacity-60">
              <Download size={18} aria-hidden /> {busy ? 'Please wait…' : 'Continue to download'}
            </button>
            <p className="text-center text-fs-11 text-slate-500">Your details are seen only by the Dixon MES administrator.</p>
          </form>
        )}

        {step === 'install' && (
          <div className="flex flex-col gap-3 p-4">
            {kept && <p className="text-fs-13 text-slate-600">Hello <b>{kept.name}</b> 👋</p>}
            {canPrompt() ? (
              <button type="button" onClick={install} data-testid="install-now" className="flex h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-fs-16 font-bold text-white hover:bg-emerald-700">
                <Download size={18} aria-hidden /> Install now
              </button>
            ) : httpsUrl ? (
              <>
                <p className="text-fs-13 text-slate-700">The app installs from the <b>secure link</b> of this server. Open it, log in once, and tap <b>Install app</b> again:</p>
                <a href={httpsUrl} target="_blank" rel="noopener" className="flex h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 text-fs-15 font-bold text-white hover:bg-blue-800"><ExternalLink size={18} aria-hidden /> Open the secure link</a>
                <code className="break-all rounded bg-slate-100 px-2 py-1 text-fs-11 text-slate-600">{httpsUrl}</code>
                <p className="text-fs-12 text-slate-500">Or keep using this address: add a shortcut with the steps below.</p>
              </>
            ) : onLan ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-fs-13 text-amber-900">On the plant address the phone can add a <b>shortcut</b> (steps below). For the full app, ask the administrator for the secure (https) link.</p>
            ) : null}
            {!canPrompt() && (
              <ol className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-fs-13 text-slate-800">
                {plat === 'ios' ? (<>
                  <li>1. Open this page in <b>Safari</b>.</li>
                  <li className="flex items-center gap-1">2. Tap <Share size={15} aria-label="Share" /> <b>Share</b> at the bottom.</li>
                  <li>3. Tap <b>Add to Home Screen</b> → <b>Add</b>.</li>
                </>) : plat === 'android' ? (<>
                  <li>1. Open this page in <b>Chrome</b>.</li>
                  <li className="flex items-center gap-1">2. Tap <MoreVertical size={15} aria-label="menu" /> (top right).</li>
                  <li>3. Tap <b>Install app</b> (or <b>Add to Home screen</b>) → <b>Install</b>.</li>
                </>) : (<>
                  <li>1. In Chrome or Edge, click the install icon at the right end of the address bar,</li>
                  <li>2. or menu ⋮ → <b>Cast, save and share</b> → <b>Install page as app</b>.</li>
                </>)}
              </ol>
            )}
            <p className="text-fs-12 text-slate-500">The Line Pulse icon then opens the dashboard full screen, like any app.</p>
            {/* 12-12-2026: on a computer also the desktop app — plant LAN and internet link */}
            {plat === 'desktop' && <DesktopAppButtons link={url} compact />}
          </div>
        )}

        {step === 'done' && (
          <div className="flex flex-col items-center gap-2 p-6 text-center">
            <CheckCircle2 size={44} className="text-emerald-600" aria-hidden />
            <b className="text-fs-17 text-slate-900">Installed!</b>
            <p className="text-fs-13 text-slate-600">Open <b>Line Pulse</b> from your home screen.</p>
            <button type="button" onClick={onClose} className="mt-2 h-11 rounded-xl bg-slate-800 px-6 text-fs-14 font-bold text-white">OK</button>
          </div>
        )}
      </div>
    </div>, document.body);
}
