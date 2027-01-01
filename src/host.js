// The host's side of INTERFACE.md for a web page: it opens files in the viewer and holds the port's rules.
// Everything that comes through the port is taken as a hostile file's own words.
const MOST = 8 << 20, PARTS = ['pdfium.wasm', 'pdfium.js'];

// Shows documents in the element `place`. All else may be left out: `files` is the folder with the viewer's own files, beside this
// one unless said; `look` gives the look message's fields; `actions` are buttons of yours; `on` hears of what happens. A link asks
// before it opens, unless `on.link` does something else with it.
export function dview({place, files = new URL('.', import.meta.url), look = () => ({theme: 'system'}), actions = [], on = {}}) {
  const at = name => new URL(name, new URL(files, document.baseURI)).href;
  const part = async name => { if (!PARTS.includes(name)) throw 0; const r = await fetch(at(name)); if (!r.ok) throw 0; return r.arrayBuffer(); };
  const link = on.link || (u => { if (confirm(`Open this address${u.host ? ' at ' + u.host : ''}?\n\n${u.href}`)) open(u.href, '_blank', 'noopener,noreferrer'); });
  let frame, port, file, waits = {}, spent = false, line = Promise.resolve(), timer;
  const send = (m, move = []) => port?.postMessage(m, move);
  // One thing for each real press, which the browser itself counts for the page round the frame. It counts the host's own
  // presses too, so those are spent at once: a press that opens a file is not the file's to use.
  const spend = () => { spent = true; clearInterval(timer); timer = setInterval(() => { if (!navigator.userActivation.isActive) { spent = false; clearInterval(timer); } }, 100); };
  const press = () => { if (spent || !navigator.userActivation.isActive) return false; spend(); return true; };
  for (const t of ['pointerdown', 'pointerup', 'keydown']) addEventListener(t, spend, true);
  const takes = {
    ready() { if (waits.ready) { delete waits.ready; send({t: 'look', ...look()}); send({t: 'actions', actions}); send({t: 'open', name: file.name, type: file.type, size: file.size}); } },
    // One at a time, and a piece at most, however many are asked for.
    read({id, from, length}) {
      if (![id, from, length].every(n => Number.isSafeInteger(n) && n >= 0) || length > MOST) return;
      const p = port, f = file; line = line.then(async () => { if (p !== port) return; const bytes = await f.slice(from, from + length).arrayBuffer(); p.postMessage({t: 'bytes', id, bytes}, [bytes]); }).catch(() => {});
    },
    async part({id, name}) { if (!Number.isSafeInteger(id) || typeof name !== 'string') return; const p = port, bytes = await part(name).catch(() => null); p.postMessage(bytes ? {t: 'bytes', id, bytes} : {t: 'bytes', id, error: 'no such part'}, bytes ? [bytes] : []); },
    // Bytes the page made are taken only as the one answer to what was asked.
    saved(m) { if (m.bytes instanceof ArrayBuffer) waits.saved?.(m.bytes); delete waits.saved; },
    printable(m) { if (m.type === 'application/pdf' && m.bytes instanceof ArrayBuffer) waits.printable?.(m.bytes); delete waits.printable; },
    // The address as the browser reads it, which is what is shown and what is opened.
    link({address}) { const u = URL.canParse(address) && new URL(address); if (u && /^(https?|mailto):$/.test(u.protocol) && press()) link(u); },
    act({id}) { if (actions.some(a => a.id === id) && press()) on.act?.(id); },
    shown(m) { on.shown?.({...m, title: file.name, edited: !!m.edited, open: !!m.open}); }, found(m) { on.found?.(m); }, failed(m) { on.failed?.(m); },
  };
  const ask = (t, answer) => new Promise(ok => { waits[answer] = ok; send({t}); });
  return {
    // A page and a port of its own for every file, so that no file's code meets the next.
    open(f) {
      spend(); port?.close(); frame?.remove(); file = f; waits = {ready: true};
      const c = new MessageChannel(); port = c.port1;
      const mine = port; port.onmessage = ({data}) => { if (port === mine && data && Object.hasOwn(takes, data.t)) takes[data.t](data); };
      frame = Object.assign(document.createElement('iframe'), {title: 'Document', src: at('viewer.html')}); frame.setAttribute('sandbox', 'allow-scripts');
      frame.style.cssText = 'display:block;width:100%;height:100%;border:0';
      frame.addEventListener('load', () => frame.contentWindow.postMessage('port', '*', [c.port2]), {once: true}); place.append(frame);
    },
    // Takes the file away, and with it the page that held it.
    close() { port?.close(); frame?.remove(); port = frame = file = null; waits = {}; },
    // The file with what was filled in; say kept() once it is stored, or the viewer goes on calling it edited.
    send, save: () => ask('save', 'saved'), kept: () => send({t: 'kept'}), print: () => ask('print', 'printable'), get port() { return port; },
  };
}

// A file from an address, as open() takes it. A site has to allow other sites to read its files (CORS): one that doesn't, and one
// that can't be reached, look the same from here, and both throw with `unreadable`. One that answers with an error throws its `status`.
export async function fromAddress(address) {
  const u = new URL(address, document.baseURI), name = decodeURIComponent(u.pathname.split('/').pop().replace(/%(?![0-9a-f]{2})/gi, '%25')) || u.host;
  if (!/^https?:$/.test(u.protocol)) throw Object.assign(new Error('Not a web address'), {address: true});
  const r = await fetch(u, {credentials: 'omit', referrerPolicy: 'no-referrer'}).catch(() => { throw Object.assign(new Error('The file can\'t be read from there'), {unreadable: true}); });
  if (!r.ok) throw Object.assign(new Error('The site answered ' + r.status), {status: r.status});
  return new File([await r.blob()], name, {type: r.headers.get('content-type') || ''});
}
