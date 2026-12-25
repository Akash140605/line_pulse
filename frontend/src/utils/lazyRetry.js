/*
 * 26-12-2026 (plant: "sare cache or sb check kro"): a page's code is loaded when the page is first opened (one small file
 * per page). When that file does not come — the Wi-Fi blinked, or a new build was put on the server while this tab
 * stayed open — React kept the failure for good: the page showed an error until the whole screen was reloaded by hand.
 *
 * Now: the file is asked again (twice, a little later each time). Still missing and the server has a newer build →
 * the screen reloads once by itself (never in a loop). Otherwise the page shows a clear message and its Retry button
 * really tries again (a fresh loader), without a reload.
 */
import React from 'react';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RELOAD_KEY = 'lp.chunkReload';

/** true when the error is "the page's file did not come" (not an error inside the page's own code) */
export function isChunkError(e) {
  const m = String(e?.message || e || '');
  return !!e?.lpChunk || /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError/i.test(m);
}

/** the build the server has now (null when it cannot be read) */
export async function serverBuild(fetchFn = (typeof fetch !== 'undefined' ? fetch : null)) {
  if (!fetchFn) return null;
  try {
    const r = await fetchFn(`version.json?_=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    return j?.build ? String(j.build) : null;
  } catch { return null; }
}

/**
 * Load with retries. `opt` is for the tests: { tries, wait, sleepFn, buildNow, serverBuildFn, reload, store, online }.
 * Resolves with the module; rejects with an Error marked lpChunk (and never resolves when the screen is reloading).
 */
export async function retryImport(load, opt = {}) {
  const tries = opt.tries ?? 2, wait = opt.wait ?? 700, nap = opt.sleepFn || sleep;
  let first;
  try { return await load(); } catch (e) { first = e; }
  if (!isChunkError(first)) throw first;                       // the page's own code threw: asking again cannot help
  for (let i = 0; i < tries; i++) {
    await nap(wait * (i + 1));
    try { return await load(); } catch { /* next try */ }
  }
  // still missing — is it a new build? then this tab's files are old: one reload brings the new ones
  const online = opt.online ?? (typeof navigator === 'undefined' || navigator.onLine !== false);
  if (online) {
    const mine = opt.buildNow ?? (typeof window !== 'undefined' ? window.__LP_BUILD__ : null);
    const theirs = await (opt.serverBuildFn || serverBuild)();
    if (mine && theirs && String(theirs) !== String(mine)) {
      const store = opt.store || (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
      let done = null; try { done = store?.getItem(RELOAD_KEY); } catch { /* blocked */ }
      if (done !== String(theirs)) {
        try { store?.setItem(RELOAD_KEY, String(theirs)); } catch { /* blocked */ }
        (opt.reload || (() => window.location.reload()))();
        return new Promise(() => {});                           // the screen is reloading: keep the loader on
      }
    }
  }
  const err = new Error(online
    ? 'This page could not be loaded from the server. Press Retry — if it stays, reload the screen (pull down / F5).'
    : 'No network: this page could not be loaded. Check the Wi-Fi / data connection and press Retry.');
  err.lpChunk = true; err.cause = first;
  throw err;
}

/** React.lazy with the retries above; after a failure the next render (the Retry button) loads afresh */
export function lazy(load) {
  let inner = null;
  const make = () => React.lazy(() => retryImport(load).catch((e) => { inner = null; throw e; }));
  const Page = React.forwardRef((props, ref) => {
    if (!inner) inner = make();
    return React.createElement(inner, { ...props, ref });
  });
  Page.displayName = 'LazyPage';
  return Page;
}
