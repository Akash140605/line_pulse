import { describe, it, expect } from 'vitest';
import { shortName, tabNames, tabsFor, toggleTab, pushRecent } from '../src/utils/phoneTabs';
import { stepFor, isCloseName, isCloseText } from '../src/utils/backNav';
import { retryImport, isChunkError } from '../src/utils/lazyRetry';
import { viewportFor, isIos } from '../src/utils/appShell';

// 26-12-2026 (plant: "mobile pr mobile app ke according puri design end to end … sare cache or sb check kro")
const P = (id, label) => ({ id, label });
const MENU = [P('live', 'Live lines [4]'), P('live2', 'Live lines [2]'), P('dash', 'Dashboard'), P('ole', 'OLE dashboard'), P('overview', 'Plant overview'), P('oleentry', 'Loss entry'), P('qentry', 'Quality entry')];

describe('phone bottom bar: the names', () => {
  it('a short name per page', () => {
    expect(shortName('Plant overview')).toBe('Overview');
    expect(shortName('Live lines [4]')).toBe('Lines 1–4');
    expect(shortName('Live lines [2]')).toBe('Lines 1–2');
    expect(shortName('Loss entry')).toBe('Loss');
    expect(shortName('Quality entry')).toBe('Quality');
    expect(shortName('OLE dashboard')).toBe('OLE');
    expect(shortName('OLE calendar')).toBe('Calendar');
    expect(shortName('Plant Efficiency')).toBe('Efficiency');
    expect(shortName('Daily CAPA — idle time')).toBe('CAPA');
    expect(shortName('CCM · Cost comparison')).toBe('CCM');
    expect(shortName('Dashboard')).toBe('Dashboard');
    expect(shortName('')).toBe('');
  });
  it('no two tabs carry the same name', () => {
    const n = tabNames(MENU.slice(0, 4));
    expect(n).toEqual(['Lines 1–4', 'Lines 1–2', 'Dashboard', 'OLE']);
    expect(new Set(n.map((x) => x.toLowerCase())).size).toBe(4);
  });
  it('"Loss entry" and "Quality entry" side by side', () => {
    expect(tabNames([P('oleentry', 'Loss entry'), P('qentry', 'Quality entry')])).toEqual(['Loss', 'Quality']);
  });
  it('a clash takes the page\'s other word', () => {
    expect(tabNames([P('lossan', 'Loss analysis'), P('lossentry', 'Loss entry'), P('models', 'Model analysis')])).toEqual(['Analysis', 'Entry', 'Model']);
  });
  it('two pages with the very same one-word name keep their whole names (nothing better to show)', () => {
    expect(tabNames([P('a', 'Reports'), P('b', 'Reports')])).toEqual(['Reports', 'Reports']);
  });
});

describe('phone bottom bar: the pages', () => {
  it('nothing chosen: the first four of the menu', () => {
    expect(tabsFor(MENU, null).map((p) => p.id)).toEqual(['live', 'live2', 'dash', 'ole']);
    expect(tabsFor(MENU, []).map((p) => p.id)).toEqual(['live', 'live2', 'dash', 'ole']);
  });
  it('the chosen pages in their order; a page this login lost is left out; never more than four', () => {
    expect(tabsFor(MENU, ['qentry', 'gone', 'live']).map((p) => p.id)).toEqual(['qentry', 'live']);
    expect(tabsFor(MENU, ['qentry', 'oleentry', 'dash', 'live', 'ole']).map((p) => p.id)).toEqual(['qentry', 'oleentry', 'dash', 'live']);
    expect(tabsFor(MENU, ['live', 'live']).map((p) => p.id)).toEqual(['live']);
  });
  it('every chosen page gone: back to the first four', () => {
    expect(tabsFor(MENU, ['gone']).map((p) => p.id)).toEqual([]);   // the menu shows none → the caller falls back
  });
  it('tick and untick; a full bar refuses a fifth', () => {
    expect(toggleTab(['a', 'b'], 'c')).toEqual(['a', 'b', 'c']);
    expect(toggleTab(['a', 'b'], 'a')).toEqual(['b']);
    expect(toggleTab(['a', 'b', 'c', 'd'], 'e')).toBe(null);
    expect(toggleTab(null, 'a')).toEqual(['a']);
  });
  it('pages opened last: newest first, a page once, at most eight', () => {
    expect(pushRecent(['a', 'b'], 'c')).toEqual(['c', 'a', 'b']);
    expect(pushRecent(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
    expect(pushRecent('x', 'a')).toEqual(['a']);
    expect(pushRecent(['1', '2', '3', '4', '5', '6', '7', '8'], '9')).toHaveLength(8);
    expect(pushRecent(['a'], '')).toEqual(['a']);
  });
});

describe('Back like an app: which history step a page change makes', () => {
  const base = { prev: 'live', page: 'dash', hasStep: true, fromPop: false, guard: false, user: true };
  it('a page opened by a tap is a new step', () => { expect(stepFor(base)).toBe('push'); });
  it('the first page of a screen takes the place of the step (Back then leaves, as before)', () => {
    expect(stepFor({ ...base, prev: null })).toBe('replace');
    expect(stepFor({ ...base, hasStep: false })).toBe('replace');
  });
  it('a page shown by Back / Forward adds nothing', () => { expect(stepFor({ ...base, fromPop: true })).toBe('none'); });
  it('the same page again adds nothing', () => { expect(stepFor({ ...base, page: 'live' })).toBe('none'); });
  it('a page that changed by itself (slideshow) never becomes a step of its own', () => { expect(stepFor({ ...base, user: false })).toBe('replace'); });
  it('a page picked in the open Menu: the Menu\'s step becomes the page', () => { expect(stepFor({ ...base, guard: true })).toBe('replace'); });
  it('close buttons by name', () => {
    for (const t of ['Close', 'close', 'Close details', 'Close the menu', 'Close TV mode', 'Close (Esc)', ' Close ']) expect(isCloseName(t)).toBe(true);
    for (const t of ['Closed breakdowns', 'Closure', 'Disclose', '', null, 'Save & close']) expect(isCloseName(t)).toBe(false);
  });
  it('by its own text only the bare word closes — an action that starts with "Close" is never pressed', () => {
    for (const t of ['Close', ' close ', '×', '✕']) expect(isCloseText(t)).toBe(true);
    for (const t of ['Close CAPA', 'Close day', 'Close all', 'Closed', 'Cancel', 'Save', '', null]) expect(isCloseText(t)).toBe(false);
  });
});

describe('a page file that did not come is asked again', () => {
  const chunkErr = () => new TypeError('Failed to fetch dynamically imported module: http://x/chunks/Page-ABC.js');
  const quiet = { sleepFn: async () => {}, store: { getItem: () => null, setItem: () => {} } };
  it('knows a missing file from an error of the page itself', () => {
    expect(isChunkError(chunkErr())).toBe(true);
    expect(isChunkError(new Error('Loading chunk 12 failed'))).toBe(true);
    expect(isChunkError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false);
    expect(isChunkError({ lpChunk: true })).toBe(true);
  });
  it('comes at the second try: the page opens, nothing reloads', async () => {
    let n = 0, reloads = 0;
    const m = await retryImport(async () => { n += 1; if (n < 2) throw chunkErr(); return { default: 'page' }; }, { ...quiet, reload: () => { reloads += 1; } });
    expect(m.default).toBe('page'); expect(n).toBe(2); expect(reloads).toBe(0);
  });
  it('an error of the page\'s own code is not asked again', async () => {
    let n = 0;
    let err = null;
    try { await retryImport(async () => { n += 1; throw new TypeError('x is not a function'); }, quiet); } catch (e) { err = e; }
    expect(String(err.message)).toBe('x is not a function'); expect(n).toBe(1); expect(isChunkError(err)).toBe(false);
  });
  it('still missing and the server has a new build: one reload', async () => {
    let reloads = 0; const kept = {};
    const store = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
    const p = retryImport(async () => { throw chunkErr(); }, { sleepFn: async () => {}, store, buildNow: 'A', serverBuildFn: async () => 'B', reload: () => { reloads += 1; }, online: true });
    const r = await Promise.race([p.then(() => 'done', () => 'failed'), new Promise((res) => setTimeout(() => res('waiting'), 30))]);
    expect(r).toBe('waiting'); expect(reloads).toBe(1);
    // the same new build again (the reload did not help): no second reload, a clear message instead
    let err = null;
    try { await retryImport(async () => { throw chunkErr(); }, { sleepFn: async () => {}, store, buildNow: 'A', serverBuildFn: async () => 'B', reload: () => { reloads += 1; }, online: true }); } catch (e) { err = e; }
    expect(String(err.message)).toMatch(/could not be loaded/); expect(reloads).toBe(1);
  });
  it('still missing, same build: a message that says what to do, marked as a load error', async () => {
    let err = null;
    try { await retryImport(async () => { throw chunkErr(); }, { ...quiet, buildNow: 'A', serverBuildFn: async () => 'A', reload: () => { throw new Error('must not reload'); }, online: true }); } catch (e) { err = e; }
    expect(err.lpChunk).toBe(true); expect(isChunkError(err)).toBe(true); expect(String(err.message)).toMatch(/Retry/);
  });
  it('no network: says so, asks nothing of the server', async () => {
    let asked = 0, err = null;
    try { await retryImport(async () => { throw chunkErr(); }, { ...quiet, buildNow: 'A', serverBuildFn: async () => { asked += 1; return 'B'; }, online: false }); } catch (e) { err = e; }
    expect(asked).toBe(0); expect(String(err.message)).toMatch(/No network/);
  });
});

describe('the page on an iPhone', () => {
  it('iPhone / iPad: no zoom-in on a field; Android keeps its pinch zoom', () => {
    expect(viewportFor('width=device-width, initial-scale=1, viewport-fit=cover', true)).toBe('width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1');
    expect(viewportFor('width=device-width, initial-scale=1, viewport-fit=cover', false)).toBe('width=device-width, initial-scale=1, viewport-fit=cover');
    expect(viewportFor('width=device-width, maximum-scale=5', true)).toBe('width=device-width, maximum-scale=1');
    expect(viewportFor('', false)).toBe('width=device-width, initial-scale=1');
  });
  it('knows the device', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);    // an iPad says Macintosh
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);   // a Mac
    expect(isIos('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 5)).toBe(false);
  });
});
