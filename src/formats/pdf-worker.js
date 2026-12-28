// PDFium in a worker: a file goes in once, and pages come out as pixels, text, links and matches.
let M, doc, bytes = 0, seen = new Map();
const u8 = () => M.HEAPU8, view = (p, n) => new DataView(u8().buffer, p, n);
const take = (n, f) => { const p = M._malloc(n); try { return f(p); } finally { M._free(p); } };
const cstr = (s, f) => { const b = new TextEncoder().encode(s + '\0'); return take(b.length, p => { u8().set(b, p); return f(p); }); };
const wide = (p, n) => new TextDecoder('utf-16le').decode(u8().slice(p, p + n)).replace(/\0+$/, '');
const page = (i, f) => { const g = M._FPDF_LoadPage(doc, i); if (!g) throw new Error('page'); try { return f(g); } finally { M._FPDF_ClosePage(g); } };
const text = (g, f) => { const t = M._FPDFText_LoadPage(g); try { return f(t); } finally { M._FPDFText_ClosePage(t); } };

// A box on the page as fractions of it from the top left, with the page's own turn and crop counted in.
const box = (g, l, t, r, b) => take(16, p => {
  const at = (x, y) => { M._FPDF_PageToDevice(g, 0, 0, 1e5, 1e5, 0, x, y, p, p + 4); const v = view(p, 8); return [v.getInt32(0, true) / 1e5, v.getInt32(4, true) / 1e5]; };
  const [a, c] = at(l, t), [d, e] = at(r, b);
  return [Math.min(a, d), Math.min(c, e), Math.abs(d - a), Math.abs(e - c)];
});
const rects = (t, g, from, count, f) => take(32, o => {
  const n = M._FPDFText_CountRects(t, from, count), out = [];
  for (let i = 0; i < n; i++) if (M._FPDFText_GetRect(t, i, o, o + 8, o + 16, o + 24)) { const v = view(o, 32), q = [0, 8, 16, 24].map(k => v.getFloat64(k, true)); out.push(f(box(g, ...q), q)); }
  return out;
});
const destPage = d => { const n = d ? M._FPDFDest_GetDestPageIndex(doc, d) : -1; return n >= 0 ? n + 1 : 0; };

const does = {
  async init({wasm, js}) {
    await new Promise(ok => { self.Module = {wasmBinary: wasm, onRuntimeInitialized: ok}; importScripts(js); });
    M = self.Module; M._FPDF_InitLibrary();
  },
  load({file}) { bytes = M._malloc(file.byteLength); if (!bytes) throw new Error('too large'); u8().set(new Uint8Array(file), bytes); this.size = file.byteLength; },
  open({password}) {
    doc = cstr(password || '', p => M._FPDF_LoadMemDocument(bytes, this.size, p));
    if (!doc) return {error: M._FPDF_GetLastError()};
    const n = M._FPDF_GetPageCount(doc), sizes = new Float32Array(n * 2);
    take(8, p => { for (let i = 0; i < n; i++) { const ok = M._FPDF_GetPageSizeByIndexF(doc, i, p), v = view(p, 8); sizes[2 * i] = ok && v.getFloat32(0, true) || 612; sizes[2 * i + 1] = ok && v.getFloat32(4, true) || 792; } });
    const title = cstr('Title', k => take(1024, p => wide(p, Math.min(1024, M._FPDF_GetMetaText(doc, k, p, 1024)))));
    return {pages: n, sizes, title: title.trim(), contents: this.contents()};
  },
  contents() {
    const out = [], met = new Set();
    const walk = (parent, level) => {
      for (let b = M._FPDFBookmark_GetFirstChild(doc, parent); b && !met.has(b) && out.length < 5000 && level < 12; b = M._FPDFBookmark_GetNextSibling(doc, b)) {
        met.add(b);
        const title = take(1024, p => wide(p, Math.min(1024, M._FPDFBookmark_GetTitle(b, p, 1024))));
        let d = M._FPDFBookmark_GetDest(doc, b); if (!d) { const a = M._FPDFBookmark_GetAction(b); d = a && M._FPDFAction_GetDest(doc, a); }
        out.push({title, level, page: destPage(d)}); walk(b, level + 1);
      }
    };
    walk(0, 0); return out;
  },
  draw({i, w, h}) {
    return page(i, g => {
      const b = M._FPDFBitmap_Create(w, h, 0); if (!b) throw new Error('memory');
      M._FPDFBitmap_FillRect(b, 0, 0, w, h, 0xffffffff); M._FPDF_RenderPageBitmap(b, g, 0, 0, w, h, 0, 0x11);
      const p = M._FPDFBitmap_GetBuffer(b), px = u8().slice(p, p + w * h * 4).buffer; M._FPDFBitmap_Destroy(b); return {px};
    });
  },
  // A page's text in runs, each with its place, and its links.
  text({i}) {
    return page(i, g => ({
      runs: text(g, t => take(16384, B => rects(t, g, 0, -1, (at, q) => { const n = M._FPDFText_GetBoundedText(t, ...q, B, 8191); return [...at, wide(B, n * 2).replace(/[\r\n\0]/g, '')]; }))),
      links: take(24, o => {
        const out = []; view(o, 4).setInt32(0, 0, true);
        while (out.length < 2000 && M._FPDFLink_Enumerate(g, o, o + 4)) {
          const link = view(o, 8).getInt32(4, true); if (!M._FPDFLink_GetAnnotRect(link, o + 8)) continue;
          const v = view(o + 8, 16), at = box(g, v.getFloat32(0, true), v.getFloat32(4, true), v.getFloat32(8, true), v.getFloat32(12, true)), a = M._FPDFLink_GetAction(link);
          const to = destPage(M._FPDFLink_GetDest(doc, link) || (a && M._FPDFAction_GetDest(doc, a)));
          const address = !to && a && M._FPDFAction_GetType(a) === 3 ? take(4096, p => { const n = M._FPDFAction_GetURIPath(doc, a, p, 4096); return n > 1 && n <= 4096 ? new TextDecoder().decode(u8().slice(p, p + n - 1)) : ''; }) : '';
          if (to || address) out.push({at, page: to, address});
        }
        return out;
      }),
    }));
  },
  find({i, what}) {
    return page(i, g => text(g, t => {
      const b = new Uint8Array(what.length * 2 + 2), v = new DataView(b.buffer); for (let k = 0; k < what.length; k++) v.setUint16(k * 2, what.charCodeAt(k), true);
      return take(b.length, p => {
        u8().set(b, p); const s = M._FPDFText_FindStart(t, p, 0, 0), out = [];
        while (out.length < 5000 && M._FPDFText_FindNext(s)) out.push(rects(t, g, M._FPDFText_GetSchResultIndex(s), M._FPDFText_GetSchCount(s), at => at));
        M._FPDFText_FindClose(s); return out;
      });
    }));
  },
};
onmessage = async ({data}) => {
  try { const r = await does[data.do](data); postMessage({id: data.id, r}, r?.px ? [r.px] : []); } catch (e) { postMessage({id: data.id, error: String(e?.message || e)}); }
};
