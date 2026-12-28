// What the text formats share: reading a file as text, showing it as it came, and finding in
// what is shown.
import css from './text.css.js';

// style puts a format's rules in the page, once.
const styled = new Set();
export function style(rules) {
  if (styled.has(rules)) return;
  styled.add(rules);
  const el = document.createElement('style');
  el.textContent = rules;
  document.head.append(el);
}

// textOf reads the whole file: UTF-8, or UTF-16 if it says so at its start.
export async function textOf(file) {
  const bytes = new Uint8Array(await file.read(0, file.size));
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(wide).decode(bytes);
}

const linesInBlock = 200;
const longest = 8000;

// blocksOf cuts text into pieces of whole lines, and a very long line into pieces of its own, so
// the browser lays out only those near the view. wrong, a line from 1, gets a piece to itself.
export function blocksOf(text, wrong = 0) {
  const blocks = [];
  let held = [];
  let size = 0;
  const flush = () => {
    if (held.length) blocks.push({ text: held.join('\n'), lines: held.length });
    held = [];
    size = 0;
  };
  let n = 0;
  for (const line of text.split(/\r\n|\r|\n/)) {
    n++;
    if (n === wrong) {
      flush();
      blocks.push({ text: line, lines: 1, wrong: true });
      continue;
    }
    if (line.length > longest) {
      flush();
      for (let i = 0; i < line.length; i += longest) blocks.push({ text: line.slice(i, i + longest), lines: Math.ceil(longest / 100) });
      continue;
    }
    held.push(line);
    size += line.length;
    if (held.length === linesInBlock || size > longest) flush();
  }
  flush();
  return blocks;
}

// source draws text as it came. It returns the wrong line's element, or null.
export function source(el, text, wrong = 0) {
  style(css);
  const pre = document.createElement('div');
  pre.className = 'text-source';
  let bad = null;
  for (const b of blocksOf(text, wrong)) {
    const div = document.createElement('div');
    // A block's last line, when it is empty, shows only with a line end after it.
    div.textContent = b.text === '' || b.text.endsWith('\n') ? `${b.text}\n` : b.text;
    div.style.setProperty('--lines', b.lines);
    if (b.wrong) {
      div.className = 'text-wrong';
      bad = div;
    }
    pre.append(div);
  }
  el.replaceChildren(pre);
  return bad;
}

// pattern matches words as typed, whatever their case; null for none.
export function pattern(words) {
  return words ? new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu') : null;
}

// step is the match after or before n of, from 1, going round.
export const step = (n, by, of) => (of ? ((n - 1 + by + of) % of) + 1 : 0);

const breaks = new Set(['P', 'DIV', 'LI', 'TD', 'TH', 'TR', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'BR', 'HR', 'UL', 'OL', 'TABLE']);
// Matches marked at once, either side of the one in hand.
const near = 1000;

// Finder finds words in what el shows, across bold and links but not from one block to the
// next, and marks them without touching the page (CSS highlights "found" and "found-now").
export class Finder {
  constructor(el, scroller = el) {
    style(css);
    this.el = el;
    this.scroller = scroller;
    this.words = '';
    this.at = [];
    this.n = 0;
  }

  // The text of el in one string, and where each text node starts in it.
  #read() {
    this.nodes = [];
    this.starts = [];
    let all = '';
    const walk = document.createTreeWalker(this.el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (breaks.has(node.tagName)) all += '\n';
        continue;
      }
      this.nodes.push(node);
      this.starts.push(all.length);
      all += node.data;
    }
    return all;
  }

  #point(at) {
    let lo = 0;
    let hi = this.starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.starts[mid] <= at) lo = mid;
      else hi = mid - 1;
    }
    return [this.nodes[lo], Math.min(at - this.starts[lo], this.nodes[lo].length)];
  }

  #range([from, to]) {
    const r = document.createRange();
    r.setStart(...this.#point(from));
    const [node, at] = this.#point(to - 1);
    r.setEnd(node, at + 1);
    return r;
  }

  find(words, by = 0) {
    if (words !== this.words || !by) {
      this.words = words;
      this.at = [];
      const like = pattern(words);
      if (like) for (const m of this.#read().matchAll(like)) this.at.push([m.index, m.index + m[0].length]);
      this.n = this.at.length ? 1 : 0;
    } else {
      this.n = step(this.n, by, this.at.length);
    }
    this.#mark();
    return { n: this.n, of: this.at.length };
  }

  #mark() {
    CSS.highlights.delete('found');
    CSS.highlights.delete('found-now');
    if (!this.n) return;
    const from = Math.max(0, this.n - near);
    const some = this.at.slice(from, this.n + near).map((m) => this.#range(m));
    const now = some[this.n - 1 - from];
    const found = new Highlight(...some);
    const one = new Highlight(now);
    one.priority = 1;
    CSS.highlights.set('found', found);
    CSS.highlights.set('found-now', one);
    reveal(this.scroller, now);
  }

  clear() {
    this.words = '';
    this.at = [];
    this.n = 0;
    CSS.highlights.delete('found');
    CSS.highlights.delete('found-now');
  }
}

// reveal scrolls el so what (a range or an element) is in view, a third down if it wasn't.
export function reveal(el, what) {
  // Its block is laid out now, not once it is near the view: until then its size is a guess.
  const at = what.startContainer?.parentElement || what;
  at.closest?.('.text-source > div')?.style.setProperty('content-visibility', 'visible');
  const r = what.getBoundingClientRect();
  const view = el.getBoundingClientRect();
  if (r.top < view.top || r.bottom > view.bottom) el.scrollTop += r.top - view.top - view.height / 3;
}
