// Makes dist/viewer.html, one page with its script inside and a policy that allows only that script, and the parts beside it.
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';

const root = new URL('.', import.meta.url).pathname, {version} = JSON.parse(readFileSync(root + 'package.json'));
const text = {name: 'text', setup(b) {
  b.onResolve({filter: /\?text$/}, a => ({path: a.resolveDir + '/' + a.path.replace('?text', ''), namespace: 'text'}));
  b.onLoad({filter: /.*/, namespace: 'text'}, a => ({contents: readFileSync(a.path, 'utf8'), loader: 'text', watchFiles: [a.path]}));
}};
const r = await build({entryPoints: [root + 'src/viewer.js'], bundle: true, minify: true, format: 'iife', target: 'chrome120', write: false, plugins: [text], define: {VERSION: JSON.stringify(version)}, legalComments: 'inline'});
const script = r.outputFiles[0].text.replaceAll('</script', '<\\/script'), hash = 'sha256-' + createHash('sha256').update(script).digest('base64');
mkdirSync(root + 'dist', {recursive: true});
writeFileSync(root + 'dist/viewer.html', readFileSync(root + 'src/viewer.html', 'utf8').replace('HASH', hash).replace('CSS', () => readFileSync(root + 'src/viewer.css', 'utf8')).replace('SCRIPT', () => script));
copyFileSync(root + 'src/host.js', root + 'dist/host.js');
for (const f of ['pdfium.wasm', 'pdfium.js']) copyFileSync(root + 'vendor/pdfium/' + f, root + 'dist/' + f);
console.log('dist/viewer.html', Math.round(script.length / 1024) + ' KB of script');
