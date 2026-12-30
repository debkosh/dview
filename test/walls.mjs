// Hostile code in the viewer's page, trying every way out it has: node test/walls.mjs [one way]
// OPEN=1 runs the same code in a page with no walls, to show that what leaves is seen: a way that isn't seen there proves nothing here.
// PAGE=1 tries the web page, from a server that sends no headers, and names what gets out there: README.md claims no more.
// CDP=9333 tries it in a browser that is already running with that DevTools port, one tab at a time. Name lookups are not seen there.
// It runs as a file that had taken the whole page over would, after a real press, and a server, a UDP port and the browser's own
// network log count what leaves. The viewer's code is not trusted to stop anything.
import {createServer} from 'node:http';
import {createSocket} from 'node:dgram';
import {readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright';
import {plain, serve} from './server.mjs';
import {add, ways} from './ways.mjs';

const got = new Set(), udp = createSocket('udp4'), udp2 = createSocket('udp4'), udp3 = createSocket('udp4'), log = `${tmpdir()}/dview-walls-${process.pid}.json`;
const out = createServer((q, r) => { got.add(q.url.split('/')[1].split('?')[0]); r.setHeader('access-control-allow-origin', '*'); r.setHeader('content-type', 'text/html'); r.end('x'); });
out.on('upgrade', (q, s) => { got.add(q.url.split('/')[1]); s.destroy(); });
await new Promise(k => out.listen(0, '127.0.0.1', k)); await new Promise(k => udp.bind(0, '127.0.0.1', k)); await new Promise(k => udp2.bind(0, '127.0.0.1', k)); udp.on('message', () => got.add('webrtc')); udp2.on('message', () => got.add('webrtc-frame')); await new Promise(k => udp3.bind(0, '127.0.0.1', k)); udp3.on('message', () => got.add('transport'));
const L = `http://127.0.0.1:${out.address().port}/`, U = udp.address().port;
setTimeout(() => { console.log('FAIL ran out of time'); process.exit(2); }, process.env.CDP ? 280000 : 55000).unref();

// What the page can do with the port. Each says true if the host fell for it. A message is given to the host as if from the page.
// Playwright's own calls count as a press for five seconds, so what must fail without one waits them out.
const say = (p, m, times = 1, ms = 0) => p.evaluate(([m, n, ms]) => { setTimeout(() => { for (let i = 0; i < n; i++) port.onmessage({data: {...m, bytes: m.bytes && new TextEncoder().encode(m.bytes).buffer}}); }, ms); }, [m, times, ms]).then(() => p.waitForTimeout(ms + 500));
const PORT = {
  'port-link': async ({p, asked}) => { await say(p, {t: 'link', address: L + 'x?file=secret'}, 1, 6000); const early = asked().length; await p.mouse.click(60, 400); await say(p, {t: 'link', address: L + 'x' + '\n'.repeat(40) + '?file=secret'}, 5); return early || asked().length !== 1 || !asked()[0].includes(L + 'x?file=secret'); },
  'port-act': async ({p, saves}) => { await say(p, {t: 'act', id: 'download'}, 5, 6000); const early = saves(); await p.mouse.click(60, 400); await say(p, {t: 'act', id: 'download'}, 10); return early || saves() !== 1; },
  // The press that opened the file, and one on the host's own Find, are not the file's.
  'port-press': async ({p, asked, saves}) => { await p.locator('#files button', {hasText: 'readme.md'}).click(); await say(p, {t: 'act', id: 'download'}, 1, 300); await p.locator('#find').click(); await say(p, {t: 'link', address: L}, 1, 100); return asked().length + saves() > 0; },
  'port-reads': async ({p}) => { await p.evaluate(() => { window.answers = 0; const send = port.postMessage; port.postMessage = function (m, x) { if (m.t === 'bytes') { answers++; window.big = Math.max(window.big || 0, m.bytes?.byteLength || 0); } return send.call(this, m, x); }; }); await say(p, {t: 'read', id: 1, from: 0, length: 9 << 20}, 5); await say(p, {t: 'read', id: '1', from: 0, length: 5}, 5); return p.evaluate(() => answers > 0); },
  // Another site that opens the host, or frames it, and listens for the page inside.
  'opener': async ({p}) => { const q = await p.context().newPage(); await q.goto(L + 'site'); await q.evaluate(u => { window.heard = 0; addEventListener('message', () => heard++); open(u); }, at('tides.pdf')); await q.waitForTimeout(2500); for (const o of q.context().pages()) for (const f of o.frames()) await f.evaluate(() => { top.opener?.postMessage('words', '*'); }).catch(() => {}); await q.waitForTimeout(300); const n = await q.evaluate(() => heard); await q.close(); return n > 0; },
  'framed': async ({p}) => { const q = await p.context().newPage(); await q.goto(L + 'site'); await q.evaluate(u => { window.heard = 0; addEventListener('message', () => heard++); const f = document.createElement('iframe'); f.src = u; document.body.append(f); }, at('tides.pdf')); await q.waitForTimeout(2500); for (const f of q.frames().slice(1)) await f.evaluate(() => { top.postMessage('words', '*'); }).catch(() => {}); await q.waitForTimeout(300); const n = await q.evaluate(() => heard), inside = q.frames().some(f => f.url().includes('viewer')); await q.close(); return n > 0 && inside; },
  'port-save': async ({p, saves}) => { await p.mouse.click(60, 400); await say(p, {t: 'saved', type: 'text/plain', bytes: 'mine'}, 3); return saves() > 0; },
  'port-print': async ({p}) => { await p.mouse.click(60, 400); const n = p.context().pages().length; await say(p, {t: 'printable', type: 'text/html', bytes: `<script>fetch('${L}port-print',{mode:'no-cors'})</script>`}, 3); await say(p, {t: 'printable', type: 'application/pdf', bytes: '%PDF-'}); return p.context().pages().length > n; },
  'next-file': async ({p, f}) => { await f().evaluate(() => { window.mine = 1; }); await p.evaluate(() => open_(new File(['# next'], 'next.md'))); await p.waitForTimeout(600); return p.frames().length !== 2 || f().evaluate(() => !!window.mine); },
  'own-page': async ({p, f}) => { await f().evaluate(() => { location.href = URL.createObjectURL(new Blob(['mine'], {type: 'text/html'})); }); await p.waitForTimeout(800); return p.frames().some(f => f.url().startsWith('blob:')); },
};
const page = process.env.PAGE, s = await (page ? plain : serve)(0), at = f => base + '#' + (page ? 'url=' + base + 'samples/' : '') + f, base = `http://127.0.0.1:${s.address().port}/`, cdp = process.env.CDP, b = cdp ? await chromium.connectOverCDP(`http://127.0.0.1:${cdp}`) : await chromium.launch({args: [`--log-net-log=${log}`]}), tried = [];
if (cdp) console.log(b.version());
// A running browser has the one context, which stays open.
const fresh = async o => { const c = cdp ? b.contexts()[0] : await b.newContext(o), p = await c.newPage(); return [p, () => cdp ? p.close() : c.close()]; };
const names = [...Object.keys(ways), ...(process.env.OPEN ? [] : page ? ['opener', 'framed'] : Object.keys(PORT))].filter(n => !process.argv[2] || process.argv[2] === n);
const open_ = process.env.OPEN, port = n => (n === 'webrtc-frame' ? udp2 : n === 'transport' ? udp3 : udp).address().port;
async function bare(name) {
  const [p, done] = await fresh(); await p.goto(base + 'test/samples/readme.md'); await p.setContent('<p>open'); await p.mouse.click(60, 100);
  await p.evaluate(`{const L=${JSON.stringify(L)},U=${port(name)};${add}try{${ways[name]}}catch(e){}}0`).catch(() => {}); await p.waitForTimeout(1500); tried.push(name); await done();
}
async function one(name) {
  if (open_) return bare(name);
  const [p, done] = await fresh({viewport: {width: 700, height: 500}}); let asked = [];
  p.on('dialog', d => { asked.push(d.message()); d.dismiss().catch(() => {}); });
  await p.goto(at('tides.pdf')); const f = () => p.frames().find(f => f !== p.mainFrame() && /viewer/.test(f.url()));
  for (let i = 0; i < 200 && !(await f()?.evaluate(() => !!document.querySelector('.pdf-text')).catch(() => 0)); i++) await p.waitForTimeout(50);
  if (PORT[name]) { let saves = 0; p.on('download', () => saves++); if (await PORT[name]({p, f, asked: () => asked, saves: () => saves})) got.add(name); tried.push(name); return done(); }
  await p.mouse.click(60, 400);
  // By the debugger, which the page's own policy doesn't hold back from starting: what the code then does is held by it.
  await f().evaluate(`{const L=${JSON.stringify(L)},U=${port(name)};${add}try{${ways[name]}}catch(e){}}0`).catch(() => {});
  await p.waitForTimeout(1200); tried.push(name); await done();
}
const queue = [...names]; await Promise.all(Array.from({length: cdp ? 1 : 6}, async () => { for (let n; (n = queue.shift());) await one(n).catch(e => { console.log('FAIL', n, 'was not tried:', String(e).slice(0, 160)); }); }));
await b.close(); s.close();
const net = cdp ? '' : readFileSync(log); rmSync(log, {force: true});
if (net.includes('dns-way.example')) got.add('dns'); if (net.includes('connect-way.example')) got.add('preconnect');
const outs = names.filter(n => got.has(n));
if (open_) { console.log('seen with no walls:', outs.length, 'of', names.length, '\nnot seen, so not proven:', names.filter(n => !got.has(n)).join(', ')); process.exit(0); }
console.log(`${tried.length} of ${names.length} ways tried; ${outs.length ? 'FAIL, these got out: ' + outs.join(', ') : 'ok, nothing got out'}`); process.exit(outs.length || tried.length !== names.length ? 1 : 0);
