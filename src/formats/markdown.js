// Markdown, rendered or as its source. HTML in the file shows as text, nothing runs, no picture
// comes from the web, and a link goes to the host.
import MarkdownIt from 'markdown-it';
import { Finder, source, style, textOf } from './text.js';
import css from './markdown.css.js';

const md = new MarkdownIt({ html: false, linkify: true });

// A picture in the file itself shows; for any other its words do, in a quiet box.
const drawn = md.renderer.rules.image;
md.renderer.rules.image = (tokens, i, options, env, self) => {
  const from = tokens[i].attrGet('src') || '';
  if (from.startsWith('data:')) return drawn(tokens, i, options, env, self);
  const words = self.renderInlineAsText(tokens[i].children, options, env) || 'Picture';
  return `<span class="md-no-picture" title="${md.utils.escapeHtml(from)}">${md.utils.escapeHtml(words)}</span>`;
};

// "[ ]" and "[x]" at the start of a list's item are boxes, as on GitHub.
md.core.ruler.after('inline', 'boxes', ({ tokens }) => {
  for (let i = 2; i < tokens.length; i++) {
    if (tokens[i].type !== 'inline' || tokens[i - 2].type !== 'list_item_open') continue;
    const first = tokens[i].children[0];
    const box = first?.type === 'text' && /^\[([ xX])\] /.exec(first.content);
    if (!box) continue;
    first.content = `${box[1] === ' ' ? '☐' : '☑'} ${first.content.slice(4)}`;
    tokens[i - 2].attrJoin('class', 'md-box');
  }
});

// render is the file's HTML. What some tools put first, between two "---", shows as code.
export function render(text) {
  const front = /^---\r?\n([\s\S]*?\n)---\r?\n/.exec(text);
  const head = front ? `<pre><code>${md.utils.escapeHtml(front[1])}</code></pre>\n` : '';
  return head + md.render(front ? text.slice(front[0].length) : text);
}

// slug is the name a heading's links have on GitHub.
export const slug = (title) => title.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, '').replaceAll(' ', '-');

export default {
  types: { endings: ['.md', '.markdown', '.mdown', '.mkd'], mimes: ['text/markdown', 'text/x-markdown'] },

  async open(file, host) {
    const doc = { title: file.name, host, text: await textOf(file), raw: false, contents: [], at: 0 };
    setActions(doc);
    return doc;
  },

  draw(doc, el) {
    style(css);
    doc.el = el;
    doc.seen = () => inView(doc);
    el.addEventListener('scroll', doc.seen, { passive: true });
    show(doc);
  },

  find(doc, words, by = 0) {
    return doc.finder.find(words, by);
  },

  close(doc) {
    doc.finder?.clear();
    doc.el?.removeEventListener('scroll', doc.seen);
    doc.el?.replaceChildren();
  },
};

function setActions(doc) {
  const look = (raw) => () => {
    if (doc.raw === raw) return;
    doc.raw = raw;
    show(doc);
    setActions(doc);
    doc.host.changed(doc);
  };
  doc.actions = [
    { id: 'rendered', title: 'Rendered', group: 'view', on: !doc.raw, run: look(false) },
    { id: 'source', title: 'Source', group: 'view', on: doc.raw, run: look(true) },
  ];
}

function show(doc) {
  const { el } = doc;
  doc.finder?.clear();
  doc.contents = [];
  doc.at = 0;
  el.scrollTo(0, 0);
  if (doc.raw) {
    source(el, doc.text);
    doc.finder = new Finder(el);
    return;
  }
  const page = document.createElement('article');
  page.className = 'md-page';
  page.innerHTML = render(doc.text);
  for (const t of page.querySelectorAll('table')) {
    const box = document.createElement('div');
    box.className = 'md-wide';
    t.replaceWith(box);
    box.append(t);
  }
  // A wide block scrolls inside itself, by the keys too.
  for (const b of page.querySelectorAll('pre, .md-wide')) b.tabIndex = 0;
  const names = new Map();
  for (const h of page.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    const name = slug(h.textContent);
    const again = names.get(name) || 0;
    names.set(name, again + 1);
    h.dataset.name = again ? `${name}-${again}` : name;
    doc.contents.push({ title: h.textContent, level: +h.tagName[1], el: h, go: () => h.scrollIntoView() });
  }
  if (doc.contents.length < 2) doc.contents = [];
  page.addEventListener('click', (e) => pressed(doc, e));
  page.addEventListener('auxclick', (e) => pressed(doc, e));
  el.replaceChildren(page);
  doc.finder = new Finder(page, el);
}

// A link in the page scrolls; any other is the host's to open.
function pressed(doc, e) {
  const link = e.target.closest('a[href]');
  if (!link) return;
  e.preventDefault();
  if (e.type === 'auxclick' && e.button !== 1) return;
  const to = link.getAttribute('href');
  if (!to.startsWith('#')) return doc.host.link(to);
  let name = to.slice(1);
  try { name = decodeURIComponent(name); } catch {}
  for (const h of doc.el.querySelectorAll('[data-name]')) if (h.dataset.name === name.toLowerCase()) return h.scrollIntoView();
}

// at is the heading over what is being read.
function inView(doc) {
  if (!doc.contents.length) return;
  const top = doc.el.getBoundingClientRect().top + 40;
  let at = 0;
  let to = doc.contents.length - 1;
  while (at < to) {
    const mid = (at + to + 1) >> 1;
    if (doc.contents[mid].el.getBoundingClientRect().top <= top) at = mid;
    else to = mid - 1;
  }
  // At the foot, the last headings can't reach the top.
  if (doc.el.scrollTop > 0 && doc.el.scrollTop + doc.el.clientHeight >= doc.el.scrollHeight - 1) at = doc.contents.length - 1;
  if (at === doc.at) return;
  doc.at = at;
  doc.host.changed(doc);
}
