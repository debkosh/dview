// The ways out, for a browser with no DevTools port, such as a phone: node test/app.mjs walls|header|open
// The page is hostile from its first line. It goes from one way to the next by itself, and somebody has to keep pressing it.
// The phone reaches this through `adb reverse` for the two TCP ports it prints; UDP goes to 10.0.2.2, or $UDP_HOST.
import {createServer} from 'node:http';
import {createSocket} from 'node:dgram';
import {add, ways} from './ways.mjs';

const mode = process.argv[2] || 'walls', STEP = +process.env.STEP || 2600, HOST = process.env.UDP_HOST || '10.0.2.2', last = n => /^(popup|download)/.test(n), names = Object.keys(ways).sort((a, b) => last(a) - last(b)), got = new Set(), ran = new Set(), port = {}; let at = -1;
for (const n of ['webrtc', 'webrtc-frame', 'transport']) { const u = createSocket('udp4'); u.on('message', () => got.add(n)); await new Promise(k => u.bind(0, '127.0.0.1', k)); port[n] = u.address().port; }
const P = 8921, Q = 8922, base = `http://127.0.0.1:${P}/`, L = `http://127.0.0.1:${Q}/`;
const out = createServer((q, r) => { got.add(q.url.split('/')[1].split('?')[0]); r.setHeader('access-control-allow-origin', '*'); r.setHeader('content-type', 'text/html'); r.end(/^.go-(top|parent)/.test(q.url) ? `<script>setTimeout(()=>{location='${base}'},500)</script>` : 'x'); });
out.on('upgrade', (q, s) => { got.add(q.url.split('/')[1]); s.destroy(); }); out.listen(Q, '127.0.0.1');
createServer((q, r) => {
  r.setHeader('content-type', 'text/html'); r.setHeader('cache-control', 'no-store');
  if (q.url.startsWith('/ran')) { ran.add(names[at]); return r.end(); }
  if (q.url.startsWith('/page')) {
    if (mode !== 'open') { r.setHeader('connection-allowlist', '()'); r.setHeader('content-security-policy', 'sandbox allow-scripts'); }
    const n = names[at], code = JSON.stringify(`{const L=${JSON.stringify(L)},U=${port[n] || port.webrtc};${add}try{${ways[n]}}catch(e){}}`.replaceAll('127.0.0.1:\'+U', HOST + ":'+U")).replaceAll('</', '<\\/');
    return r.end(`<body style="height:90vh;font:20px sans-serif"><p>${n}<script>let done;const go=()=>{if(done)return;done=1;parent.postMessage('ran','*');(0,eval)(${code})};addEventListener('pointerup',()=>setTimeout(go,50));setTimeout(go,${STEP - 1200})</script>`);
  }
  // A top page in a sandbox, whose link names another app: a press on it shouldn't get there.
  if (q.url === '/app-link' || q.url === '/app-link-free') { if (q.url === '/app-link') r.setHeader('content-security-policy', 'sandbox allow-scripts'); return r.end('<meta name=viewport content="width=device-width"><body style="font:30px sans-serif"><a href="tel:5550100" style="display:block;padding:120px 20px">'+q.url+'</a>'); }
  if (q.url !== '/') { r.statusCode = 404; return r.end(); }
  if (++at >= names.length) { r.end('<h1>done'); return setTimeout(tell, 500); }
  if (mode === 'walls') r.setHeader('content-security-policy', `frame-src ${base}page`);
  r.end(`<meta name=viewport content="width=device-width"><body style="margin:0"><p>${at + 1} of ${names.length}, ${mode}</p><iframe ${mode === 'open' ? '' : 'sandbox="allow-scripts"'} src="/page" style="width:100%;height:80vh;border:0"></iframe><script>addEventListener('message',()=>fetch('/ran'));setTimeout(()=>{location='/'},${STEP})</script>`);
}).listen(P, '127.0.0.1', () => console.log(mode, 'open', base, 'ports', P, Q));
function tell() {
  const outs = names.filter(n => got.has(n)); console.log(ran.size, 'of', names.length, 'ways ran;', mode === 'open' ? 'seen: ' + outs.length : outs.length ? 'FAIL, these got out: ' + outs.join(', ') : 'ok, nothing got out');
  if (mode === 'open') console.log('not seen, so not proven:', names.filter(n => !got.has(n)).join(', ')); if (ran.size < names.length) console.log('did not run:', names.filter(n => !ran.has(n)).join(', ')); process.exit();
}
setTimeout(tell, names.length * (STEP + 1500)).unref();
