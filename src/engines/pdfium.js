// The one file that knows which PDF engine this is: PDFium, in a worker. README.md lists the calls another would answer.
import source from './pdfium-worker.js?text';

const blob = s => URL.createObjectURL(new Blob([s], {type: 'text/javascript'}));

// Longer than this and it isn't coming: the file has it going round for ever.
const PATIENCE = 20000;

// broke(why) is called once if the engine dies or hangs; it answers nothing after that.
export async function start(part, broke) {
  const w = new Worker(blob(source)), waits = new Map(); let n = 0, timer, dead;
  const die = why => { if (dead) return; dead = new Error(why); clearTimeout(timer); w.terminate(); for (const p of waits.values()) p.no(dead); waits.clear(); broke(dead); };
  // The worker takes calls in turn, so the clock runs for the one at the front.
  const clock = () => { clearTimeout(timer); if (waits.size) timer = setTimeout(die, PATIENCE, 'the PDF engine hung'); };
  w.onmessage = ({data: {id, r, error, fatal}}) => { if (fatal) return die(error); const p = waits.get(id); waits.delete(id); clock(); error ? p.no(new Error(error)) : p.ok(r); };
  w.onerror = e => die(e.message || 'the PDF engine stopped');
  const ask = (what, m = {}, move = []) => new Promise((ok, no) => { if (dead) return no(dead); waits.set(++n, {ok, no}); if (waits.size === 1) clock(); w.postMessage({...m, do: what, id: n}, move); });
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
    end: () => { dead = new Error('closed'); clearTimeout(timer); w.terminate(); },
  };
}
