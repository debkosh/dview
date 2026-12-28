// Markdown and JSON in a real browser, without the frame: node test/text.mjs
// PLAYWRIGHT is the folder of a playwright install, when it isn't in node_modules. Pictures go to $SHOTS.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const out = await build({
  stdin: {
    contents: `import markdown from './src/formats/markdown.js'; import json from './src/formats/json.js';
      window.show = async (name, text) => {
        window.format?.close(window.doc);
        window.format = name.endsWith('.md') ? markdown : json;
        const bytes = new TextEncoder().encode(text);
        window.links = []; window.changes = 0;
        window.doc = await format.open({ name, type: '', size: bytes.length, read: async (a, n) => bytes.slice(a, a + n) }, { link: (a) => links.push(a), changed: () => window.changes++ });
        format.draw(doc, document.querySelector('main'));
      };
      window.act = (id) => doc.actions.find((a) => a.id === id).run();`,
    resolveDir: root,
  },
  bundle: true, write: false, format: 'iife',
});
const light = '--text:#111827;--muted:#5b6676;--surface:#fff;--line:#d6dde6;--accent:#0369a1;--code:#f1f4f8;--mark:#fde68a;--mark-now:#fb923c;--chosen:#d9f0fb';
const dark = '--text:#f3f4f6;--muted:#a3a3a3;--surface:#1f1f1f;--line:#3a3a3a;--accent:#38bdf8;--code:#2a2a2a;--mark:#fde68a;--mark-now:#fb923c;--chosen:#1a3d52';
const page = `<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:">
<style>:root{${light}}:root[data-theme=dark]{${dark}}html,body{margin:0;height:100%}body{color:var(--text);background:var(--surface);font-family:system-ui}main{height:100%;overflow:auto}</style><main></main>`;

let bad = 0;
const check = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok ? '' : JSON.stringify(more)); };
const sample = (name) => fs.readFileSync(path.join(root, 'test/samples', name), 'utf8');
setTimeout(() => { console.log('FAIL stopped after 90 s'); process.exit(1); }, 90000).unref();
const browser = await chromium.launch();
for (const [kind, options] of [['desktop', { viewport: { width: 1080, height: 740 } }], ['phone', { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }]]) {
  const context = await browser.newContext(options);
  const p = await context.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  let asked = 0;
  p.on('request', (r) => { if (/^http/.test(r.url())) asked++; });
  await p.setContent(page);
  await p.addScriptTag({ content: out.outputFiles[0].text });
  const is = (what, ok, more) => check(`${kind}: ${what}`, ok, more);
  const shot = async (name) => {
    if (!process.env.SHOTS) return;
    for (const theme of ['light', 'dark']) {
      await p.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
      await p.screenshot({ path: path.join(process.env.SHOTS, `${name}-${kind}-${theme}.png`) });
    }
  };
  const show = (name, text = sample(name)) => p.evaluate(([n, t]) => window.show(n, t), [name, text]);
  const find = (words, by) => p.evaluate(([w, b]) => window.format.find(window.doc, w, b), [words, by]);
  const text = () => p.evaluate(() => document.querySelector('main').innerText);
  // What a person gets by selecting it all and copying.
  const copied = () => p.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.text-source')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); const t = s.toString(); s.removeAllRanges(); return t; });
  const wide = () => p.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth - m.clientWidth; });

  await show('readme.md');
  await shot('markdown');
  is('markdown runs no HTML and shows it as text', (await p.title()) === '' && (await text()).includes('<script>document.title') && (await p.locator('main img, main script').count()) === 0);
  is('and no link that would run', (await p.locator('main a[href^=javascript]').count()) === 0);
  is('it asks the web for nothing', asked === 0, asked);
  is('a picture not loaded shows its words', (await p.locator('.md-no-picture').innerText()) === 'A tide clock on a wall');
  is('the page never scrolls sideways', (await wide()) <= 0, await wide());
  is('contents come from the headings', (await p.evaluate(() => doc.contents.map((c) => c.title).join())) === 'Tide clock,Start it,Settings,HTML is only words,Settings,When it is wrong');
  await p.locator('main a', { hasText: 'table of stations' }).click();
  is('a link goes to the host', (await p.evaluate(() => links.join())) === 'https://harbour.example/stations');
  await p.evaluate(() => doc.contents[5].go());
  await p.waitForTimeout(400);
  is('and say which is in view', (await p.evaluate(() => doc.at)) === 5, await p.evaluate(() => doc.at));
  await p.locator('main').evaluate((m) => m.scrollTo(0, 0));
  await p.locator('main a[href="#settings"]').click();
  is('a link to a heading scrolls to it', await p.evaluate(() => links.length === 1 && Math.abs(doc.contents[2].el.getBoundingClientRect().top) < 740));
  let f = await find('TIDE CLOCK');
  is('find, whatever the case', f.n === 1 && f.of >= 2, f);
  is('find goes round', (await find('TIDE CLOCK', -1)).n === f.of);
  is('find crosses bold and links', (await find('needs no account. See Settings')).of === 1);
  is('find nothing', (await find('zebra')).of === 0);
  await p.evaluate(() => act('source'));
  is('source is the file as it came', (await copied()).trim() === sample('readme.md').trim(), await copied());
  await shot('markdown-source');
  is('find in the source', (await find('## Settings')).of === 2);

  await show('stations.json');
  await shot('json');
  const rows = () => p.locator('.json-row').count();
  const all = await rows();
  is('no row is picked as it opens', (await p.locator('.json-picked').count()) === 0);
  is('a small file opens whole', all === 27, all);
  is('a long number is as the file has it', (await text()).includes('12345678901234567890') && (await text()).includes('6.80'));
  is('keys keep the file’s order', /empty[\s\S]*one[\s\S]*7[\s\S]*seven/.test(await text()));
  is('an escape reads as its letter', (await text()).includes('café'));
  is('a tree never scrolls sideways', (await wide()) <= 0, await wide());
  await p.evaluate(() => act('collapse'));
  is('folded, a row says how many', (await text()).includes('[ 3 items ]') && (await text()).includes('[ 1 item ]') && (await rows()) === 9, await text());
  f = await find('dover');
  is('find opens what is folded over a match', f.of === 1 && (await p.locator('mark.json-now').innerText()) === 'Dover', f);
  is('a folded object says its name', (await text()).includes('0 : { 4 items }  "Whitby"'), await text());
  await p.locator('.json-row[data-n="14"]').click();
  is('a press on a row folds it', (await text()).includes('2 : { 4 items }  "Dover"'), await text());
  await p.locator('.json-row[data-n="4"]').click();
  is('and opens it', (await text()).includes('name : "Whitby"\n'), await text());
  await p.locator('.json').focus();
  await p.keyboard.press('ArrowDown');
  is('the keys open and move', (await p.locator('.json-at').innerText()).replace(/\s/g, '') === 'name:"Whitby"');
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('ArrowLeft');
  is('and pick the row', (await p.locator('.json-picked').count()) === 1);
  is('and close', (await p.locator('.json-at').getAttribute('aria-expanded')) === 'false');
  await p.evaluate(() => act('raw'));
  is('raw is the file as it came', (await copied()).trim() === sample('stations.json').trim(), await copied());

  await show('broken.json');
  await shot('json-broken');
  is('a broken file says which line, and marks it', (await text()).startsWith('This isn’t valid JSON: a comma or ] is missing before line 5.') && (await p.locator('.text-wrong').textContent()).includes('Oban') && (await p.locator('.text-wrong').isVisible()) && (await p.evaluate(() => doc.actions.length)) === 0);

  await show('same-line.json', '{"a": 1 "b": 2}');
  is('what is missing inside a line says that line', (await text()).startsWith('This isn’t valid JSON: line 1, a comma or } is missing.'), await text());

  const big = JSON.stringify(Array.from({ length: 60000 }, (_, i) => ({ id: i, name: `station ${i}`, high: i / 7, on: true })));
  const time = async (what, limit, run) => { const t = Date.now(); await run(); const ms = Date.now() - t; console.log(`     ${kind}: ${what} ${ms} ms`); is(`${what} within ${limit} ms`, ms < limit, ms); };
  await time(`opens ${(big.length / 1e6).toFixed(1)} MB`, 3000, () => show('big.json', big));
  await time('opens every row', 2000, () => p.evaluate(() => act('expand')));
  await time('finds in it', 2000, async () => { f = await find('station 59999'); });
  is('the last station is found and shown', f.of === 1 && (await p.locator('mark.json-now').isVisible()), f);
  is('only the rows near the view are in the page', (await rows()) < 200, await rows());
  await time('shows it raw, all one line', 3000, () => p.evaluate(() => { act('raw'); return document.querySelector('main').scrollHeight; }));
  await time('finds in it raw', 3000, async () => { f = await find('station 59999'); });
  is('and shows the match', f.of === 1 && (await p.evaluate(() => { const r = [...CSS.highlights.get('found-now')][0].getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })), await p.evaluate(() => { const r = [...CSS.highlights.get('found-now')][0].getBoundingClientRect(); const m = document.querySelector('main'); return [r.top, r.bottom, innerHeight, m.scrollTop, m.scrollHeight]; }));
  is('no error', errors.length === 0, errors);
  await context.close();
}
await browser.close();
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
