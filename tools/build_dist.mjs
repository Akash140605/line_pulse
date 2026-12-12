// Rebuilds the production bundle the way dist/ is laid out on the PC:
// dist/app.js (entry) + dist/chunks/[name]-[hash].js, React/ReactDOM/Recharts from window globals (vendor/*.js),
// app.css kept as it is (no Tailwind here: only classes that already exist in app.css may be used).
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, copyFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const root = '/home/claude/work/proj';
const out = (await import('node:path')).resolve(process.argv[2] || '/home/claude/work/dist');
const build = process.argv[3] || new Date(Date.now() + 5.5 * 3600e3).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

const globals = {
  name: 'globals',
  setup(b) {
    b.onResolve({ filter: /^(react|react-dom|react-dom\/client|recharts|prop-types)$/ }, (a) => ({ path: a.path, namespace: 'g' }));
    b.onLoad({ filter: /.*/, namespace: 'g' }, (a) => {
      const m = {
        react: 'module.exports=window.React',
        'react-dom': 'module.exports=window.ReactDOM',
        'react-dom/client': 'var d=window.ReactDOM;module.exports={createRoot:(e)=>d.createRoot(e),...d}',
        recharts: 'module.exports=window.Recharts',
        'prop-types': 'module.exports=window.PropTypes',
      }[a.path];
      return { contents: m, loader: 'js' };
    });
    b.onResolve({ filter: /\.css$/ }, (a) => ({ path: a.path, namespace: 'nocss' }));
    b.onLoad({ filter: /.*/, namespace: 'nocss' }, () => ({ contents: '', loader: 'js' }));
  },
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await esbuild.build({
  absWorkingDir: root, entryPoints: { app: 'src/main.jsx' }, bundle: true, splitting: true, format: 'esm', minify: true,
  outdir: out, chunkNames: 'chunks/[name]-[hash]', entryNames: '[name]', loader: { '.js': 'jsx', '.png': 'dataurl', '.woff2': 'file', '.svg': 'file' },
  assetNames: 'assets/[name]-[hash]', jsx: 'transform', target: ['es2020'], logLevel: 'error',
  define: { 'import.meta.env': JSON.stringify({ VITE_API_BASE: '', DEV: false, PROD: true, MODE: 'production' }), 'process.env.NODE_ENV': '"production"' },
  plugins: [globals],
});
const pc = '/home/claude/work/pcdist';
const gz = (p) => writeFileSync(p + '.gz', gzipSync(readFileSync(p), { level: 9 }));
// app.css: the PC's Tailwind build + the rules added since (extra.css, plain CSS — no Tailwind here)
// 11-12-2026: the reduced-motion rule of the PC's build leaves the Live line drawing moving (line TVs have Windows animations off)
const RM_OLD = '@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-delay: 0s !important;', RM_NEW = '@media (prefers-reduced-motion: reduce) { *:not(.lp-scene, .lp-scene *), *:not(.lp-scene *)::before, *:not(.lp-scene *)::after { animation-delay: 0s !important;';
const pcCss = readFileSync(join(pc, 'app.css'), 'utf8');
if (!pcCss.includes(RM_OLD)) throw new Error('reduced-motion rule not found in app.css');
writeFileSync(join(out, 'app.css'), pcCss.replace(RM_OLD, RM_NEW) + readFileSync('/home/claude/work/extra.css', 'utf8'));
gz(join(out, 'app.css'));
// 26-11-2026: app.legacy.css for browsers older than Chrome / Edge 111 (no cascade layers / oklch) — see legacy_css.py
(await import('node:child_process')).execFileSync('python3', ['/home/claude/work/legacy_css.py', join(out, 'app.css'), join(out, 'app.legacy.css')], { stdio: 'inherit' });
gz(join(out, 'app.legacy.css'));
// the browser picks it itself: no layers or no oklch → the legacy file (?legacycss forces it, for a test)
const LEGACY = `<script>(function(){try{var ok=window.CSS&&CSS.supports&&CSS.supports('color','oklch(50% 0.1 100)')&&('CSSLayerBlockRule' in window);if(!ok||location.search.indexOf('legacycss')>-1){var l=document.querySelector('link[href^="app.css"]');if(l)l.href=l.getAttribute('href').replace('app.css','app.legacy.css');}}catch(e){}})();</script>`;
// 12-12-2026: the installable app (PWA): manifest, icons, a service worker (pwa/, manifest.json, sw.js)
const PWA = `<link rel="manifest" href="manifest.json?v=${build}" /><meta name="theme-color" content="#1F3864" /><meta name="mobile-web-app-capable" content="yes" /><meta name="apple-mobile-web-app-capable" content="yes" /><meta name="apple-mobile-web-app-title" content="Line Pulse" /><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" /><link rel="apple-touch-icon" href="pwa/apple-touch-icon.png" /><link rel="icon" type="image/png" sizes="192x192" href="pwa/icon-192.png" />`;
const html = readFileSync(join(pc, 'index.html'), 'utf8').replace(/\d{8}-\d{6}/g, build).replace(/(<link rel="stylesheet" href="app\.css[^>]*>)/, `$1${LEGACY}${PWA}`);
mkdirSync(join(out, 'pwa'), { recursive: true });
for (const f of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'linepulse.ico']) copyFileSync(join('/home/claude/work/pwa', f), join(out, 'pwa', f));
copyFileSync('/home/claude/work/pwa/manifest.json', join(out, 'manifest.json'));
copyFileSync('/home/claude/work/pwa/sw.js', join(out, 'sw.js'));
writeFileSync(join(out, 'index.html'), html);
writeFileSync(join(out, 'version.json'), JSON.stringify({ build }));
gz(join(out, 'app.js'));
for (const f of readdirSync(join(out, 'chunks'))) if (f.endsWith('.js')) gz(join(out, 'chunks', f));
console.log('built', build);
