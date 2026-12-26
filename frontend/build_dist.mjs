// Rebuilds the production bundle the way dist/ is laid out on the PC:
// dist/app.js (entry) + dist/chunks/[name]-[hash].js, React/ReactDOM/Recharts from window globals (vendor/*.js),
// app.css kept as it is (no Tailwind here: only classes that already exist in app.css may be used).
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, copyFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const root = '/home/claude/work/proj';
const out = process.argv[2] || '/home/claude/work/dist';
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
    // 26-12-2026 (lighter start): the logos as the files dist/assets already has, not 54 KB of base64 inside the JS
    b.onResolve({ filter: /assets\/dixon-logo(-white)?\.png$/ }, (a) => ({ path: a.path.replace(/^.*assets\//, 'assets/'), namespace: 'logo' }));
    b.onLoad({ filter: /.*/, namespace: 'logo' }, (a) => ({ contents: `export default ${JSON.stringify(a.path)};`, loader: 'js' }));
    b.onResolve({ filter: /\.css$/ }, (a) => ({ path: a.path, namespace: 'nocss' }));
    b.onLoad({ filter: /.*/, namespace: 'nocss' }, () => ({ contents: '', loader: 'js' }));
  },
};

const common = {
  absWorkingDir: root, entryPoints: { app: 'src/main.jsx' }, bundle: true, splitting: true, format: 'esm', minify: true,
  chunkNames: 'chunks/[name]-[hash]', entryNames: '[name]', loader: { '.js': 'jsx', '.png': 'dataurl', '.woff2': 'file', '.svg': 'file' },
  assetNames: 'assets/[name]-[hash]', jsx: 'transform', target: ['es2020'], logLevel: 'error',
  define: { 'import.meta.env': JSON.stringify({ VITE_API_BASE: '', DEV: false, PROD: true, MODE: 'production' }), 'process.env.NODE_ENV': '"production"' },
};
// pass 1 (nothing written): what the first screen loads = app.js and every chunk it imports statically; and the lazy pages
const m1 = (await esbuild.build({ ...common, outdir: out, write: false, metafile: true, plugins: [globals] })).metafile;
const startFiles = new Set(); const lazyFiles = new Set();
{
  const O = m1.outputs; const seen = new Set(); const todo = Object.keys(O).filter((k) => k.endsWith('/app.js') || k === 'app.js' || /(^|\/)app\.js$/.test(k));
  while (todo.length) { const k = todo.pop(); if (seen.has(k) || !O[k]) continue; seen.add(k); for (const f of Object.keys(O[k].inputs)) startFiles.add(f); for (const i of O[k].imports) if (i.kind === 'import-statement') todo.push(i.path); }
  for (const [f, v] of Object.entries(m1.inputs)) for (const i of v.imports) if (i.kind === 'dynamic-import' && /^src\//.test(i.path)) lazyFiles.add(i.path);
}
const startList = [...startFiles].filter((f) => /^src\/.*\.(jsx?|json)$/.test(f) && f !== 'src/main.jsx' && !lazyFiles.has(f)).sort();
const oneStart = {
  name: 'one-start',
  setup(b) {
    b.onResolve({ filter: /^virtual:start$/ }, () => ({ path: 'start', namespace: 'vstart' }));
    b.onLoad({ filter: /.*/, namespace: 'vstart' }, () => ({ contents: startList.map((f) => `import ${JSON.stringify(join(root, f))};`).join('\n'), loader: 'js', resolveDir: root }));
    b.onLoad({ filter: /\.(jsx?)$/ }, (a) => {
      const rel = a.path.startsWith(root + '/') ? a.path.slice(root.length + 1) : null;
      if (!rel || !lazyFiles.has(rel) || startFiles.has(rel)) return null;
      return { contents: `import "virtual:start";\n${readFileSync(a.path, 'utf8')}`, loader: 'jsx' };
    });
  },
};
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await esbuild.build({
  absWorkingDir: root, entryPoints: { app: 'src/main.jsx' }, bundle: true, splitting: true, format: 'esm', minify: true,
  outdir: out, chunkNames: 'chunks/[name]-[hash]', entryNames: '[name]', loader: { '.js': 'jsx', '.png': 'dataurl', '.woff2': 'file', '.svg': 'file' },
  assetNames: 'assets/[name]-[hash]', jsx: 'transform', target: ['es2020'], logLevel: 'error',
  define: { 'import.meta.env': JSON.stringify({ VITE_API_BASE: '', DEV: false, PROD: true, MODE: 'production' }), 'process.env.NODE_ENV': '"production"' },
  plugins: [globals, ...(process.env.LP_SPLIT_OLD ? [] : [oneStart])],
});
// pcdist = the files of dist/ that a build does not make: assets, vendor, pwa, manifest.json, sw.js as they are on the PC,
// and the READABLE app.css / app.legacy.css / index.html (in git: frontend/dist_src — dist/ holds their minified / stamped copies)
const pc = '/home/claude/work/pcdist';
// 26-12-2026 (lighter): the style sheets go out minified (61 KB → 45 KB over the wire); pcdist keeps them readable
for (const f of ['app.css', 'app.legacy.css']) {
  if (process.env.LP_CSS_PLAIN) { copyFileSync(join(pc, f), join(out, f)); continue; }
  const r = await esbuild.transform(readFileSync(join(pc, f), 'utf8'), { loader: 'css', minify: true, legalComments: 'none' });
  if (r.warnings.length) throw new Error(`${f}: ${r.warnings[0].text}`);
  writeFileSync(join(out, f), r.code);
}
for (const f of ['app.css', 'app.legacy.css']) writeFileSync(join(out, f + '.gz'), gzipSync(readFileSync(join(out, f)), { level: 9 }));
// 26-12-2026 (lighter updates): the files that do not change with a release (React, Recharts, the style sheet, the manifest) carry
// the fingerprint of their own content, not the build id — a new release no longer makes every screen fetch them again
const { createHash } = await import('node:crypto');
const fp = (...files) => createHash('sha1').update(Buffer.concat(files.map((f) => readFileSync(join(pc, f))))).digest('hex').slice(0, 10);
let html = readFileSync(join(pc, 'index.html'), 'utf8').replace(/\d{8}-\d{6}/g, build);
const stable = [['app.css', fp('app.css', 'app.legacy.css')], ['manifest.json', fp('manifest.json')],
  ...['vendor/prop-types-shim.js', 'vendor/react.production.min.js', 'vendor/react-dom.production.min.js', 'vendor/Recharts.js'].map((f) => [f, fp(f)])];
for (const [f, h] of stable) {
  const from = `${f}?v=${build}`;
  if (!html.includes(from)) throw new Error(`index.html: ${from} not found`);
  html = html.split(from).join(`${f}?v=${h}`);
}
writeFileSync(join(out, 'index.html'), html);
writeFileSync(join(out, 'version.json'), JSON.stringify({ build }));
const gz = (p) => writeFileSync(p + '.gz', gzipSync(readFileSync(p), { level: 9 }));
gz(join(out, 'app.js'));
for (const f of readdirSync(join(out, 'chunks'))) if (f.endsWith('.js')) gz(join(out, 'chunks', f));
console.log('built', build);
