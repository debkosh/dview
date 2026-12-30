// Makes dist/, the library: viewer.html, one page with its script inside and a policy that allows only that script, host.js and the
// parts beside them. Then site/, the web page: the same files, web/ and a few samples, for any place that serves files.
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';

const root = new URL('.', import.meta.url).pathname, {version} = JSON.parse(readFileSync(root + 'package.json'));
const text = {name: 'text', setup(b) {
  b.onResolve({filter: /\?text$/}, a => ({path: a.resolveDir + '/' + a.path.replace('?text', ''), namespace: 'text'}));
  b.onLoad({filter: /.*/, namespace: 'text'}, a => ({contents: readFileSync(a.path, 'utf8'), loader: 'text', watchFiles: [a.path]}));
}};
const r = await build({entryPoints: [root + 'src/viewer.js'], bundle: true, minify: true, format: 'iife', target: 'chrome120', write: false, plugins: [text], define: {VERSION: JSON.stringify(version)}, legalComments: 'inline'});
const script = r.outputFiles[0].text.replaceAll('</script', '<\\/script'), hash = 'sha256-' + createHash('sha256').update(script).digest('base64');
mkdirSync(root + 'dist', {recursive: true});
writeFileSync(root + 'dist/viewer.html', readFileSync(root + 'src/viewer.html', 'utf8').replace('HASH', hash).replace('CSS', () => readFileSync(root + 'src/viewer.css', 'utf8')).replace('SCRIPT', () => script));
for (const f of ['host.js', 'host.d.ts']) copyFileSync(root + 'src/' + f, root + 'dist/' + f);
for (const f of ['pdfium.wasm', 'pdfium.js']) copyFileSync(root + 'vendor/pdfium/' + f, root + 'dist/' + f);
// The licences of what is in those files, for whoever ships them. PDFium's list has the Rust library's too, which this
// build of it doesn't use; argparse is markdown-it's command line's.
const read = f => readFileSync(root + f, 'utf8').trim(), licences = [['dview', read('LICENSE')], ['The build of PDFium, bblanchon/pdfium-binaries', read('vendor/pdfium/LICENSE')]];
for (const f of readdirSync(root + 'vendor/pdfium/licenses').sort()) if (f !== 'rust-library.html') licences.push([f.replace(/\.(txt|md)$/, ''), read('vendor/pdfium/licenses/' + f)]);
for (const f of ['markdown-it', 'linkify-it', 'mdurl', 'uc.micro', 'entities', 'punycode.js']) licences.push([f, read(`node_modules/${f}/` + readdirSync(root + 'node_modules/' + f).find(n => /^licen[sc]e/i.test(n)))]);
writeFileSync(root + 'dist/LICENSES.txt', "What the viewer's files are made of, and the licence of each.\n\n" + licences.map(l => l[0]).join('\n') + '\n' + licences.map(([n, t]) => `\n${'='.repeat(78)}\n${n}\n${'='.repeat(78)}\n\n${t}\n`).join(''));
rmSync(root + 'site', {recursive: true, force: true});
for (const d of ['dist', 'web']) cpSync(root + d, root + 'site', {recursive: true});
mkdirSync(root + 'site/samples'); for (const f of ['tides.pdf', 'form.pdf', 'readme.md', 'stations.json']) copyFileSync(root + 'test/samples/' + f, root + 'site/samples/' + f);
console.log('dist/viewer.html', Math.round(script.length / 1024) + ' KB of script');
