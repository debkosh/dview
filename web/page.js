// The page's host: it takes a file from this device or from an address, and shows it with the library's one call.
import {dview, fromAddress} from './host.js';
const $ = id => document.getElementById(id), root = document.documentElement;

// What the viewer's page may go to is itself alone. A folder of files can't send a header for that, and doesn't know its own
// address before it is served, so the page says it here, before any file is shown.
root.querySelector('head').append(Object.assign(document.createElement('meta'), {httpEquiv: 'Content-Security-Policy', content: 'frame-src ' + new URL('viewer.html', location.href.split('#')[0]).href}));
// A page that opened this one could hear the viewer's.
window.opener = null;

let file, local, now = {}, edited = false, asked = 0;
const view = dview({
  place: $('place'), look: () => ({theme: 'system'}),
  on: {
    shown(m) { now = m; edited = m.edited; busy(false); menu(); }, failed: broken,
    found({n, of}) { $('count').textContent = of ? `${n} of ${of}` : 'None'; },
  },
});
// A file that can't be opened leaves the first screen, with why. One that breaks later has the viewer's own words in its place.
function broken() {
  if (now.title) return; const f = file, known = $('pick').accept.split(',').some(t => t[0] === '.' ? f.name.toLowerCase().endsWith(t) : f.type.startsWith(t));
  start(); failed(`Couldn't open ${f.name}`, known ? 'The file may be damaged.' : 'dview opens PDF, Markdown and JSON files.');
}
const busy = on => { $('busy').hidden = !on; };
// A locked PDF asks for its password before it is shown, so opening ends as the engine is here.
new PerformanceObserver(l => { if (l.getEntries().some(e => e.name.endsWith('/pdfium.wasm'))) busy(false); }).observe({type: 'resource'});

async function save() {
  const filled = edited, bytes = filled ? await view.save() : file, name = filled ? file.name.replace(/(\.[^.]*)?$/, ' - filled in$1') : file.name;
  const a = Object.assign(document.createElement('a'), {href: URL.createObjectURL(new Blob([bytes], {type: 'application/octet-stream'})), download: name});
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); if (filled) view.kept();
}
// Saving is a button of this page's own, not one of the viewer's `actions`: a press in there doesn't count for five seconds after one here.
// On a phone the viewer has no strip, so what it can do is in this menu.
function menu() {
  const item = (title, run, more = {}) => { const b = Object.assign(document.createElement('button'), {type: 'button', textContent: title, onclick() { $('menu').hidePopover(); run(); }, disabled: !!more.off}); if (more.on !== undefined) b.setAttribute('aria-pressed', !!more.on); return b; };
  const rule = () => document.createElement('hr'), acts = Array.isArray(now.actions) ? now.actions : [];
  $('menu').replaceChildren(...acts.flatMap((a, i) => [...(i && a.group !== acts[i - 1].group ? [rule()] : []), item(String(a.title), () => view.send({t: 'act', id: a.id}), a)]), ...(acts.length ? [rule()] : []), item('Save a copy', save));
}

// Which screen: an address in ours shows that file, and Back leaves a file for the first screen.
const may = () => !edited || confirm("Close this file?\n\nWhat you filled in isn't saved. To keep it, stay and save a copy.");
function show(f) {
  file = f; now = {}; edited = false; $('start').hidden = true; $('shown').hidden = false; $('name').textContent = f.name; document.title = f.name;
  $('words').value = $('count').textContent = ''; root.classList.remove('finding'); busy(true); menu(); view.open(f);
}
function start() { asked++; file = null; edited = false; view.close(); busy(false); $('shown').hidden = true; $('start').hidden = false; document.title = 'dview'; $('web').querySelector('button').disabled = false; }
function open(f) { if (!f || !may()) return; failed(); local = f; history[file ? 'replaceState' : 'pushState']({local: true}, '', location.pathname + location.search); asked++; show(f); }
function failed(title, words, ...row) {
  const box = $('failed'); box.hidden = !title; if (!title) return box.replaceChildren();
  const d = Object.assign(document.createElement('div'), {className: 'row'}); d.append(...row);
  box.replaceChildren(Object.assign(document.createElement('b'), {textContent: title}), Object.assign(document.createElement('p'), {textContent: words}), ...(row.length ? [d] : []));
}
async function fetched(address) {
  start(); failed(); $('address').value = address; const mine = ++asked, go = $('web').querySelector('button'); go.disabled = true;
  try { const f = await fromAddress(new URL(address)); if (mine === asked) show(f); } catch (e) {
    if (mine !== asked) return;
    const u = URL.canParse(address) ? new URL(address) : null;
    if (e.unreadable) failed(`Couldn't open the file from ${u.host}`, "Most sites don't let another page read their files. Download it, then choose it here. If it won't download either, the site may be down.",
      Object.assign(document.createElement('a'), {className: 'main', href: u.href, target: '_blank', rel: 'noopener noreferrer', textContent: 'Go to the file'}), Object.assign(document.createElement('button'), {type: 'button', textContent: 'Choose the downloaded file', onclick: () => $('pick').click()}));
    else if (e.status) failed(`${u.host} answered ${e.status}`, e.status === 404 ? 'There is no file at this address.' : "It didn't give the file.");
    else failed("That isn't a web address", 'It should start with https://, such as https://example.com/file.pdf.');
  }
  if (mine === asked) go.disabled = false;
}
function route() {
  const h = location.hash;
  if (h.startsWith('#url=')) { const a = h.slice(5); let plain = a; if (!URL.canParse(a)) try { plain = decodeURIComponent(a); } catch {} fetched(plain); }
  else if (history.state?.local && local) show(local); else start();
}
let stay = false;
addEventListener('popstate', () => { if (stay) { stay = false; return; } if (file && !may()) { stay = true; history.forward(); return; } route(); });
addEventListener('beforeunload', e => { if (edited) e.preventDefault(); });

$('pick').onchange = e => { const f = e.target.files[0]; e.target.value = ''; open(f); };
$('web').onsubmit = e => { e.preventDefault(); let a = $('address').value.trim(); if (!a) return; if (!/^[a-z][a-z0-9+.-]*:/i.test(a)) a = 'https://' + a; if (location.hash === '#url=' + a) route(); else location.hash = 'url=' + a; };
for (const b of $('samples').querySelectorAll('button')) b.onclick = () => { location.hash = 'url=' + new URL('samples/' + b.dataset.file, location.href.split('#')[0]).href; };
const unfind = () => { words.value = last = $('count').textContent = ''; view.send({t: 'find', text: ''}); root.classList.remove('finding'); };
$('back').onclick = () => { if (root.classList.contains('finding') && matchMedia('(max-width:599px),(pointer:coarse)').matches) return unfind(); if (!may()) return; edited = false; history.pushState(null, '', location.pathname + location.search); start(); };
$('save').onclick = save;
$('look').onclick = () => { root.classList.add('finding'); $('words').focus(); };
const words = $('words'); let last = '';
$('find').onsubmit = e => { e.preventDefault(); };
words.onkeydown = e => {
  if (e.key === 'Enter') { view.send({t: 'find', text: words.value, step: last === words.value ? e.shiftKey ? -1 : 1 : 0}); last = words.value; }
  if (e.key === 'Escape') unfind();
};
addEventListener('keydown', e => { if (file && (e.metaKey || e.ctrlKey) && e.key === 'f') { e.preventDefault(); root.classList.add('finding'); words.select(); } });
// Dropping works on the whole page; over a file that is shown, only on the bar, as the rest is the sealed page.
let over = 0; const files = e => e.dataTransfer?.types.includes('Files'), mark = n => { over = n; root.classList.toggle('over', over > 0); };
addEventListener('dragenter', e => { if (files(e)) mark(over + 1); }); addEventListener('dragleave', e => { if (files(e)) mark(Math.max(0, over - 1)); });
addEventListener('dragover', e => { if (files(e)) e.preventDefault(); }); addEventListener('drop', e => { if (files(e)) { e.preventDefault(); mark(0); open(e.dataTransfer.files[0]); } });

// Another site's page round this one could hear the viewer's too, so here it only offers itself in a tab of its own.
if (top !== self) document.body.replaceChildren(Object.assign(document.createElement('a'), {href: location.href, target: '_blank', rel: 'noopener', textContent: 'Open dview in a tab of its own'}));
else route();
