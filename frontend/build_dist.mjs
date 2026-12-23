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
for (const f of ['app.css', 'app.legacy.css']) { copyFileSync(join(pc, f), join(out, f)); }
for (const f of ['app.css', 'app.legacy.css']) writeFileSync(join(out, f + '.gz'), gzipSync(readFileSync(join(out, f)), { level: 9 }));
const html = readFileSync(join(pc, 'index.html'), 'utf8').replace(/\d{8}-\d{6}/g, build);
writeFileSync(join(out, 'index.html'), html);
writeFileSync(join(out, 'version.json'), JSON.stringify({ build }));
const gz = (p) => writeFileSync(p + '.gz', gzipSync(readFileSync(p), { level: 9 }));
gz(join(out, 'app.js'));
for (const f of readdirSync(join(out, 'chunks'))) if (f.endsWith('.js')) gz(join(out, 'chunks', f));
console.log('built', build);
