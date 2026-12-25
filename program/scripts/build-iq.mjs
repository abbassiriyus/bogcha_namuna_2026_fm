// Builds the stand-alone children's games (iq-standalone/) into public/iq/: index.html — one file with everything inside,
// served as a web page — and NamunaIQ.exe, a small Windows program holding that page (built with the C# compiler that
// comes with Windows; skipped where there is none). manifest.json tells the program's page what exists.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'public', 'iq');
fs.mkdirSync(out, { recursive: true });
const js = await build({ entryPoints: [path.join(root, 'iq-standalone', 'main.tsx')], bundle: true, write: false, minify: true, jsx: 'automatic', target: 'es2019',
  define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'none' });
// the children's screen styles are the part of app/iq.css before the program's own pages
const css = fs.readFileSync(path.join(root, 'app', 'iq.css'), 'utf8').split("/* the module's own pages in the program */")[0] + fs.readFileSync(path.join(root, 'iq-standalone', 'solo.css'), 'utf8');
const html = `<!doctype html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"><title>Namuna IQ</title><style>${css}</style></head><body><div id="root"></div><script>${js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
fs.writeFileSync(path.join(out, 'index.html'), html);

let exe = false;
const csc = ['Framework64', 'Framework'].map((f) => path.join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET', f, 'v4.0.30319', 'csc.exe')).find((f) => fs.existsSync(f));
if (csc) {
  const target = path.join(out, 'NamunaIQ.exe');
  const r = spawnSync(csc, ['/nologo', '/target:winexe', '/optimize+', '/out:' + target, '/resource:' + path.join(out, 'index.html') + ',index.html', '/r:System.Windows.Forms.dll', path.join(root, 'iq-standalone', 'launcher.cs')], { encoding: 'utf8' });
  exe = r.status === 0 && fs.existsSync(target);
  if (!exe) console.warn('NamunaIQ.exe was not built:', (r.stdout || r.stderr || r.error?.message || '').trim());
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ exe, built: new Date().toISOString() }));
console.log(`iq games: index.html ${(html.length / 1024).toFixed(0)} KB${exe ? ', NamunaIQ.exe ' + (fs.statSync(path.join(out, 'NamunaIQ.exe')).size / 1024).toFixed(0) + ' KB' : ', no exe (no C# compiler here)'}`);
