// The quick check, in a headless browser: npm test. Every line it prints is ok or FAIL.
import {chromium} from 'playwright';
import {leaked, serve} from './server.mjs';

const s = await serve(0), base = `http://127.0.0.1:${s.address().port}/`, b = await chromium.launch(); let bad = 0;
setTimeout(() => { console.log('FAIL the check ran out of time'); process.exit(2); }, 55000).unref();
const ok = (what, yes, more = '') => { console.log(yes ? 'ok  ' : 'FAIL', what, yes ? '' : more); if (!yes) bad++; };
async function page(file, opts = {}) {
  const p = await b.newPage({viewport: {width: 1200, height: 820}, permissions: [], ...opts}); p.on('pageerror', e => ok('no script error', false, String(e)));
  await p.goto(base + '#' + file); return {p, f: p.frameLocator('iframe[title=Document]'), last: t => p.evaluate(t => log.filter(m => m.t === t).at(-1), t), send: m => p.evaluate(m => port.postMessage(m), m)};
}
const until = async (f, ms = 8000) => { const end = Date.now() + ms; let v; while (!(v = await f().catch(() => 0)) && Date.now() < end) await new Promise(k => setTimeout(k, 50)); return v; };

{
  const {p, f, last, send} = await page('tides.pdf');
  ok('a PDF draws, with its text over it', await until(() => f.locator('.pdf-page').first().locator('canvas + .pdf-text span').count()));
  ok('the strip has zoom', await f.locator('#strip .zoom').count() === 1);
  const pixels = await f.locator('canvas').first().evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) n++; return n; });
  ok('its page has ink on it', pixels > 1000, pixels);
  await f.locator('#strip [aria-label=Contents]').click(); await f.locator('#contents button', {hasText: 'Currents'}).click();
  ok('Contents goes to the page', await until(async () => (await last('shown')).page === 3), JSON.stringify(await last('shown')));
  await f.locator('#strip .pagefield').fill('1'); await f.locator('#strip .pagefield').press('Enter');
  ok('and the page field', await until(async () => (await last('shown')).page === 1));
  const worn = () => f.locator('html').evaluate(e => e.dataset.theme + ' ' + getComputedStyle(e).getPropertyValue('--accent').trim());
  await send({t: 'look', theme: 'system', colours: {light: {accent: '#111111'}, dark: {accent: '#eeeeee'}}});
  await p.emulateMedia({colorScheme: 'light'}); const day = await until(async () => await worn() === 'light #111111');
  await p.emulateMedia({colorScheme: 'dark'}); ok('the look follows the system, with a set of colours for each', day && await until(async () => await worn() === 'dark #eeeeee'), await worn());
  await send({t: 'look', theme: 'light'}); ok('and stays light when told so', await until(async () => await worn() === 'light #111111'), await worn());
  await send({t: 'find', text: 'rocks', step: 0}); ok('Find counts every match', await until(async () => (await last('found'))?.of === 7), JSON.stringify(await last('found')));
  ok('and marks one as the current', await until(() => f.locator('.pdf-marks i.now').count()));
  await send({t: 'find', text: 'rocks', step: -1}); ok('the one before the first is the last', await until(async () => (await last('found')).n === 7));
  await send({t: 'page', page: 1}); await until(async () => (await last('shown')).page === 1);
  const text = await f.locator('.pdf-text').first().evaluate(t => { getSelection().selectAllChildren(t); return String(getSelection()); });
  ok('text can be selected, line by line', /The Tides, Explained\s*\n/.test(text) && /1\. Why there are two\s*\n/.test(text), JSON.stringify(text.slice(0, 120)));
  const fits = await f.locator('.pdf-text').first().evaluate(t => { const r = t.getBoundingClientRect(); return [...t.querySelectorAll('span')].every(s => { const q = s.getBoundingClientRect(); return q.left >= r.left - 1 && q.right <= r.right + 1; }); });
  ok('and lies on the page', fits);
  // A real drag, from and to points given beside a line of text.
  const drag = async (a, b) => {
    const at = async ([text, x, y]) => { const r = await f.locator('.pdf-text span', {hasText: text}).first().boundingBox(); return [x < 0 ? r.x + r.width - x : r.x + x, r.y + r.height / 2 + y]; };
    const [p1, p2] = [await at(a), await at(b)]; await p.mouse.move(...p1); await p.mouse.down(); await p.mouse.move((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2, {steps: 4}); await p.mouse.move(...p2, {steps: 4}); await p.mouse.up();
    return (await f.locator('body').evaluate(() => String(getSelection()))).trim();
  };
  await f.locator('#doc').evaluate(d => { d.scrollTop = 0; }); await p.waitForTimeout(100);
  const h = 'Why there are two', first = /^Twice a day/;
  let t = await drag([h, 1, 0], [h, 60, 80]); ok('a drag from a heading to the picture takes the heading only', /^(1\. )?Why there are two$/.test(t), JSON.stringify(t.slice(0, 200)));
  t = await drag([h, 60, -22], [first, 100, 0]); ok('one from the gap above it takes the heading, and stops in the paragraph', /^1\. Why there are two\s+Twice a day/.test(t) && !t.includes('decides'), JSON.stringify(t.slice(0, 200)));
  t = await drag([h, 60, 80], [h, 60, -22]); ok('and upwards the same', t === '1. Why there are two', JSON.stringify(t.slice(0, 200)));
  t = await drag([first, 0, 0], [first, -40, 0]); ok('one to the margin takes the line', /^Twice a day.*work,$/.test(t), JSON.stringify(t.slice(0, 200)));
  { const r = await f.locator('.pdf-text span', {hasText: first}).first().boundingBox(); await p.mouse.dblclick(r.x + 8, r.y + r.height / 2); ok('two presses take a word', (await f.locator('body').evaluate(() => String(getSelection()))).trim() === 'Twice'); }
  await f.locator('.pdf-text a[title^=https]').click(); await p.waitForTimeout(100); ok('a link goes to the host', (await last('link'))?.address === 'https://example.com/tides', JSON.stringify(await last('link')));
  await f.locator('.pdf-text a[title="Page 3"]').click(); ok('a link inside goes to its page', await until(async () => (await last('shown')).page === 3));
  const z = (await last('shown')).zoom; await f.locator('#strip [aria-label="Zoom in"]').click(); ok('zoom in', await until(async () => (await last('shown')).zoom > z)); ok('and keeps the page', (await last('shown')).page === 3);
  await send({t: 'print'}); ok('print gives the host the PDF', await until(async () => (await p.evaluate(() => log.filter(m => m.t === 'printable').length)) === 1));
  await send({t: 'print', here: true}); ok('and for a host that prints this page, lays every page out', await until(async () => (await last('printable'))?.here));
  await p.emulateMedia({media: 'print'}); const paper = await f.locator('body').evaluate(b => ({seen: [...b.children].filter(e => e.getClientRects().length).map(e => e.id), wide: [...document.querySelectorAll('#paper img')].map(i => i.naturalWidth), rules: document.querySelector('#paper style').textContent}));
  ok('on paper there is nothing but the pages, at 200 dots an inch', String(paper.seen) === 'paper' && paper.wide.length === (await last('shown')).pages && paper.wide.every(w => w > 1500) && /size:\d/.test(paper.rules), JSON.stringify(paper));
  // The same page printed for real: a sheet for each page and none between.
  const sheets = async file => {
    const v = await page(file); await until(async () => (await v.last('shown'))?.pages); await v.send({t: 'print', here: true}); await until(async () => (await v.last('printable'))?.here);
    const html = await v.f.locator('body').evaluate(async () => {
      for (const i of document.querySelectorAll('#paper img')) i.src = await fetchless(i); return document.querySelector('head style').outerHTML + document.getElementById('paper').outerHTML;
      async function fetchless(i) { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/jpeg'); }
    });
    const q = await b.newPage(); await q.setContent('<!doctype html>' + html, {waitUntil: 'load'}); const pdf = (await q.pdf({preferCSSPageSize: true, printBackground: false})).toString('latin1');
    const want = (await v.last('shown')).pages; await q.close(); await v.p.close(); return [(pdf.match(/\/Type\s*\/Page\b/g) || []).length, want, [...new Set(pdf.match(/\/MediaBox\s*\[[^\]]*\]/g))].join()];
  };
  for (const file of ['tides.pdf', 'turned.pdf', 'form.pdf', 'columns.pdf']) { const [got, want, box] = await sheets(file); ok(`${file} prints a sheet for each page`, got === want, `${got} for ${want}, ${box}`); }
  await p.emulateMedia({media: 'screen'}); await f.locator('body').evaluate(() => dispatchEvent(new Event('afterprint'))); ok('and printed, they are gone', await f.locator('#paper').count() === 0);

  const walls = await f.locator('body').evaluate(async (_, leak) => {
    const r = {}, t = async (k, go) => { try { r[k] = await go(); } catch { r[k] = 'no'; } }, wait = (e, yes, no) => new Promise(k => { e[yes] = () => k('OUT'); e[no] = () => k('no'); });
    r.origin = self.origin; await t('fetch', async () => { await fetch(leak + 'fetch', {mode: 'no-cors'}); return 'OUT'; });
    await t('image', () => { const i = new Image; i.src = leak + 'image'; return wait(i, 'onload', 'onerror'); }); await t('socket', () => wait(new WebSocket(leak.replace('http', 'ws') + 'socket'), 'onopen', 'onerror'));
    await t('storage', () => { localStorage.a = 1; return 'OUT'; }); await t('host', () => { parent.document.title; return 'OUT'; }); await t('popup', () => open(leak + 'popup') ? 'OUT' : 'no'); await t('top', () => { top.location = leak + 'top'; return 'OUT'; });
    await t('eval', () => { (0, eval)('1'); return 'OUT'; }); navigator.sendBeacon(leak + 'beacon'); const i = document.createElement('iframe'); i.src = leak + 'frame'; document.body.append(i); const s = document.createElement('script'); s.src = leak + 'script'; document.body.append(s);
    await t('worker', () => { const w = new Worker(URL.createObjectURL(new Blob([`fetch('${leak}worker').then(()=>postMessage('OUT'),()=>postMessage('no'))`]))); return new Promise(k => { w.onmessage = e => k(e.data); w.onerror = () => k('no'); }); });
    await new Promise(k => setTimeout(k, 300)); return r;
  }, base + 'leak/');
  ok('the page is sealed: every way out is refused', walls.origin === 'null' && !Object.values(walls).includes('OUT') && !leaked.length, JSON.stringify(walls) + leaked);
  await p.close();
}
await Promise.all([
  (async () => {
    const {p, f, last} = await page('locked, password tide.pdf'); await until(() => f.locator('#note input').count());
    await f.locator('#note input').fill('wrong'); await f.locator('#note input').press('Enter'); ok('a wrong password says so', await until(() => f.getByText("That password doesn't open it.").count()));
    await f.locator('#note input').fill('tide'); await f.locator('#note input').press('Enter'); ok('the right one opens it', await until(async () => (await last('shown'))?.pages === 4)); await p.close();
  })(),
  (async () => {
    const {p, f, last, send} = await page('form.pdf'), field = n => f.locator(`.pdf-fields [aria-label="${n}"]`); await until(() => field('boat').count());
    await field('boat').fill('Kittiwake'); await field('overnight').click(); await field('berth, outer').click(); await field('harbour').selectOption('Oban'); await field('extras').selectOption('Power');
    ok('a field that is locked stays so', await field('ref').isDisabled()); await until(async () => (await last('shown')).edited);
    await p.evaluate(() => { window.quiet = true; view.save().then(b => { window.savedBytes = b; }); }); await until(() => p.evaluate(() => !!window.savedBytes)); await p.evaluate(() => open_(new File([savedBytes], 'again.pdf', {type: 'application/pdf'})));
    await until(async () => (await last('shown')).title === 'again.pdf' && await field('boat').count());
    const got = [await field('boat').inputValue(), await field('overnight').getAttribute('aria-checked'), await field('berth, outer').getAttribute('aria-checked'), await field('harbour').inputValue(), await field('extras').inputValue()].join();
    ok('a filled form, saved and opened again, keeps it all', got === 'Kittiwake,true,true,Oban,Power', got);
    ok('opened again, nothing is unsaved', !(await last('shown')).edited);
    await field('boat').evaluate(e => { e.focus(); e.setSelectionRange(99, 99); }); await field('boat').pressSequentially(' II'); ok('typing counts before the field is left', await until(async () => (await last('shown')).edited));
    await p.evaluate(() => { window.savedBytes = null; view.save().then(b => { window.savedBytes = b; }); }); await until(() => p.evaluate(() => !!window.savedBytes));
    await send({t: 'kept'}); ok('and once the host has the file, nothing is unsaved', await until(async () => !(await last('shown')).edited));
    await field('boat').pressSequentially('I'); ok('until more is typed', await until(async () => (await last('shown')).edited));
    await p.evaluate(() => open_(new File([savedBytes], 'third.pdf', {type: 'application/pdf'}))); await until(async () => (await last('shown')).title === 'third.pdf' && await field('boat').count());
    ok('what was being typed is in the saved file', await field('boat').inputValue() === 'Kittiwake II', await field('boat').inputValue()); await p.close();
  })(),
  (async () => {
    // Drags given by words on the page: [words, right of their start, below their middle].
    const pull = async (p, f, a, b) => {
      const at = ([w, x, y]) => f.locator('body').evaluate((_, [w, x, y]) => { const t = document.createTreeWalker(document.querySelector('.pdf-text'), 4); for (let n; (n = t.nextNode());) { const i = n.data.indexOf(w); if (i >= 0) { const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + w.length); const r = g.getBoundingClientRect(); return [(x === 'end' ? r.right : r.left) + (x === 'end' ? 1 : x), r.top + r.height / 2 + y]; } } }, [w, x, y]);
      const o = await p.locator('iframe').boundingBox(), [p1, p2] = [await at(a), await at(b)]; await p.mouse.move(o.x + p1[0], o.y + p1[1]); await p.mouse.down(); await p.mouse.move(o.x + p2[0], o.y + p2[1], {steps: 8}); await p.mouse.up();
      return (await f.locator('body').evaluate(() => String(getSelection()))).replace(/\s+/g, ' ').trim();
    };
    const {p, f} = await page('columns.pdf', {viewport: {width: 1100, height: 1300}}); await until(() => f.locator('.pdf-text span').count());
    const all = await f.locator('.pdf-text').first().evaluate(t => t.textContent); ok('letters come once each', all.includes('Left head') && !/(L\d\.\d).{0,20}\1/.test(all), all.slice(0, 200));
    const says = (what, t, from, to, never) => ok(what, t.startsWith(from) && t.endsWith(to) && !(never && never.test(t)), JSON.stringify([t.slice(0, 60), t.slice(-60), t.length]));
    says('a drag down one column stays in it', await pull(p, f, ['L1.2', 0, 0], ['L2.3', 'end', 0]), 'L1.2', 'L2.3', /R\d/);
    says('one from the left column up into the right goes by the text', await pull(p, f, ['L4.2', 0, 0], ['R1.2', 'end', 0]), 'L4.2', 'R1.2', /L[1-3]\.|R2/);
    says('and the same backwards', await pull(p, f, ['R1.2', 'end', 0], ['L4.2', 0, 0]), 'L4.2', 'R1.2', /L[1-3]\.|R2/);
    const edge = await f.locator('.pdf-text').first().evaluate(() => { const r = [...document.querySelectorAll('.pdf-text span')], L = Math.max(...r.filter(s => /^L\d|L\d\./.test(s.textContent)).map(s => s.getBoundingClientRect().right)), R = Math.min(...r.filter(s => /R\d\./.test(s.textContent)).map(s => s.getBoundingClientRect().left)); const l = r.find(s => s.textContent.includes('L2.3')); const n = l.firstChild, g = document.createRange(); g.setStart(n, n.data.indexOf('L2.3')); g.setEnd(n, n.data.indexOf('L2.3') + 1); return L + (R - L) * .7 - g.getBoundingClientRect().left; });
    const gap = await pull(p, f, ['L1.2', 0, 0], ['L2.3', edge, 0]); ok('one let go between the columns stays where it began', gap.startsWith('L1.2') && gap.includes('L2.3') && !/R\d|L3/.test(gap), JSON.stringify(gap.slice(-120)));
    await p.close();
    const q = await page('tides.pdf'); await until(() => q.f.locator('.pdf-text span').count());
    const wide = await pull(q.p, q.f, ['Why there are two', 0, 0], ['Why there are two', 240, 30]); ok('one let go far right of a heading, below it, takes the heading', wide === 'Why there are two', JSON.stringify(wide.slice(0, 120)));
    const sub = await pull(q.p, q.f, ['small boats', 0, 0], ['Currents', 'end', 0]); ok('a line with links in it reads right', sub === 'small boats. More on the web, or go to Currents', JSON.stringify(sub)); await q.p.close();
    const t = await page('turned.pdf'); ok('a turned page has its text', await until(async () => (await t.f.locator('.pdf-text').first().textContent()).includes('L1.1'))); await t.p.close();
  })(),
  // An engine that crashes, and one that never comes back.
  ...[['crashes', "throw new WebAssembly.RuntimeError('crash')"], ['hangs', 'for (;;);']].map(async ([what, code]) => {
    const p = await b.newPage(), f = p.frameLocator('iframe[title=Document]'); await p.route('**/dist/pdfium.js', r => r.fulfill({body: code, contentType: 'text/javascript'})); await p.goto(base + '#tides.pdf');
    ok(`an engine that ${what} ends on the failure page`, await until(() => f.getByText("This PDF can't be shown").count(), 25000)); await p.close();
  }),
  (async () => { const {p, f} = await page('signed.pdf'); await until(() => f.locator('.pdf-fields').count()); ok('a signed PDF is not filled in, and says why', await f.locator('.pdf-fields > :not(:disabled)').count() === 0 && /signed/.test(await f.locator('.pdf-fields > *').first().getAttribute('title'))); await p.close(); })(),
  (async () => { const {p, f, last} = await page('broken.pdf'); ok('a broken PDF says it, or shows what is left', await until(async () => (await f.locator('#note h1').count()) || (await last('shown'))?.pages)); await p.close(); })(),
  (async () => {
    const {p, f, send, last} = await page('tides.pdf', {viewport: {width: 412, height: 860}, isMobile: true, hasTouch: true, deviceScaleFactor: 2.6}); await until(() => f.locator('.pdf-text span').count());
    ok('a phone has no strip', !(await f.locator('#strip').isVisible())); await send({t: 'page', page: 2}); ok('and the page mark comes with a scroll', await until(() => f.locator('#mark.on').count()) && /2 \/ 4/.test(await f.locator('#mark').textContent()));
    await send({t: 'act', id: 'contents'}); ok('the host opens Contents, as a sheet', await until(() => f.locator('#contents .goto').isVisible())); await p.close();
  })(),
]);
await b.close(); s.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
