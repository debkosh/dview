// The web page as a person uses it, from a server that sends no headers: node test/page.mjs
// BROWSER=firefox or webkit runs it there
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import playwright, {devices} from 'playwright';
import {plain} from './server.mjs';

const sample = f => new URL('samples/' + f, import.meta.url).pathname, seen = [];
const other = createServer((q, r) => { seen.push(q.url + ' ' + (q.headers.referer || '-')); if (q.url.startsWith('/open')) r.setHeader('access-control-allow-origin', '*'); if (q.url.includes('none')) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', 'application/pdf'); r.end(readFileSync(sample('tides.pdf'))); });
await new Promise(k => other.listen(0, '127.0.0.1', k)); const L = `http://127.0.0.1:${other.address().port}/`;
const s = await plain(0), base = `http://127.0.0.1:${s.address().port}/`, b = await playwright[process.env.BROWSER || 'chromium'].launch(); let bad = 0;
const ok = (what, yes, more = '') => { console.log(yes ? 'ok   ' : 'FAIL ', what, yes ? '' : more); if (!yes) bad++; };
setTimeout(() => { console.log('FAIL ran out of time'); process.exit(2); }, 55000).unref();
const page = async (hash = '', o = {viewport: {width: 1100, height: 720}}) => { const c = await b.newContext(o), p = await c.newPage(); p.errors = []; p.on('pageerror', e => p.errors.push(String(e))); p.on('console', m => m.type() === 'error' && p.errors.push(m.text())); await p.goto(base + hash); p.f = p.frameLocator('iframe[title=Document]'); return p; };
const sees = (l, ms = 8000) => l.first().waitFor({state: 'visible', timeout: ms}).then(() => true, () => false), tides = p => sees(p.f.locator('.pdf-text'));

{ const p = await page(); ok('the first screen offers a file and an address', await p.locator('#choose').isVisible() && await p.locator('#address').isVisible());
  await p.setInputFiles('#pick', sample('tides.pdf')); ok('a file chosen here is shown', await tides(p)); ok('under its name', await p.locator('#name').textContent() === 'tides.pdf' && await p.title() === 'tides.pdf');
  await p.fill('#words', 'tide'); await p.press('#words', 'Enter'); ok('Find finds', await sees(p.locator('#count', {hasText: /^1 of \d/})));
  await p.goBack(); ok('Back leaves it for the first screen', await sees(p.locator('#start')) && await p.locator('iframe').count() === 0);
  await p.goForward(); ok('and Forward shows it again', await tides(p)); ok('nothing in the console', !p.errors.length, p.errors.join('\n')); }
{ const p = await page(); const d = await p.evaluateHandle(t => { const d = new DataTransfer(); d.items.add(new File([t], 'notes.md')); return d; }, '# Dropped here'); await p.dispatchEvent('#start', 'dragenter', {dataTransfer: d}); await p.dispatchEvent('#start', 'drop', {dataTransfer: d}); ok('a file dropped on the page is shown', await sees(p.f.getByRole('heading', {name: 'Dropped here'}))); }
{ const p = await page(); await p.fill('#address', L + 'open/tides.pdf'); await p.click('#web button'); ok('an address typed in is shown', await tides(p)); ok('the page keeps it in its own', p.url().endsWith('#url=' + L + 'open/tides.pdf')); }
{ const p = await page('#url=' + encodeURIComponent(L + 'open/a.pdf?x=1&y=2')); ok("an address in the page's own is shown, written either way", await tides(p) && seen.some(x => x.startsWith('/open/a.pdf?x=1&y=2 '))); ok('its site is told no page it came from', seen.every(x => x.endsWith(' -')), seen.join(', ')); }
{ const p = await page(); const r = await p.evaluate(async () => { const {fromAddress} = await import('./host.js'); const f = await fromAddress('samples/tides.pdf'); return f.name + ' ' + (f.size > 1000); }); ok('the library takes an address beside the page', r === 'tides.pdf true', r); }
{ const p = await page('#url=' + L + 'shut/tides.pdf'); ok('a site that keeps its files says so', await sees(p.locator('#failed', {hasText: "Couldn't open the file from"}))); const go = p.locator('#failed a'); ok('and offers the file itself', await go.getAttribute('href') === L + 'shut/tides.pdf' && (await go.getAttribute('rel')).includes('noopener')); ok('and a place to open it', await p.locator('#failed button').isVisible()); }
{ const p = await page('#url=' + L + 'open/none.pdf'); ok('an address with no file says 404', await sees(p.locator('#failed', {hasText: 'answered 404'}))); await p.fill('#address', 'javascript:alert(1)'); await p.click('#web button'); ok("what isn't a web address says so", await sees(p.locator('#failed', {hasText: "isn't a web address"}))); }
{ const p = await page(); await p.locator('#samples button', {hasText: 'a form'}).click(); const field = p.f.locator('input[type=text], textarea').first(); await sees(field); await field.fill('Ada Marsh'); await p.waitForTimeout(500);
  let asked = 0; const no = d => { asked++; d.dismiss(); }; p.on('dialog', no); await p.click('#back'); ok("leaving what isn't saved asks first", asked === 1 && await p.locator('#shown').isVisible());
  await p.evaluate(() => { setTimeout(() => history.back(), 0); }); await p.waitForTimeout(1200); ok('so does Back', asked === 2 && await field.inputValue().catch(() => '') === 'Ada Marsh', String(asked));
  const wait = p.waitForEvent('download', {timeout: 5000}); await p.click('#save'); const got = await wait.catch(() => null); ok('a copy is saved with what was filled in', got?.suggestedFilename() === 'form - filled in.pdf' && readFileSync(await got.path()).subarray(0, 5).toString() === '%PDF-');
  await p.waitForTimeout(500); await p.click('#back'); ok('and then nothing is asked', asked === 2 && await sees(p.locator('#start'), 2000), String(asked)); }
{ const p = await page('#url=' + base + 'samples/readme.md', devices['Pixel 7']); await sees(p.f.getByText('Tide clock')); await p.tap('#more'); await p.locator('#menu').getByText('Source').tap(); ok("on a phone the menu has the file's own choices", await sees(p.f.getByText('title: Tide clock'))); const d = p.waitForEvent('download', {timeout: 5000}); await p.tap('#more'); await p.locator('#menu').getByText('Save a copy').tap(); ok('and Save a copy', (await d.catch(() => null))?.suggestedFilename() === 'readme.md'); await p.tap('#look'); ok('and Find', await p.locator('#words').isVisible()); await p.tap('#back'); ok('which Back closes first', await p.locator('#shown').isVisible() && !await p.locator('#words').isVisible());
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok('nothing runs off the side', wide <= 0, String(wide)); }
{ const p = await page(); const put = (name, body) => p.setInputFiles('#pick', {name, mimeType: '', buffer: Buffer.from(body)});
  await put('photo.jpg', 'x'); ok("a file it doesn't know says what it opens", await sees(p.locator('#failed', {hasText: "Couldn't open photo.jpg"})) && await p.locator('#failed', {hasText: 'dview opens PDF, Markdown and JSON files.'}).isVisible());
  await p.setInputFiles('#pick', sample('broken.pdf')); ok('a damaged one says so', await sees(p.locator('#failed', {hasText: 'The file may be damaged.'})) && await p.locator('iframe').count() === 0);
  await put('a very long name '.repeat(20) + '.md', '# Long'); await sees(p.f.getByText('Long')); const w = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.getElementById('find').getBoundingClientRect().right - innerWidth]); ok('a long name is cut, and Find stays', w[0] <= 0 && w[1] < 0, String(w)); ok('and what failed is gone', await p.locator('#failed').isHidden()); }
await b.close(); s.close(); other.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
