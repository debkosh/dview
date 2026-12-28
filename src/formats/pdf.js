// PDF, by PDFium (vendor/pdfium) in a worker. Pages are drawn as they come near, and let go when far.
import workerSource from './pdf-worker.js?text';

const CSS = `.pdf{background:var(--round)}.pdf-pages{padding:16px 0 2px;width:max-content;min-width:100%}.pdf-page{position:relative;margin:0 auto 14px;background:#fff;box-shadow:0 1px 4px rgb(0 0 0/.2)}
.pdf-page canvas,.pdf-text,.pdf-marks{position:absolute;inset:0;width:100%;height:100%}.pdf-text{overflow:hidden;line-height:1;container-type:size}
.pdf-text span{position:absolute;color:transparent;white-space:pre;transform-origin:0 0;cursor:text;font-family:sans-serif}.pdf-text ::selection{background:rgb(14 116 233/.35)}
.pdf-text a{position:absolute;cursor:pointer}.pdf-fields{position:absolute;inset:0;container-type:size;pointer-events:none}.pdf-fields>*{position:absolute;margin:0;border:0;border-radius:2px;padding:0 2px;pointer-events:auto;background:rgb(14 165 233/.13);color:transparent;font-family:sans-serif;resize:none;appearance:none;color-scheme:light}
.pdf-fields>:hover{background:rgb(14 165 233/.2)}.pdf-fields>:focus{outline:2px solid #0ea5e9;outline-offset:0}.pdf-fields>.pdf-type:focus{background:#fff;color:#111}.pdf-fields option{color:#111;background:#fff}.pdf-marks{mix-blend-mode:multiply;pointer-events:none}.pdf-marks i{position:absolute;background:var(--mark)}.pdf-marks i.now{background:var(--mark-now)}
.phone .pdf-pages{padding-top:8px}.phone .pdf-page{margin-bottom:8px}`;
const PX = 96 / 72, MOST = 16e6;
const blob = s => URL.createObjectURL(new Blob([s], {type: 'text/javascript'}));

function engine() {
  const w = new Worker(blob(workerSource)), waits = new Map(); let n = 0;
  w.onmessage = ({data: {id, r, error}}) => { const p = waits.get(id); waits.delete(id); error ? p.no(new Error(error)) : p.ok(r); };
  w.onerror = e => { for (const p of waits.values()) p.no(new Error(e.message || 'PDFium stopped')); waits.clear(); };
  const ask = (what, m = {}, move = []) => new Promise((ok, no) => { waits.set(++n, {ok, no}); w.postMessage({...m, do: what, id: n}, move); });
  return {ask, end: () => w.terminate()};
}

export default {
  types: {endings: ['.pdf'], mimes: ['application/pdf', 'application/x-pdf']},

  async open(file, host) {
    const e = engine();
    try {
      const [wasm, js, bytes] = await Promise.all([host.part('pdfium.wasm'), host.part('pdfium.js'), file.read(0, file.size)]);
      await e.ask('init', {wasm, js: blob(js)}, [wasm]);
      await e.ask('load', {file: bytes.buffer}, [bytes.buffer]);
      let r = await e.ask('open'), wrong = false;
      while (r.error === 4) { r = await e.ask('open', {password: await host.password(wrong)}); wrong = true; }
      if (r.error || !r.pages) throw new Error('PDFium error ' + r.error);
      const doc = {e, host, file, title: r.title, pages: r.pages, page: 1, sizes: r.sizes, zoom: 1, at: -1, found: [], now: -1, form: r.form, edited: false};
      doc.contents = r.contents.map(c => ({...c, go: () => c.page && doc.goPage(c.page)}));
      doc.save = async () => ({type: 'application/pdf', bytes: doc.edited ? (await e.ask('save')).px : (await file.read(0, file.size)).buffer});
      doc.printable = doc.save;
      return doc;
    } catch (x) { e.end(); throw x; }
  },

  draw(doc, el) {
    const phone = {get matches() { return document.documentElement.classList.contains('phone'); }}, box = document.createElement('div'), style = document.createElement('style');
    style.textContent = CSS; box.className = 'pdf-pages'; el.className = 'pdf';
    const n = doc.pages, S = doc.sizes, sheets = Array.from({length: n}, () => Object.assign(document.createElement('div'), {className: 'pdf-page'}));
    box.append(...sheets); el.replaceChildren(style, box);
    const widest = Math.max(...Array.from({length: n}, (_, i) => S[2 * i])), state = sheets.map(() => ({}));
    const fit = () => (el.clientWidth - (phone.matches ? 16 : 32)) / (widest * PX);
    let mode = 'open', tops = [];
    const layout = () => {
      if (mode !== 'own') { doc.zoom = Math.max(.1, mode === 'open' && !phone.matches ? Math.min(1, fit()) : fit()); }
      sheets.forEach((s, i) => { s.style.width = S[2 * i] * PX * doc.zoom + 'px'; s.style.height = S[2 * i + 1] * PX * doc.zoom + 'px'; });
      tops = sheets.map(s => s.offsetTop);
    };
    const pageAt = y => { let a = 0, b = n - 1; while (a < b) { const m = (a + b + 1) >> 1; tops[m] <= y ? a = m : b = m - 1; } return a; };
    const keep = f => { const i = pageAt(el.scrollTop + 1), h = sheets[i].offsetHeight, at = (el.scrollTop - tops[i]) / h, x = (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth; f(); el.scrollTop = tops[i] + at * sheets[i].offsetHeight; el.scrollLeft = x * el.scrollWidth - el.clientWidth / 2; };

    let busy = false, ended = false;
    const want = () => {
      const a = pageAt(el.scrollTop), b = pageAt(el.scrollTop + el.clientHeight), mid = doc.page - 1, list = [mid];
      for (let i = a; i <= b; i++) if (i !== mid) list.push(i);
      if (b + 1 < n) list.push(b + 1); if (a > 0) list.push(a - 1);
      sheets.forEach((s, i) => { if ((i < a - 6 || i > b + 6) && s.firstChild) { s.replaceChildren(); state[i] = {}; } });
      return list;
    };
    const size = i => { const r = devicePixelRatio, w = S[2 * i] * PX * doc.zoom * r, h = S[2 * i + 1] * PX * doc.zoom * r, k = Math.min(1, Math.sqrt(MOST / (w * h))); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]; };
    async function work() {
      if (busy) return; busy = true;
      try {
        for (;;) {
          if (ended) return;
          const list = want(), i = list.find(i => state[i].w !== size(i)[0] && !state[i].bad), t = i === undefined ? list.find(i => !state[i].text && !state[i].bad) : undefined;
          if (i !== undefined) {
            const [w, h] = size(i);
            try {
              const {px} = await doc.e.ask('draw', {i, w, h}), c = document.createElement('canvas'); c.width = w; c.height = h;
              c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px), w, h), 0, 0); sheets[i].querySelector('canvas')?.remove(); sheets[i].prepend(c); state[i].w = w;
            } catch { state[i].bad = true; }
          } else if (t !== undefined) {
            try { words(t, await doc.e.ask('text', {i: t})); marks(t); if (doc.form) fields(t, await doc.e.ask('fields', {i: t})); } catch { state[t].bad = true; }
          } else return;
        }
      } finally { busy = false; }
    }
    const pen = document.createElement('canvas').getContext('2d');
    function words(i, {runs, links}) {
      const t = Object.assign(document.createElement('div'), {className: 'pdf-text'}), ratio = S[2 * i] / S[2 * i + 1]; let last;
      for (const [x, y, w, h, s] of runs) {
        if (!s || !h) continue;
        if (last !== undefined && Math.abs(y + h - last) > h / 2) t.append(document.createElement('br')); last = y + h;
        const p = document.createElement('span'); p.textContent = s; pen.font = '100px sans-serif'; const m = pen.measureText(s).width;
        p.style.cssText = `left:${x * 100}%;top:${y * 100}%;font-size:${h * 100}cqh;transform:scaleX(${m ? w * ratio * 100 / (m * h) : 1})`; t.append(p);
      }
      for (const l of links) {
        const a = document.createElement('a'), [x, y, w, h] = l.at; a.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`; a.tabIndex = 0; a.setAttribute('role', 'link');
        a.title = l.address || 'Page ' + l.page; a.onclick = () => l.page ? doc.goPage(l.page) : doc.host.link(l.address); a.onkeydown = e => { if (e.key === 'Enter') a.onclick(); }; t.append(a);
      }
      sheets[i].querySelector('.pdf-text')?.remove(); sheets[i].append(t); state[i].text = true;
    }
    // Real fields over the page's own: the browser's typing, keyboards and names, with PDFium holding the values.
    function fields(i, list) {
      sheets[i].querySelector('.pdf-fields')?.remove(); if (!list.length) return;
      const box = Object.assign(document.createElement('div'), {className: 'pdf-fields'}), H = S[2 * i + 1];
      const fill = async m => {
        await doc.e.ask('fill', {i, ...m}); doc.edited = true; for (const s of state) s.w = 0; doc.host.changed(doc); work();
        const now = await doc.e.ask('fields', {i}); now.forEach(f => { const e = box.querySelector(`[data-k="${f.k}"]`); if (e && e !== document.activeElement) put(e, f); });
      };
      const put = (e, f) => { if (f.kind === 'check' || f.kind === 'radio') e.setAttribute('aria-checked', f.on); else if (f.kind === 'text') e.value = e.was = f.value; else e.selectedIndex = f.options.findIndex(o => o.on); };
      for (const f of list) {
        const mark = f.kind === 'check' || f.kind === 'radio', e = document.createElement(mark ? 'button' : f.kind === 'text' ? f.lines ? 'textarea' : 'input' : 'select'), [x, y, w, h] = f.at;
        e.dataset.k = f.k; e.setAttribute('aria-label', f.title || f.name); if (f.needed) e.setAttribute('aria-required', 'true'); if (!mark) e.className = 'pdf-type'; if (f.secret) e.type = 'password';
        e.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%;font-size:${f.lines ? 1000 / H : Math.min(h * 65, 1200 / H)}cqh`;
        if (mark) { e.type = 'button'; e.setAttribute('role', f.kind === 'check' ? 'checkbox' : 'radio'); e.onclick = () => fill({k: f.k, press: true}); }
        else if (f.kind === 'text') { e.autocomplete = 'off'; e.onchange = () => fill({k: f.k, text: e.value}); }
        else { e.append(...f.options.map(o => Object.assign(document.createElement('option'), {textContent: o.title}))); if (f.kind === 'list') e.size = Math.max(2, f.options.length); e.onchange = () => fill({k: f.k, option: e.selectedIndex}); }
        if (f.locked) e.disabled = true; put(e, f); box.append(e);
      }
      sheets[i].append(box);
    }
    function marks(i) {
      sheets[i].querySelector('.pdf-marks')?.remove(); const mine = doc.found.filter(f => f.i === i); if (!mine.length) return;
      const m = Object.assign(document.createElement('div'), {className: 'pdf-marks'});
      for (const f of mine) for (const [x, y, w, h] of f.at) { const k = document.createElement('i'); if (doc.found[doc.now] === f) k.className = 'now'; k.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`; m.append(k); }
      sheets[i].append(m);
    }
    doc.marks = () => sheets.forEach((s, i) => { if (s.firstChild || s.querySelector('.pdf-marks')) marks(i); });
    doc.toMatch = f => { const y = tops[f.i] + f.at[0][1] * sheets[f.i].offsetHeight; if (y < el.scrollTop + 60 || y > el.scrollTop + el.clientHeight - 60) el.scrollTop = y - el.clientHeight / 3; };

    const scrolled = () => {
      const p = el.scrollTop + el.clientHeight >= el.scrollHeight - 2 && el.scrollTop > 0 ? n : pageAt(el.scrollTop + el.clientHeight / 3) + 1; let at = -1;
      doc.contents.forEach((c, k) => { if (c.page && c.page <= p) at = k; });
      if (p !== doc.page || at !== doc.at) { doc.page = p; doc.at = at; doc.host.changed(doc); } work();
    };
    el.addEventListener('scroll', scrolled, {passive: true});
    const sized = new ResizeObserver(() => { keep(layout); doc.host.changed(doc); work(); }); sized.observe(el);
    doc.goPage = p => { el.scrollTop = tops[Math.min(Math.max(p, 1), n) - 1] - (phone.matches ? 8 : 16); };
    doc.setZoom = ({step, to, fit: wide}) => {
      const steps = [.25, .33, .5, .67, .75, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
      keep(() => { if (step === 0) mode = wide ? 'fit' : 'open'; else { mode = 'own'; doc.zoom = Math.min(5, Math.max(.1, to || (step > 0 ? steps.find(s => s > doc.zoom + .005) || 5 : steps.findLast(s => s < doc.zoom - .005) || .25))); } layout(); });
      doc.host.changed(doc); work();
    };
    doc.stop = () => { ended = true; sized.disconnect(); el.removeEventListener('scroll', scrolled); };
    layout(); scrolled();
  },

  async find(doc, text, step) {
    if (text !== doc.what || !step) {
      doc.what = text; doc.found = []; doc.now = -1; const mine = doc.search = {};
      if (text) for (let k = 0, from = doc.page - 1; k < doc.pages; k++) {
        const i = (from + k) % doc.pages, got = (await doc.e.ask('find', {i, what: text}).catch(() => [])).filter(at => at.length).map(at => ({i, at}));
        if (doc.search !== mine) return null;
        doc.found.push(...got); if (doc.now < 0 && got.length) { doc.now = 0; doc.marks(); doc.toMatch(got[0]); }
      }
      const first = doc.found[0]; doc.found.sort((a, b) => a.i - b.i); doc.now = doc.found.indexOf(first);
    } else if (doc.found.length) { doc.now = (doc.now + step + doc.found.length) % doc.found.length; doc.toMatch(doc.found[doc.now]); }
    doc.marks(); return {n: doc.now + 1, of: doc.found.length};
  },

  close(doc) { doc.stop?.(); doc.search = {}; doc.e.end(); },
};
