// Feeds folders of broken and hostile PDFs to the sealed viewer: node test/hostile.mjs <folder>... Each has to end up shown or on the
// failure page, with nothing asked of any network. PART=1/3 takes the first third, to run the parts beside each other.
import {readdirSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {chromium} from 'playwright';
import {serve} from './server.mjs';

const [k, of] = (process.env.PART || '1/1').split('/').map(Number), files = process.argv.slice(2).flatMap(d => readdirSync(d).filter(f => /\.pdf$/i.test(f)).map(f => d + '/' + f)).filter((_, i) => i % of === k - 1);
const store = createServer((q, r) => { r.setHeader('access-control-allow-origin', '*'); createReadStream(files[+q.url.slice(1)]).pipe(r); }); await new Promise(k => store.listen(0, '127.0.0.1', k));
const s = await serve(0), base = `http://127.0.0.1:${s.address().port}/`, bytes = `http://127.0.0.1:${store.address().port}/`, b = await chromium.launch(), n = {shown: 0, password: 0, 'not shown': 0}, bad = [], why = {};
async function one(i, p) {
  const name = files[i].split('/').at(-1), out = []; const heard = r => { if (!r.url().startsWith(base) && !r.url().startsWith(bytes) && !/^(blob|data):/.test(r.url())) out.push(r.url()); };
  p.on('request', heard); const t = Date.now();
  const end = await p.evaluate(async ([u, name]) => { window.quiet = true; const f = await (await fetch(u)).blob(); open_(new File([f], name, {type: 'application/pdf'})); }, [bytes + i, name]).then(async () => {
    const f = () => p.frames()[1];
    const state = () => f()?.evaluate(() => { const h = document.querySelector('#note:not([hidden]) h1'); return h ? h.textContent : document.querySelector('.pdf-text, .pdf-bad') ? 'shown' : ''; }).catch(() => '');
    const wait = async ms => { let v; for (const e = Date.now() + ms; !(v = await state()) && Date.now() < e;) await p.waitForTimeout(25); return v; };
    let v = await wait(26000);
    if (v === 'shown') {
      await p.mouse.click(300, 300); await p.evaluate(() => { port.postMessage({t: 'find', text: 'a', step: 0}); port.postMessage({t: 'page', page: 1e6}); });
      await Promise.race([p.evaluate(() => view.save().then(b => b.byteLength)), (async () => { for (let v; !/PDF can't/.test(v = await state()); ) await p.waitForTimeout(50); })(), p.waitForTimeout(26000).then(() => { throw new Error('stuck after it opened'); })]);
      const later = await state(); if (later && later !== 'shown') v = later;
    }
    return v || 'STUCK';
  }).catch(e => 'STUCK ' + String(e).slice(0, 100));
  p.off('request', heard); const failed = await p.evaluate(() => log.filter(m => m.t === 'failed').at(-1)?.why).catch(() => 'page gone');
  if (end === 'shown') n.shown++; else if (/password/.test(end)) n.password++; else if (/can't be shown/.test(end)) { n['not shown']++; why[failed] = (why[failed] || []).concat(name); } else bad.push(name + ': ' + end);
  if (out.length) bad.push(name + ' asked for ' + out[0]); if (Date.now() - t > 5000) console.log('slow', name, Date.now() - t, 'ms');
}
const queue = files.map((_, i) => i); await Promise.all(Array.from({length: 4}, async () => {
  let p; for (let i; (i = queue.shift()) !== undefined;) { if (!p || p.isClosed()) { p = await b.newPage({viewport: {width: 800, height: 700}}); await p.goto(base + '#readme.md'); await p.waitForFunction(() => window.open_); } await one(i, p); if (bad.length && /STUCK/.test(bad.at(-1))) { await p.close().catch(() => {}); p = null; } }
}));
console.log(files.length, 'files:', JSON.stringify(n)); for (const [w, l] of Object.entries(why)) console.log(' ', w, '-', l.length, l.slice(0, 6).join(' ')); console.log(bad.length ? 'FAIL\n' + bad.join('\n') : 'ok, none stuck and nothing asked of the network'); process.exit(bad.length ? 1 : 0);
