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

const on = {
  open,
  bytes({id, bytes, error}) { const w = waits.get(id); waits.delete(id); if (w) bytes ? w.ok(bytes) : w.no(new Error(error || 'not given')); },
  look({theme, colours = {}, size, phone, language}) {
    const root = document.documentElement;
    if (language) root.lang = language;
    if (theme) root.dataset.theme = theme;
    if (size) root.style.fontSize = size + 'px';
    for (const [k, v] of Object.entries(colours)) root.style.setProperty('--' + k, v);
    if (phone !== undefined) ui.phone(phone);
  },
  actions: ({actions}) => ui.host(actions),
  act({id}) { id === 'contents' ? ui.contents() : doc?.actions?.find(a => a.id === id && !a.off)?.run(); },
  async find({text, step = 0}) { const d = doc; if (d) { const r = await format.find(d, text, step); if (r && d === doc) say({t: 'found', ...r}); } },
  page: ({page}) => doc?.goPage?.(page),
  zoom: ({step, to}) => doc?.setZoom?.({step, to}),
  async save() { if (doc?.save) { const {type, bytes} = await doc.save(); say({t: 'saved', type, bytes}, [bytes]); } },
  async print() { if (doc?.printable) { const {type, bytes} = await doc.printable(); say({t: 'printable', type, bytes}, [bytes]); } },
};

function start(e) {
  if (port || e.data !== 'port' || !e.ports[0]) return;
  port = e.ports[0];
  port.onmessage = ({data}) => { if (data && Object.hasOwn(on, data.t)) Promise.resolve(on[data.t](data)).catch(x => say({t: 'failed', why: String(x?.message || x)})); };
  say({t: 'ready', version: VERSION, endings, types: mimes});
}
if (self.origin === 'null') addEventListener('message', start);
else document.body.textContent = 'This page has to be shown sealed: see INTERFACE.md.';
