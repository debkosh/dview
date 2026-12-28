// Selecting with a mouse. The browser's own way goes by the order of the page's elements, so a drag that starts or ends in
// blank space takes lines it never crossed. Here a drag takes the text between its two points, and nothing else.
const near = (r, x) => Math.max(r.left - x, x - r.right, 0);

// The place in the text for a point; down says whether the other end lies below it.
function caret(layer, x, y, down) {
  const all = [...layer.querySelectorAll('span')].map(s => ({s, r: s.getBoundingClientRect()})).filter(a => a.s.firstChild && a.r.width);
  if (!all.length) return null;
  const on = all.filter(a => a.r.top <= y && y <= a.r.bottom).sort((a, b) => near(a.r, x) - near(b.r, x))[0];
  if (on) {
    // The letter whose middle the point has passed.
    const t = on.s.firstChild, g = document.createRange(); let a = 0, b = t.length; g.setStart(t, 0);
    while (a < b) { const m = (a + b + 1) >> 1; g.setEnd(t, m); const right = g.getBoundingClientRect().right; g.setEnd(t, m - 1); const left = m > 1 ? g.getBoundingClientRect().right : on.r.left; (left + right) / 2 <= x ? a = m : b = m - 1; }
    return [t, a];
  }
  // Between lines: the start of the next line below, or the end of the last one above.
  const side = all.filter(a => down ? a.r.top > y : a.r.bottom < y), under = side.filter(a => !near(a.r, x)), list = under.length ? under : side;
  if (!list.length) { const e = down ? all.at(-1) : all[0]; return [e.s.firstChild, down ? e.s.firstChild.length : 0]; }
  let pick = list.reduce((p, a) => (down ? a.r.top < p.r.top : a.r.bottom > p.r.bottom) ? a : p);
  for (let more = true; more;) {
    const p = pick, next = all.find(a => a !== p && Math.min(a.r.bottom, p.r.bottom) - Math.max(a.r.top, p.r.top) > p.r.height / 2 &&
      (down ? a.r.left < p.r.left && p.r.left - a.r.right < 2 * p.r.height : a.r.right > p.r.right && a.r.left - p.r.right < 2 * p.r.height));
    if ((more = !!next)) pick = next;
  }
  return [pick.s.firstChild, down ? 0 : pick.s.firstChild.length];
}

// layerAt(y) gives the text layer of the page at a height in the window.
export function selecting(el, layerAt) {
  let from = null, last, timer;
  const at = () => ({x: last.clientX, y: last.clientY + el.scrollTop});
  function extend() {
    const to = at(), top = el.scrollTop, down = from.y < to.y || (from.y === to.y && from.x < to.x);
    const a = layerAt(from.y - top), b = layerAt(to.y - top), p = a && caret(a, from.x, from.y - top, down), q = b && caret(b, to.x, to.y - top, !down);
    if (!p || !q) return;
    const g = document.createRange(); g.setStart(...(down ? p : q)); g.setEnd(...(down ? q : p));
    // Two points in one gap cross over each other: there is nothing between them.
    const s = getSelection(), order = p[0] === q[0] ? p[1] - q[1] : p[0].compareDocumentPosition(q[0]) & 4 ? -1 : 1;
    (down ? order > 0 : order < 0) ? s.removeAllRanges() : s.setBaseAndExtent(...p, ...q);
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
