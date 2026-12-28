// The one file that knows which PDF engine this is: PDFium, in a worker. README.md lists the calls another would answer.
import source from './pdfium-worker.js?text';

const blob = s => URL.createObjectURL(new Blob([s], {type: 'text/javascript'}));

export async function start(part) {
  const w = new Worker(blob(source)), waits = new Map(); let n = 0;
  w.onmessage = ({data: {id, r, error}}) => { const p = waits.get(id); waits.delete(id); error ? p.no(new Error(error)) : p.ok(r); };
  w.onerror = e => { for (const p of waits.values()) p.no(new Error(e.message || 'the PDF engine stopped')); waits.clear(); };
  const ask = (what, m = {}, move = []) => new Promise((ok, no) => { waits.set(++n, {ok, no}); w.postMessage({...m, do: what, id: n}, move); });
  const [wasm, js] = await Promise.all([part('pdfium.wasm'), part('pdfium.js')]);
  await ask('init', {wasm, js: blob(js)}, [wasm]);
  return {
    load: bytes => ask('load', {file: bytes.buffer}, [bytes.buffer]),
    open: password => ask('open', {password}),
    draw: async (i, w, h) => (await ask('draw', {i, w, h})).px,
    text: i => ask('text', {i}),
    find: (i, what) => ask('find', {i, what}),
    fields: i => ask('fields', {i}),
    fill: (i, k, value) => ask('fill', {i, k, ...value}),
    save: async () => (await ask('save')).px,
    end: () => w.terminate(),
  };
}
