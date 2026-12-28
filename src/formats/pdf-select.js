// Selecting with a mouse. The browser's own way goes by the order of the page's elements, so a drag that starts or ends in
// blank space takes lines it never crossed. Here a drag takes the text between its two points, and nothing else.
const near = (r, x) => Math.max(r.left - x, x - r.right, 0);
const row = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2;

// A page's runs in the file's own order, in blocks: a block ends where the next run is neither beside the last nor under it.
function read(layer) {
  const all = []; let block = 0, p;
  for (const s of layer.querySelectorAll('span')) {
    const r = s.getBoundingClientRect(); if (!s.firstChild || !r.width) continue;
    if (p && !row(p, r) && (r.top < p.top || r.left > p.right || r.right < p.left)) block++;
    all.push({t: s.firstChild, r, block, n: all.length}); p = r;
  }
  return all;
}
// The letter whose middle x has passed.
function letter({t, r}, x) {
  const g = document.createRange(), right = k => { if (!k) return r.left; g.setStart(t, 0); g.setEnd(t, k); return g.getBoundingClientRect().right; };
  let a = 0, b = t.length; while (a < b) { const m = (a + b + 1) >> 1; (right(m - 1) + right(m)) / 2 <= x ? a = m : b = m - 1; } return a;
}
// A point as two places in the text, which differ only between lines: the end of what is above it, and the start of what is below.
function places(all, x, y, home) {
  if (!all.length) return null;
  const hit = all.find(a => a.r.top <= y && y <= a.r.bottom && !near(a.r, x)); if (hit) { const k = [hit.n, letter(hit, x)]; return {up: k, down: k, block: hit.block}; }
  // Each block's lines beside, over and under the point. The block nearest sideways has it, then nearest in height.
  const blocks = [...new Set(all.map(a => a.block))].map(block => {
    const own = all.filter(a => a.block === block), on = own.filter(a => a.r.top <= y && y <= a.r.bottom);
    const over = own.filter(a => a.r.bottom < y).reduce((p, a) => !p || a.r.bottom > p.r.bottom ? a : p, null), under = own.filter(a => a.r.top > y).reduce((p, a) => !p || a.r.top < p.r.top ? a : p, null);
    const by = on.length ? on : [over, under].filter(Boolean), up = own.filter(a => over && row(a.r, over.r)).at(-1), down = own.find(a => under && row(a.r, under.r));
    const left = Math.min(...own.map(a => a.r.left)), right = Math.max(...own.map(a => a.r.right));
    return {block, on, up, down, left, right, dx: on.length ? near({left, right}, x) : Math.min(...by.map(a => near(a.r, x))), dy: on.length ? 0 : Math.min(over ? y - over.r.bottom : 1e9, under ? under.r.top - y : 1e9)};
  });
  let b = blocks.reduce((p, a) => a.dx < p.dx || (a.dx === p.dx && a.dy < p.dy) ? a : p);
  // Between two columns, the one the drag began in keeps it.
  const h = blocks.find(a => a.block === home);
  if (h && h !== b && b.dx && (h.right <= x ? x <= b.left : x <= h.left && b.right <= x)) b = h;
  if (b.on.length) { const a = b.on.reduce((p, a) => near(a.r, x) < near(p.r, x) ? a : p), k = [a.n, x > a.r.right ? a.t.length : 0]; return {up: k, down: k, block: b.block}; }
  const up = b.up ? [b.up.n, b.up.t.length] : [b.down.n, 0], down = b.down ? [b.down.n, 0] : [b.up.n, b.up.t.length];
  return {up, down, block: b.block};
}

// layerAt(y) gives the page at a height in the window, and its text layer.
export function selecting(el, layerAt) {
  let from = null, last, timer;
  const at = () => ({x: last.clientX, y: last.clientY + el.scrollTop});
  function extend() {
    const to = at(), top = el.scrollTop, a = layerAt(from.y - top), b = layerAt(to.y - top); if (!a.layer || !b.layer) return;
    const A = read(a.layer), B = a.i === b.i ? A : read(b.layer), p = places(A, from.x, from.y - top), q = p && places(B, to.x, to.y - top, a.i === b.i ? p.block : undefined); if (!q) return;
    const less = (m, i, n, k) => (i - k || m[0] - n[0] || m[1] - n[1]) < 0, forth = less(p.down, a.i, q.down, b.i);
    const m = forth ? p.down : p.up, n = forth ? q.up : q.down, s = getSelection();
    // Two points in one gap have nothing between them.
    (forth ? less(m, a.i, n, b.i) : less(n, b.i, m, a.i)) ? s.setBaseAndExtent(A[m[0]].t, m[1], B[n[0]].t, n[1]) : s.removeAllRanges();
  }
  function roll() {
    const r = el.getBoundingClientRect(), by = last.clientY < r.top + 8 ? last.clientY - r.top - 8 : last.clientY > r.bottom - 8 ? last.clientY - r.bottom + 8 : 0;
    if (by) { el.scrollTop += by / 2; extend(); }
    timer = requestAnimationFrame(roll);
  }
  const stop = () => { from = null; cancelAnimationFrame(timer); };
  const on = {
    // A second or third press takes a word or a line, and Shift extends: those stay the browser's.
    mousedown(e) {
      const box = el.getBoundingClientRect();
      if (e.button || e.detail > 1 || e.shiftKey || e.target.closest('a, .pdf-fields > *') || e.clientX >= box.left + el.clientWidth || e.clientY >= box.top + el.clientHeight) return;
      e.preventDefault(); el.focus({preventScroll: true}); getSelection().removeAllRanges(); last = e; from = at(); timer = requestAnimationFrame(roll);
    },
    mousemove(e) { if (from) { if (!(e.buttons & 1)) return stop(); last = e; extend(); } },
    mouseup: stop,
  };
  el.addEventListener('mousedown', on.mousedown); addEventListener('mousemove', on.mousemove); addEventListener('mouseup', on.mouseup);
  return () => { stop(); el.removeEventListener('mousedown', on.mousedown); removeEventListener('mousemove', on.mousemove); removeEventListener('mouseup', on.mouseup); };
}
