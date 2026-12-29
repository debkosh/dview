// The page's way in and out: one port to the host (INTERFACE.md). It knows formats only by their five parts.
import {endings, mimes, formatOf} from './formats/index.js';
import {frame} from './frame.js';

let port, format, doc, last, opening = 0, asked = 0;
let sheet = false;
const waits = new Map();
const say = (m, move = []) => port.postMessage(m, move);
const ask = m => new Promise((ok, no) => { const id = ++asked; waits.set(id, {ok, no}); say({...m, id}); });

const ui = frame({
  hostAct: id => say({t: 'act', id}),
  changed: open => { sheet = open; tell(); },
  reload: () => last && open(last),
});

function tell() {
  if (!doc) return;
  ui.show(doc);
  document.title = doc.title || '';
  say({t: 'shown', title: doc.title, pages: doc.pages, page: doc.page, zoom: doc.zoom,
    actions: [...(doc.contents?.length || doc.pages ? [{id: 'contents', title: 'Contents'}] : []), ...(doc.actions || []).map(({id, title, on, off, group}) => ({id, title, on, off, group}))],
    contents: (doc.contents || []).map(({title, level, page}) => ({title, level, page})),
    can: {find: true, print: !!doc.printable, zoom: !!doc.setZoom, page: !!doc.goPage, save: !!doc.save}, edited: !!doc.edited, open: sheet});
}

async function open({name, type, size}) {
  last = {name, type, size}; sheet = false;
  const mine = ++opening;
  if (doc) { try { format.close(doc); } catch {} doc = null; }
  const el = ui.clear();
  try {
    format = formatOf(name, type);
    if (!format) throw new Error('No format here knows this kind of file.');
    const file = {name, type, size, async read(from, length) {
      // The host gives a piece at a time.
      const all = new Uint8Array(length), piece = 8 << 20;
      for (let at = 0; at < length; at += piece) all.set(new Uint8Array(await ask({t: 'read', from: from + at, length: Math.min(piece, length - at)})), at);
      return all;
    }};
    const got = await format.open(file, {
      link: address => say({t: 'link', address: String(address)}),
      changed: d => { if (d === doc) tell(); },
      part: n => ask({t: 'part', name: n}),
      password: wrong => ui.password(wrong),
      failed: e => fail(mine, e),
    });
    if (mine !== opening) return format.close(got);
    doc = got;
    doc.title ||= name;
    ui.show(doc);
    await format.draw(doc, el);
    tell();
  } catch (e) { fail(mine, e); }
}
// Nothing of a file that failed stays, whether it failed on opening or later.
function fail(mine, e) {
  if (mine !== opening) return;
  opening++; if (doc) { try { format.close(doc); } catch {} doc = null; }
  ui.clear(); ui.failed(/\.pdf$/i.test(last.name));
  say({t: 'failed', why: String(e?.message || e)});
}

// The look last asked for. "system" follows the system as it changes.
const worn = {theme: 'light', colours: {}}, night = matchMedia('(prefers-color-scheme: dark)');
function paint() {
  const root = document.documentElement, theme = worn.theme === 'system' ? night.matches ? 'dark' : 'light' : worn.theme;
  root.dataset.theme = theme;
  for (const [k, v] of Object.entries(worn.colours[theme] || worn.colours)) if (typeof v === 'string') root.style.setProperty('--' + k, v);
}
night.onchange = paint;

const on = {
  open,
  bytes({id, bytes, error}) { const w = waits.get(id); waits.delete(id); if (w) bytes ? w.ok(bytes) : w.no(new Error(error || 'not given')); },
  look({theme, colours, size, phone, language}) {
    const root = document.documentElement;
    if (language) root.lang = language;
    if (theme) worn.theme = theme;
    if (colours) worn.colours = colours;
    if (size) root.style.fontSize = size + 'px';
    paint();
    if (phone !== undefined) ui.phone(phone);
  },
  // The host found that the walls round this page don't stand, so it gives no file.
  unsealed: () => ui.failed(false),
  actions: ({actions}) => ui.host(actions),
  act({id}) { id === 'contents' ? ui.contents() : doc?.actions?.find(a => a.id === id && !a.off)?.run(); },
  async find({id, text, step = 0}) { const d = doc; if (d) { const r = await format.find(d, text, step); if (r && d === doc) say({t: 'found', id, ...r}); } },
  page: ({page}) => doc?.goPage?.(page),
  zoom: ({step, to}) => doc?.setZoom?.({step, to}),
  async save() { const d = doc; if (d?.save) { const {type, bytes} = await d.save(); d.saved = d.edits; say({t: 'saved', type, bytes}, [bytes]); } },
  // The host has it safe: only what is filled in after it is still to be saved.
  kept() { if (doc && doc.edits === doc.saved && doc.edited) { doc.edited = false; tell(); } },
  async print({here}) {
    if (here) {
      if (!doc?.paper) return; const p = Object.assign(document.createElement('div'), {id: 'paper'}); p.append(...await doc.paper());
      const old = () => { const o = document.getElementById('paper'); o?.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src)); o?.remove(); };
      old(); document.body.append(p); addEventListener('afterprint', old, {once: true}); say({t: 'printable', here: true}); return;
    }
    if (doc?.printable) { const {type, bytes} = await doc.printable(); say({t: 'printable', type, bytes}, [bytes]); } },
};

function start(to) {
  port = to;
  port.onmessage = ({data}) => { if (data && Object.hasOwn(on, data.t)) Promise.resolve(on[data.t](data)).catch(x => say({t: 'failed', why: String(x?.message || x)})); };
  say({t: 'ready', version: VERSION, endings, types: mimes});
}
// Where the host is a browser's engine, its channel is there from the start and takes a text or bytes alone: a message with bytes
// goes as two, the message with `bytes: true` and then the bytes.
function channel(host) {
  let head; const to = {
    postMessage({bytes, ...m}) { host.postMessage(JSON.stringify(bytes ? {...m, bytes: true} : m)); if (bytes) host.postMessage(bytes); },
  };
  host.onmessage = ({data}) => {
    if (typeof data !== 'string') { const m = head; head = null; if (m) to.onmessage({data: {...m, bytes: data}}); return; }
    const m = JSON.parse(data); if (m.bytes) head = m; else to.onmessage({data: m});
  };
  return to;
}
if (self.origin === 'null' && self.documentHost) start(channel(self.documentHost));
else if (self.origin === 'null') addEventListener('message', e => { if (!port && e.data === 'port' && e.ports[0]) start(e.ports[0]); });
else document.body.textContent = 'This page has to be shown sealed: see INTERFACE.md.';
