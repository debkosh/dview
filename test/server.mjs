// Serves the test page: npm run try. Anything asked for under /leak/ is kept, for check.mjs.
import {createServer} from 'node:http';
import {existsSync, readFileSync, readdirSync, statSync} from 'node:fs';
import {extname, join, normalize} from 'node:path';

const root = new URL('..', import.meta.url).pathname, types = {'.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.md': 'text/markdown', '.json': 'application/json'};
export const leaked = [];
export const serve = port => new Promise(ok => {
  const s = createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]);
    if (u.startsWith('/leak/')) { leaked.push(u); r.setHeader('access-control-allow-origin', '*'); return r.end('x'); }
    if (u === '/files') return r.end(JSON.stringify(['samples', 'local'].flatMap(d => existsSync(root + 'test/' + d) ? readdirSync(root + 'test/' + d).filter(f => f[0] !== '.').map(f => ({name: f, url: `/test/${d}/${f}`, size: statSync(root + `test/${d}/${f}`).size})) : [])));
    const f = join(root, normalize(u === '/' ? '/test/host.html' : u));
    if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', (types[extname(f)] || 'application/octet-stream') + '; charset=utf-8'); r.setHeader('cache-control', 'no-store');
    // The walls are the host's, not the page's: the frame may hold the viewer and nothing else, wherever its code tries to go.
    // blob: is for printing.
    if (f.endsWith('/test/host.html')) r.setHeader('content-security-policy', `frame-src http://${q.headers.host}/dist/viewer.html blob:`);
    if (u === '/dist/viewer.html') {
      // No address at all, for anything in the page: held by the browser and its network process, WebRTC with it.
      r.setHeader('connection-allowlist', '()'); r.setHeader('content-security-policy', 'sandbox allow-scripts');
    }
    r.end(readFileSync(f));
  });
  s.listen(port, '127.0.0.1', () => ok(s));
});
if (process.argv[1] === new URL(import.meta.url).pathname) { const s = await serve(+process.argv[2] || 8917); console.log(`http://127.0.0.1:${s.address().port}/`); }
