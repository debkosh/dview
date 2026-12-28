// What is round every document: the strip, the contents, a phone's page mark, the password field and the failure page.
const I = {
  contents: 'M3 4h12v10H3zM7 4v10', minus: 'M4 9h10', plus: 'M4 9h10M9 4v10', fit: 'M3 4v10M15 4v10M5.5 9h7M7.5 7l-2 2 2 2M10.5 7l2 2-2 2',
  download: 'M9 3v8M6 8l3 3 3-3M4 14.5h10', print: 'M5 7V3h8v4M5 12H3V7h12v5h-2M5 10h8v5H5z', open: 'M7 4H4v10h10v-3M10 4h4v4M14 4l-6 6',
  lock: 'M4.5 8h9v7h-9zM6.5 8V5.500a2.500 2.500 0 015 0V8', file: 'M5 2.500h5l3.500 3.500v9.500H5zM10 2.500V6h3.500', updown: 'M6 7l3-3 3 3M6 11l3 3 3-3',
};
const NS = 'http://www.w3.org/2000/svg';
export function icon(name) {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 18 18'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', I[name] || I.file); s.append(p); return s;
}
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (title, name, run) => { const b = make('button', {type: 'button', title, onclick: run}, icon(name)); b.setAttribute('aria-label', title); return b; };

export function frame({hostAct, changed, reload}) {
  const $ = id => document.getElementById(id), strip = $('strip'), side = $('contents'), el = $('doc'), note = $('note'), mark = $('mark'), shade = $('shade');
  let doc, hosts = [], open = false, sides, drawn = '';
  const small = matchMedia('(max-width:599px),(pointer:coarse)'), tight = matchMedia('(max-width:719px)'); let said = null, before;
  const phone = {get matches() { return said ?? small.matches; }}, over = () => phone.matches || tight.matches;
  const form = () => { document.documentElement.classList.toggle('phone', phone.matches); document.documentElement.classList.toggle('over', !phone.matches && tight.matches); };
  small.onchange = tight.onchange = () => { form(); if (doc) contents(open); }; form();

  function field() {
    const f = make('input', {className: 'pagefield', inputMode: 'numeric', value: doc.page, title: 'Page'});
    f.setAttribute('aria-label', 'Page'); f.style.setProperty('--digits', String(doc.pages).length);
    f.onfocus = () => f.select();
    f.onkeydown = e => {
      if (e.key === 'Enter') { const n = parseInt(f.value, 10); if (n) doc.goPage(Math.min(Math.max(n, 1), doc.pages)); f.blur(); if (over()) contents(false); }
      if (e.key === 'Escape') f.blur();
    };
    f.onblur = () => { f.value = doc?.page ?? ''; };
    return f;
  }
  function drawStrip() {
    const kids = [], acts = doc?.actions || [];
    if (doc?.contents?.length) { const b = button('Contents', 'contents', () => contents()); b.setAttribute('aria-pressed', open); kids.push(b); }
    if (doc?.pages) kids.push(...(kids.length ? [make('span', {className: 'rule'})] : []), field(), make('span', {textContent: 'of ' + doc.pages}));
    for (const a of acts) if (!a.group) kids.push(make('button', {type: 'button', className: 'word', textContent: a.title, disabled: !!a.off, onclick: () => a.run()}));
    kids.push(make('span', {className: 'gap'}));
    for (const g of new Set(acts.map(a => a.group).filter(Boolean))) {
      const box = make('span', {className: 'switch'});
      for (const a of acts) if (a.group === g) { const b = make('button', {type: 'button', textContent: a.title, disabled: !!a.off, onclick: () => a.run()}); b.setAttribute('aria-pressed', !!a.on); box.append(b); }
      kids.push(box);
    }
    if (doc?.setZoom) kids.push(button('Zoom out', 'minus', () => doc.setZoom({step: -1})), make('span', {className: 'zoom', textContent: Math.round(doc.zoom * 100) + '%'}),
      button('Zoom in', 'plus', () => doc.setZoom({step: 1})), button('Fit width', 'fit', () => doc.setZoom({step: 0, fit: true})));
    if (hosts.length) kids.push(make('span', {className: 'rule'}), ...hosts.map(a => Object.assign(button(a.title, a.icon, () => hostAct(a.id)), {disabled: a.id === 'print' && !doc?.printable})));
    strip.replaceChildren(...kids);
  }
  function drawSide() {
    if (sides !== doc?.contents) {
      sides = doc?.contents;
      const goto = make('div', {className: 'goto'});
      if (doc?.pages) goto.append(make('span', {textContent: 'Go to page'}), field(), 'of ' + doc.pages);
      goto.hidden = !doc?.pages; const least = Math.min(...(sides || []).map(c => c.level || 0));
      side.replaceChildren(make('div', {className: 'handle'}), goto, make('ol', {}, ...(sides || []).map(c => {
        const b = make('button', {type: 'button', title: c.title, onclick: () => { c.go(); if (over()) contents(false); }}, make('span', {textContent: c.title}));
        if (c.page) b.append(make('i', {textContent: c.page}));
        b.style.setProperty('--in', Math.min((c.level || 0) - least, 6)); return make('li', {}, b);
      })));
    }
    const now = side.querySelector('[aria-current]'), b = side.querySelectorAll('li button')[doc?.at];
    if (now !== b) { now?.removeAttribute('aria-current'); b?.setAttribute('aria-current', 'true'); if (open) b?.scrollIntoView({block: 'nearest'}); }
  }
  function contents(to = !open) {
    const was = open; open = to && !!(doc?.contents?.length || (phone.matches && doc?.pages)); side.hidden = !open; shade.hidden = !open || !over(); drawn = '';
    if (doc) show(doc);
    if (over() && open !== was) { if (open) { before = document.activeElement; (side.querySelector('[aria-current]') || side.querySelector('li button, input'))?.focus({preventScroll: true}); } else (before?.isConnected && before !== document.body ? before : strip.querySelector('[aria-label=Contents]') || el).focus({preventScroll: true}); }
    if (open !== was) changed(open);
  }
  // The sheet follows a finger on its handle, and closes when let go well down.
  let from = null;
  side.addEventListener('pointerdown', e => { if (phone.matches && e.target.className === 'handle') { from = e.clientY; e.target.setPointerCapture(e.pointerId); } });
  side.addEventListener('pointermove', e => { if (from !== null) side.style.transform = `translateY(${Math.max(0, e.clientY - from)}px)`; });
  for (const t of ['pointerup', 'pointercancel']) side.addEventListener(t, e => { if (from === null) return; const far = e.clientY - from > 60; from = null; side.style.transform = ''; if (far) contents(false); });
  shade.onclick = () => contents(false);
  addEventListener('keydown', e => { if (e.key === 'Escape' && open && over()) contents(false); });

  // The page mark: it comes with a scroll, goes after two seconds, and moves the document when dragged.
  let hide, held = null, moved;
  const flash = () => { if (!doc?.pages || doc.pages < 2) return; mark.classList.add('on'); clearTimeout(hide); if (held === null) hide = setTimeout(() => mark.classList.remove('on'), 2000); };
  const room = () => $('body').clientHeight - 48;
  const place = () => { mark.style.top = room() * el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight) + 'px'; };
  el.addEventListener('scroll', () => { place(); flash(); }, {passive: true});
  mark.onpointerdown = e => { held = e.clientY - mark.offsetTop; moved = false; mark.setPointerCapture(e.pointerId); flash(); };
  mark.onpointermove = e => { if (held === null) return; const y = Math.min(Math.max(e.clientY - held, 0), room()); if (Math.abs(y - mark.offsetTop) > 3) moved = true; if (moved) el.scrollTop = y / room() * (el.scrollHeight - el.clientHeight); };
  mark.onpointerup = mark.onpointercancel = e => { const press = held !== null && !moved && e.type === 'pointerup'; held = null; flash(); if (press) contents(true); };

  function show(d) {
    doc = d;
    const now = JSON.stringify([d.pages, !!d.setZoom, d.zoom, open, d.contents?.length, (d.actions || []).map(a => [a.id, a.title, a.on, a.off]), hosts.map(a => a.id)]);
    if (now !== drawn) { drawn = now; drawStrip(); }
    for (const f of document.querySelectorAll('.pagefield')) if (f !== document.activeElement) f.value = d.page;
    if (d.pages) mark.replaceChildren(`${d.page} / ${d.pages}`, icon('updown'));
    drawSide();
  }
  function say(name, title, ...kids) { note.replaceChildren(make('div', {}, icon(name), make('h1', {textContent: title}), ...kids)); note.hidden = false; }
  return {
    show, contents,
    host(a) { hosts = (a || []).slice(0, 6); drawn = ''; doc ? show(doc) : drawStrip(); },
    phone(on) { said = on; form(); drawn = ''; if (doc) show(doc); },
    clear() { doc = null; drawn = ''; sides = null; open = false; side.hidden = shade.hidden = note.hidden = true; mark.classList.remove('on'); el.replaceChildren(); el.scrollTop = 0; el.removeAttribute('class'); drawStrip(); return el; },
    failed(pdf) {
      say('file', pdf ? "This PDF can't be shown" : "This document can't be shown", make('p', {textContent: 'The file is damaged, or only part of it arrived.'}));
      note.firstChild.append(make('button', {type: 'button', className: 'main', textContent: 'Reload', onclick: reload}));
      if (hosts.some(a => a.id === 'open')) note.firstChild.append(make('button', {type: 'button', textContent: 'Open in another app', onclick: () => hostAct('open')}));
    },
    password(wrong) {
      return new Promise(ok => {
        const f = make('input', {type: 'password', autocomplete: 'off'}); f.setAttribute('aria-label', 'Password');
        const bad = make('p', {className: 'bad', textContent: wrong ? "That password doesn't open it." : ''}); bad.setAttribute('role', 'alert');
        const go = () => { if (f.value) { note.hidden = true; ok(f.value); } };
        f.onkeydown = e => { if (e.key === 'Enter') go(); };
        say('lock', 'This PDF needs a password', f, bad, make('button', {type: 'button', className: 'main', textContent: 'Open', onclick: go})); f.focus();
      });
    },
  };
}
