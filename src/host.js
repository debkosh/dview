// The host's side of INTERFACE.md for a web page: it opens files in the viewer and holds the port's rules.
// Everything that comes through the port is taken as a hostile file's own words.
export function dview({place, page, part, look, actions = [], on}) {
  let frame, port, file, waits = {}, spent = false;
  const send = (m, move = []) => port?.postMessage(m, move);
  // One thing for each real press, which the browser itself counts for the page round the frame.
  const press = () => {
    if (spent || !navigator.userActivation.isActive) return false;
    spent = true; const t = setInterval(() => { if (!navigator.userActivation.isActive) { spent = false; clearInterval(t); } }, 100); return true;
  };
  const takes = {
    ready() { if (waits.ready) { delete waits.ready; look && send({t: 'look', ...look()}); send({t: 'actions', actions}); send({t: 'open', name: file.name, type: file.type, size: file.size}); } },
    async read({id, from, length}) { const p = port, bytes = await file.slice(from, from + length).arrayBuffer(); p.postMessage({t: 'bytes', id, bytes}, [bytes]); },
    async part({id, name}) { const p = port, bytes = await part(name).catch(() => null); p.postMessage(bytes ? {t: 'bytes', id, bytes} : {t: 'bytes', id, error: 'no such part'}, bytes ? [bytes] : []); },
    // Bytes the page made are taken only as the one answer to what was asked.
    saved(m) { waits.saved?.(m.bytes); delete waits.saved; },
    printable(m) { if (m.type === 'application/pdf') waits.printable?.(m.bytes); delete waits.printable; },
    // The address as the browser reads it, which is what is shown and what is opened.
    link({address}) { const u = URL.canParse(address) && new URL(address); if (u && /^(https?|mailto):$/.test(u.protocol) && press()) on.link(u); },
    act({id}) { if (actions.some(a => a.id === id) && press()) on.act(id); },
    shown(m) { on.shown?.(m); }, found(m) { on.found?.(m); }, failed(m) { on.failed?.(m); },
  };
  const ask = (t, answer) => new Promise(ok => { waits[answer] = ok; send({t}); });
  return {
    // A page and a port of its own for every file, so that no file's code meets the next.
    open(f) {
      port?.close(); frame?.remove(); file = f; waits = {ready: true};
      const c = new MessageChannel(); port = c.port1;
      const mine = port; port.onmessage = ({data}) => { if (port === mine && data && Object.hasOwn(takes, data.t)) takes[data.t](data); };
      frame = Object.assign(document.createElement('iframe'), {title: 'Document', src: page}); frame.setAttribute('sandbox', 'allow-scripts');
      frame.addEventListener('load', () => frame.contentWindow.postMessage('port', '*', [c.port2]), {once: true}); place.append(frame);
    },
    send, save: () => ask('save', 'saved'), print: () => ask('print', 'printable'), get port() { return port; },
  };
}
