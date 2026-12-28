// JSON as a tree that folds, or raw as it came. A file of megabytes stays quick: the tree is
// arrays from json-scan.js, and only the rows near the view are in the page.
import { scan } from './json-scan.js';
import { Finder, pattern, reveal, source, step, style, textOf } from './text.js';
import css from './json.css.js';

// How much of one long string a row shows; the rest is in Raw.
const shownChars = 10000;
const wide = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\u{1f300}-\u{1faff}]/gu;

export default {
  types: { endings: ['.json', '.geojson', '.webmanifest', '.map'], mimes: ['application/json', 'application/geo+json', 'application/manifest+json'] },

  async open(file, host) {
    const text = await textOf(file);
    const nodes = scan(text);
    const doc = { title: file.name, host, text, nodes, broken: nodes.error, raw: !!nodes.error, actions: [], contents: [] };
    if (!doc.broken) doc.tree = new Tree(doc);
    setActions(doc);
    return doc;
  },

  draw(doc, el) {
    style(css);
    doc.el = el;
    show(doc);
  },

  find(doc, words, by = 0) {
    return doc.raw ? doc.finder.find(words, by) : doc.tree.find(words, by);
  },

  close(doc) {
    doc.finder?.clear();
    doc.tree?.leave();
    doc.el?.replaceChildren();
  },
};

function setActions(doc) {
  const { raw, tree } = doc;
  const look = (to) => () => {
    if (doc.raw === to) return;
    doc.raw = to;
    show(doc);
    setActions(doc);
    doc.host.changed(doc);
  };
  doc.actions = doc.broken ? [] : [
    ...(raw ? [] : [
      { id: 'expand', title: 'Expand all', run: () => tree.foldAll(false) },
      { id: 'collapse', title: 'Collapse all', run: () => tree.foldAll(true) },
    ]),
    { id: 'tree', title: 'Tree', group: 'view', on: !raw, run: look(false) },
    { id: 'raw', title: 'Raw', group: 'view', on: raw, run: look(true) },
  ];
}

function show(doc) {
  doc.finder?.clear();
  doc.tree?.leave();
  doc.el.scrollTo(0, 0);
  if (!doc.raw) return doc.tree.draw(doc.el);
  const wrong = source(doc.el, doc.text, doc.broken?.line);
  if (doc.broken) {
    const note = document.createElement('p');
    note.className = 'json-wrong';
    note.setAttribute('role', 'status');
    note.textContent = `This isn’t valid JSON: ${wrongAt(doc)}.`;
    doc.el.prepend(note);
    reveal(doc.el, wrong);
  }
  doc.finder = new Finder(doc.el.querySelector('.text-source'), doc.el);
}

// wrongAt says what is wrong and where. What is missing where a line starts is missing before it.
function wrongAt({ text, broken: { at, line, column, why } }) {
  const words = why[0].toLowerCase() + why.slice(1);
  const starts = !text.slice(at - column + 1, at).trim();
  return words.endsWith('missing') && starts && line > 1 ? `${words} before line ${line}` : `line ${line}, ${words}`;
}

const items = (n) => (n === 1 ? '1 item' : `${n.toLocaleString('en')} items`);

class Tree {
  constructor(doc) {
    this.text = doc.text;
    this.s = doc.nodes;
    const { kind, parent } = this.s;
    // Two levels open, or all of a small file.
    this.shut = new Uint8Array(kind.length);
    if (kind.length >= 100) for (let n = 1; n < kind.length; n++) if (this.#holds(n) && parent[n] !== 0) this.shut[n] = 1;
    this.at = 0; // The row in hand,
    this.picked = false; // coloured once a press, a key or a find has picked it.
    this.words = '';
    this.found = [];
    this.n = 0;
  }

  #holds(n) {
    return this.s.kind[n] === '{' || this.s.kind[n] === '[';
  }

  // decoded is a string as it reads, in quotes and on one line; a number as the file has it.
  #decoded(from, to) {
    const t = this.text.slice(from, to);
    return t.includes('\\') ? JSON.stringify(JSON.parse(t)) : t;
  }

  #key(n) {
    const { key, keyTo, parent, index } = this.s;
    if (key[n] >= 0) return this.#decoded(key[n], keyTo[n]).slice(1, -1);
    return parent[n] < 0 ? '' : String(index[n]);
  }

  #value(n) {
    if (this.#holds(n)) return '';
    return this.#decoded(this.s.from[n], this.s.to[n]);
  }

  // The name of a folded object, when it has one: "name" and its string.
  #name(n) {
    const { kind, end } = this.s;
    if (kind[n] !== '{') return '';
    for (let i = n + 1, k = 0; i < end[n] && k < 50; i = end[i], k++) if (kind[i] === '"' && this.#key(i) === 'name') return this.#value(i);
    return '';
  }

  // before is how many characters wide a row is before its value. Long keys wrap with it.
  #before(n) {
    const { key, keyTo, parent, index } = this.s;
    if (parent[n] < 0) return 0;
    if (key[n] < 0) return String(index[n]).length + 3;
    const k = this.text.slice(key[n] + 1, keyTo[n] - 1);
    return Math.min(40, k.length + (k.match(wide) || []).length) + 3;
  }

  draw(el) {
    this.el = el;
    this.box = document.createElement('div');
    this.box.className = 'json';
    this.box.tabIndex = 0;
    this.box.setAttribute('role', 'tree');
    this.box.setAttribute('aria-label', 'JSON');
    this.part = document.createElement('div');
    this.part.className = 'json-part';
    this.part.setAttribute('role', 'presentation');
    this.box.append(this.part);
    el.replaceChildren(this.box);
    this.box.addEventListener('click', (e) => {
      const row = e.target.closest('.json-row');
      if (!row || !getSelection().isCollapsed) return;
      this.at = +row.dataset.n;
      this.picked = true;
      this.#holds(this.at) ? this.#fold(this.at, !this.shut[this.at]) : this.#rows();
    });
    this.box.addEventListener('keydown', (e) => this.#keyed(e));
    this.seen = () => this.#rows();
    el.addEventListener('scroll', this.seen, { passive: true });
    this.size = new ResizeObserver(() => this.#lay());
    this.size.observe(el);
    this.#lay();
  }

  leave() {
    this.el?.removeEventListener('scroll', this.seen);
    this.size?.disconnect();
    this.el = null;
  }

  // lay lists the rows that show, and where each starts, from how many characters fit.
  #lay() {
    if (!this.el) return;
    const { end, from, to } = this.s;
    const css = getComputedStyle(this.box);
    const px = (name) => parseFloat(css.getPropertyValue(name)) * parseFloat(getComputedStyle(document.documentElement).fontSize);
    const line = px('--json-line'), fold = px('--json-fold'), leaf = px('--json-leaf'), indent = px('--json-indent');
    const probe = document.createElement('span');
    probe.textContent = '0'.repeat(100);
    probe.style.cssText = 'position:absolute;visibility:hidden';
    this.box.append(probe);
    const char = probe.getBoundingClientRect().width / 100;
    probe.remove();
    const room = this.box.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - px('--json-mark');

    this.rows = [];
    this.tops = [];
    this.depth ||= this.#depths();
    let y = 0;
    for (let n = 0; n < end[0]; n = this.shut[n] ? end[n] : n + 1) {
      this.rows.push(n);
      this.tops.push(y);
      if (this.#holds(n)) {
        y += fold;
        continue;
      }
      let length = to[n] - from[n];
      if (length > 20) length += (this.text.slice(from[n], Math.min(to[n], from[n] + shownChars)).match(wide) || []).length;
      const fit = Math.max(8, Math.floor((room - this.depth[n] * indent) / char) - this.#before(n));
      y += leaf + (Math.ceil(Math.min(length, shownChars) / fit) - 1) * line;
    }
    this.box.style.setProperty('--tall', `${y}px`);
    this.#rows(true);
  }

  #depths() {
    const { parent } = this.s;
    const depth = new Uint32Array(parent.length);
    for (let n = 1; n < parent.length; n++) depth[n] = depth[parent[n]] + 1;
    return depth;
  }

  // rowAt is the last row that starts at or above y, or that is node n or holds it.
  #rowAt(list, y) {
    let lo = 0;
    let hi = list.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (list[mid] <= y) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  // rows puts those in view, and some either side, in the page.
  #rows(anew = true) {
    if (!this.el) return;
    const top = this.el.scrollTop - this.box.offsetTop;
    const tall = this.el.clientHeight || 800;
    const from = Math.max(0, this.#rowAt(this.tops, top - tall / 2));
    const to = Math.min(this.rows.length, this.#rowAt(this.tops, top + tall * 1.5) + 1);
    if (!anew && from === this.from && to === this.to) return;
    this.from = from;
    this.to = to;
    const like = pattern(this.words);
    const now = this.found[this.n - 1];
    const list = [];
    for (let i = from; i < to; i++) list.push(this.#row(this.rows[i], like, now));
    this.part.style.transform = `translateY(${this.tops[from] || 0}px)`;
    this.part.replaceChildren(...list);
    this.box.setAttribute('aria-activedescendant', `json-${this.at}`);
  }

  #row(n, like, now) {
    const { kind, parent, count, index } = this.s;
    const row = document.createElement('div');
    const holds = this.#holds(n);
    const shut = this.shut[n] === 1;
    row.className = `json-row${holds && count[n] ? ' json-folds' : ''}${n === this.at ? (this.picked ? ' json-at json-picked' : ' json-at') : ''}`;
    row.id = `json-${n}`;
    row.dataset.n = n;
    row.style.setProperty('--depth', this.depth[n]);
    row.style.setProperty('--before', this.#before(n));
    row.setAttribute('role', 'treeitem');
    row.setAttribute('aria-level', this.depth[n] + 1);
    row.setAttribute('aria-selected', this.picked && n === this.at);
    row.setAttribute('aria-posinset', index[n] + 1);
    row.setAttribute('aria-setsize', parent[n] < 0 ? 1 : count[parent[n]]);
    if (holds && count[n]) row.setAttribute('aria-expanded', !shut);
    const put = (kindOf, text, field) => {
      const span = document.createElement('span');
      span.className = kindOf;
      let last = 0;
      if (like && field) {
        for (const m of text.matchAll(like)) {
          const mark = document.createElement('mark');
          mark.textContent = m[0];
          if (n === now?.n && field === now.field && m.index === now.index) mark.className = 'json-now';
          span.append(text.slice(last, m.index), mark);
          last = m.index + m[0].length;
        }
      }
      span.append(text.slice(last));
      row.append(span);
      return span;
    };
    if (parent[n] >= 0) {
      put('json-key', this.#key(n), this.s.key[n] >= 0 && 'key');
      put('json-quiet', ' : ');
    }
    if (holds) {
      const [a, b] = kind[n] === '{' ? '{}' : '[]';
      put('json-quiet', count[n] ? `${a} ${items(count[n])} ${b}` : `${a} ${b}`);
      const name = shut && this.#name(n);
      if (name) put('json-quiet', `  ${name.slice(0, 80)}`);
    } else {
      const v = this.#value(n);
      put(kind[n] === '"' ? 'json-string' : 'json-other', v.slice(0, shownChars), 'value');
      if (v.length > shownChars) put('json-quiet', ` … ${(v.length - shownChars).toLocaleString('en')} more characters, in Raw`);
    }
    return row;
  }

  #fold(n, shut) {
    this.shut[n] = shut ? 1 : 0;
    this.#lay();
  }

  foldAll(shut) {
    for (let n = 1; n < this.shut.length; n++) if (this.#holds(n)) this.shut[n] = shut ? 1 : 0;
    this.shut[0] = 0;
    // The row in hand may be folded away now: what holds it is, instead.
    if (shut) while (this.depth[this.at] > 1) this.at = this.s.parent[this.at];
    this.#lay();
    this.#go(this.at);
  }

  // go makes n the row in hand, opens what is folded over it and scrolls to it.
  #go(n) {
    let opened = false;
    for (let p = this.s.parent[n]; p >= 0; p = this.s.parent[p]) if (this.shut[p]) {
      this.shut[p] = 0;
      opened = true;
    }
    this.at = n;
    if (opened) this.#lay();
    const i = this.#rowAt(this.rows, n);
    const top = this.tops[i] + this.box.offsetTop;
    if (top < this.el.scrollTop || top + 60 > this.el.scrollTop + this.el.clientHeight) this.el.scrollTop = top - this.el.clientHeight / 3;
    this.#rows();
  }

  #keyed(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const { parent, count } = this.s;
    const i = this.#rowAt(this.rows, this.at);
    const holds = this.#holds(this.at);
    const shut = this.shut[this.at] === 1;
    const to = {
      ArrowDown: () => this.#go(this.rows[Math.min(i + 1, this.rows.length - 1)]),
      ArrowUp: () => this.#go(this.rows[Math.max(i - 1, 0)]),
      ArrowRight: () => holds && (shut ? this.#fold(this.at, false) : count[this.at] && this.#go(this.at + 1)),
      ArrowLeft: () => (holds && !shut ? this.#fold(this.at, true) : this.#go(Math.max(0, parent[this.at]))),
      Home: () => this.#go(0),
      End: () => this.#go(this.rows.at(-1)),
      Enter: () => holds && this.#fold(this.at, !shut),
      ' ': () => holds && this.#fold(this.at, !shut),
    }[e.key];
    if (!to) return;
    e.preventDefault();
    this.picked = true;
    to();
  }

  find(words, by = 0) {
    if (words !== this.words || !by) {
      this.words = words;
      this.found = [];
      const like = pattern(words);
      if (like) {
        for (let n = 0; n < this.s.kind.length; n++) {
          if (this.s.key[n] >= 0) for (const m of this.#key(n).matchAll(like)) this.found.push({ n, field: 'key', index: m.index });
          if (!this.#holds(n)) for (const m of this.#value(n).slice(0, shownChars).matchAll(like)) this.found.push({ n, field: 'value', index: m.index });
        }
      }
      this.n = this.found.length ? 1 : 0;
    } else {
      this.n = step(this.n, by, this.found.length);
    }
    if (this.n) {
      this.picked = true;
      this.#go(this.found[this.n - 1].n);
    } else this.#rows();
    return { n: this.n, of: this.found.length };
  }
}
