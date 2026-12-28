// The host's side of INTERFACE.md for a web page: it opens files in the viewer and holds the port's rules.
// Everything that comes through the port is taken as a hostile file's own words.
const MOST = 8 << 20;
export function dview({place, page, part, look, actions = [], on}) {
  let frame, port, file, waits = {}, spent = false, line = Promise.resolve(), timer;
  const send = (m, move = []) => port?.postMessage(m, move);
  // One thing for each real press, which the browser itself counts for the page round the frame. It counts the host's own
  // presses too, so those are spent at once: a press that opens a file is not the file's to use.
  const spend = () => { spent = true; clearInterval(timer); timer = setInterval(() => { if (!navigator.userActivation.isActive) { spent = false; clearInterval(timer); } }, 100); };
  const press = () => { if (spent || !navigator.userActivation.isActive) return false; spend(); return true; };
  for (const t of ['pointerdown', 'pointerup', 'keydown']) addEventListener(t, spend, true);
  const takes = {
    ready() { if (waits.ready) { delete waits.ready; look && send({t: 'look', ...look()}); send({t: 'actions', actions}); send({t: 'open', name: file.name, type: file.type, size: file.size}); } },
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
    link({address}) { const u = URL.canParse(address) && new URL(address); if (u && /^(https?|mailto):$/.test(u.protocol) && press()) on.link(u); },
    act({id}) { if (actions.some(a => a.id === id) && press()) on.act(id); },
    shown(m) { on.shown?.({...m, title: String(m.title ?? ''), edited: !!m.edited, open: !!m.open}); }, found(m) { on.found?.(m); }, failed(m) { on.failed?.(m); },
  };
  const ask = (t, answer) => new Promise(ok => { waits[answer] = ok; send({t}); });
  return {
    // A page and a port of its own for every file, so that no file's code meets the next.
    open(f) {
      spend(); port?.close(); frame?.remove(); file = f; waits = {ready: true};
      const c = new MessageChannel(); port = c.port1;
      const mine = port; port.onmessage = ({data}) => { if (port === mine && data && Object.hasOwn(takes, data.t)) takes[data.t](data); };
      frame = Object.assign(document.createElement('iframe'), {title: 'Document', src: page}); frame.setAttribute('sandbox', 'allow-scripts');
      frame.addEventListener('load', () => frame.contentWindow.postMessage('port', '*', [c.port2]), {once: true}); place.append(frame);
    },
    send, save: () => ask('save', 'saved'), print: () => ask('print', 'printable'), get port() { return port; },
  };
}
