// Serves the test page: npm run try. Anything asked for under /leak/ is kept, for check.mjs.
import {createServer} from 'node:http';
import {existsSync, readFileSync, readdirSync, statSync} from 'node:fs';
import {extname, join, normalize} from 'node:path';

const root = new URL('..', import.meta.url).pathname, types = {'.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.md': 'text/markdown', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml'};
export const leaked = [];
// W names the walls that stand, to try them one by one: W=header node test/walls.mjs
const W = new Set((process.env.W || 'header,sandbox,csp,frame').split(','));
const SANDBOX = 'allow-scripts' + (W.has('sandbox') ? '' : ' allow-popups allow-popups-to-escape-sandbox allow-top-navigation allow-downloads allow-forms allow-modals');
// The web page as any place that serves files would have it: no header but the type.
export const plain = port => new Promise(ok => {
  const s = createServer((q, r) => {
    const f = join(root, 'site', normalize(decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')));
    if (!f.startsWith(root + 'site/') || !existsSync(f)) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', types[extname(f)] || 'application/octet-stream'); r.end(readFileSync(f));
  });
  s.listen(port, '127.0.0.1', () => ok(s));
});
export const serve = port => new Promise(ok => {
  const s = createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]);
    if (u.startsWith('/leak/')) { leaked.push(u); r.setHeader('access-control-allow-origin', '*'); return r.end('x'); }
    if (u === '/files') return r.end(JSON.stringify(['samples', 'local'].flatMap(d => existsSync(root + 'test/' + d) ? readdirSync(root + 'test/' + d).filter(f => f[0] !== '.').map(f => ({name: f, url: `/test/${d}/${f}`, size: statSync(root + `test/${d}/${f}`).size})) : [])));
    const f = join(root, normalize(u === '/' ? '/test/host.html' : u));
    if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', (types[extname(f)] || 'application/octet-stream') + '; charset=utf-8'); r.setHeader('cache-control', 'no-store');
    // The walls are the host's, not the page's: the frame may hold the viewer and nothing else, wherever its code tries to go, and no
    // address at all is allowed for anything in the page. The browser and its network process hold that, WebRTC with it.
    const viewer = u === '/dist/viewer.html';
    if (f.endsWith('/test/host.html')) {
      // No other site may open or frame the host: the page inside could talk to it.
      r.setHeader('cross-origin-opener-policy', 'same-origin');
      r.setHeader('content-security-policy', "frame-ancestors 'none'" + (W.has('frame') ? `; frame-src http://${q.headers.host}/dist/viewer.html` : ''));
    }
    if (W.has('header') && viewer) r.setHeader('connection-allowlist', '()');
    if (viewer) r.setHeader('content-security-policy', 'sandbox ' + SANDBOX);
    if (viewer && !W.has('csp')) return r.end(readFileSync(f, 'utf8').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''));
    if (u === '/dist/host.js') return r.end(readFileSync(f, 'utf8').replace("'allow-scripts'", `'${SANDBOX}'`));
    r.end(readFileSync(f));
  });
  s.listen(port, '127.0.0.1', () => ok(s));
});
if (process.argv[1] === new URL(import.meta.url).pathname) { const s = await (process.env.PAGE ? plain : serve)(+process.argv[2] || 8917); console.log(`http://127.0.0.1:${s.address().port}/`); }
