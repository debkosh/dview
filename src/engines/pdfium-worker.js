// PDFium's side of the calls in README.md. A file goes in once, and pages come out as pixels, text, links and matches.
let M, doc, bytes = 0, form = 0, current = 0;
const u8 = () => M.HEAPU8, view = (p, n) => new DataView(u8().buffer, p, n);
const take = (n, f) => { const p = M._malloc(n); try { return f(p); } finally { M._free(p); } };
const cstr = (s, f) => { const b = new TextEncoder().encode(s + '\0'); return take(b.length, p => { u8().set(b, p); return f(p); }); };
const wide = (p, n) => new TextDecoder('utf-16le').decode(u8().slice(p, p + n)).replace(/\0+$/, '');
const page = (i, f) => {
  const g = M._FPDF_LoadPage(doc, i); if (!g) throw new Error('page'); current = g;
  if (form) M._FORM_OnAfterLoadPage(g, form);
  try { return f(g); } finally { if (form) M._FORM_OnBeforeClosePage(g, form); current = 0; M._FPDF_ClosePage(g); }
};
const wideIn = (s, f) => take(s.length * 2 + 2, p => { const v = view(p, s.length * 2 + 2); for (let k = 0; k <= s.length; k++) v.setUint16(k * 2, k < s.length ? s.charCodeAt(k) : 0, true); return f(p); });
const wideOut = f => { const n = f(0, 0); return n > 2 && n < 1e6 ? take(n, p => { f(p, n); return wide(p, n); }) : ''; };

// PDFium's form filling calls back for what a window would do. The page does all of that itself, so each does nothing.
function startForms() {
  if (!M._FPDF_GetFormType(doc)) return;
  const none = (sig, r = 0) => addFunction(() => r, sig), info = M._malloc(256); u8().fill(0, info, info + 256); const v = view(info, 256);
  [none('vi'), none('viidddd'), none('viidddd'), none('vii'), none('iiii'), none('vii'), addFunction(p => u8().fill(0, p, p + 16), 'vii'), none('vi'),
    addFunction(() => current, 'iiii'), addFunction(() => current, 'iii'), none('iii'), none('vii'), none('viiii'), none('vii'), none('viiiii')].forEach((f, k) => v.setInt32(4 + 4 * k, f, true));
  v.setInt32(0, 1, true); form = M._FPDFDOC_InitFormFillEnvironment(doc, info);
  if (form) M._FPDF_SetFormFieldHighlightAlpha(form, 0);
}
const KIND = {2: 'check', 3: 'radio', 4: 'combo', 5: 'list', 6: 'text'};
const annot = (g, k, f) => { const a = M._FPDFPage_GetAnnot(g, k); if (!a) return; try { return f(a); } finally { M._FPDFPage_CloseAnnot(a); } };
const place = a => take(16, p => { if (!M._FPDFAnnot_GetRect(a, p)) return [0, 0, 0, 0]; const v = view(p, 16); return [0, 4, 8, 12].map(o => v.getFloat32(o, true)); });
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
// The letters in the file's own order, once each, in runs that go along one line.
const lines = (g, t) => take(32, o => {
  const out = [], n = M._FPDFText_CountChars(t); let run = null;
  for (let k = 0; k < n; k++) {
    const c = M._FPDFText_GetUnicode(t, k); if (c === 13 || c === 10 || !c) { run = null; continue; }
    const s = c === 2 || c === 0xfffe ? '-' : c > 0x10ffff || c < 0 ? '\ufffd' : String.fromCodePoint(c), v = view(o, 32);
    // The box of the whole letter, with the font's height, so that a line's letters share a top and a bottom.
    const b = !M._FPDFText_IsGenerated(t, k) && M._FPDFText_GetLooseCharBox(t, k, o) ? box(g, ...[0, 4, 8, 12].map(q => v.getFloat32(q, true))) : null;
    if (!b || !b[3]) { if (run) run[4] += s; continue; }
    const [x, y, w, h] = b, r = run && run[0] + run[2];
    if (run && Math.min(y + h, run[1] + run[3]) - Math.max(y, run[1]) > Math.min(h, run[3]) / 2 && x > r - h / 2 && x < r + h * 1.5) {
      const bottom = Math.max(run[1] + run[3], y + h); run[1] = Math.min(run[1], y); run[3] = bottom - run[1]; run[2] = Math.max(r, x + w) - run[0]; run[4] += s;
    } else if (s.trim()) out.push(run = [x, y, w, h, s]);
  }
  return out;
});
const destPage = d => { const n = d ? M._FPDFDest_GetDestPageIndex(doc, d) : -1; return n >= 0 ? n + 1 : 0; };
// How far down its page a place lies, as a fraction.
const destTop = (d, p) => !p ? 0 : take(24, o => { if (!M._FPDFDest_GetLocationInPage(d, o, o + 4, o + 8, o + 12, o + 16, o + 20)) return 0; const v = view(o, 24); return v.getInt32(4, true) ? page(p - 1, g => Math.min(1, Math.max(0, box(g, 0, v.getFloat32(16, true), 0, v.getFloat32(16, true))[1]))) : 0; });

const does = {
  async init({wasm, js}) {
    await new Promise(ok => { self.Module = {wasmBinary: wasm, onRuntimeInitialized: ok}; importScripts(js); });
    M = self.Module; M._FPDF_InitLibrary();
  },
  load({file}) { bytes = M._malloc(file.byteLength); if (!bytes) throw new Error('too large'); u8().set(new Uint8Array(file), bytes); this.size = file.byteLength; },
  open({password}) {
    doc = cstr(password || '', p => M._FPDF_LoadMemDocument(bytes, this.size, p));
    if (!doc) { const e = M._FPDF_GetLastError(); return e === 4 ? {locked: true} : {error: 'PDFium error ' + e}; }
    const n = M._FPDF_GetPageCount(doc), sizes = new Float32Array(n * 2);
    take(8, p => { for (let i = 0; i < n; i++) { const ok = M._FPDF_GetPageSizeByIndexF(doc, i, p), v = view(p, 8); sizes[2 * i] = ok && v.getFloat32(0, true) || 612; sizes[2 * i + 1] = ok && v.getFloat32(4, true) || 792; } });
    startForms();
    const title = cstr('Title', k => take(1024, p => wide(p, Math.min(1024, M._FPDF_GetMetaText(doc, k, p, 1024)))));
    return {pages: n, sizes, title: title.trim(), contents: this.contents(), form: !!form, signed: this.signed()};
  },
  // Signed by someone, and not only with a place to sign.
  signed() {
    for (let i = 0; i < M._FPDF_GetSignatureCount(doc); i++) if (M._FPDFSignatureObj_GetContents(M._FPDF_GetSignatureObject(doc, i), 0, 0) > 0) return true;
    return false;
  },
  contents() {
    const out = [], met = new Set();
    const walk = (parent, level) => {
      for (let b = M._FPDFBookmark_GetFirstChild(doc, parent); b && !met.has(b) && out.length < 5000 && level < 12; b = M._FPDFBookmark_GetNextSibling(doc, b)) {
        met.add(b);
        const title = take(1024, p => wide(p, Math.min(1024, M._FPDFBookmark_GetTitle(b, p, 1024))));
        let d = M._FPDFBookmark_GetDest(doc, b); if (!d) { const a = M._FPDFBookmark_GetAction(b); d = a && M._FPDFAction_GetDest(doc, a); }
        const p = destPage(d); out.push({title, level, page: p, top: destTop(d, p)}); walk(b, level + 1);
      }
    };
    walk(0, 0); return out;
  },
  draw({i, w, h}) {
    return page(i, g => {
      const b = M._FPDFBitmap_Create(w, h, 0); if (!b) throw new Error('memory');
      M._FPDFBitmap_FillRect(b, 0, 0, w, h, 0xffffffff); M._FPDF_RenderPageBitmap(b, g, 0, 0, w, h, 0, 0x11);
      if (form) M._FPDF_FFLDraw(form, b, g, 0, 0, w, h, 0, 0x11);
      const p = M._FPDFBitmap_GetBuffer(b), px = u8().slice(p, p + w * h * 4).buffer; M._FPDFBitmap_Destroy(b); return {px};
    });
  },
  // A page's text in runs, each with its place, and its links.
  text({i}) {
    const got = page(i, g => ({
      runs: text(g, t => lines(g, t)),
      links: take(24, o => {
        const out = []; view(o, 4).setInt32(0, 0, true);
        while (out.length < 2000 && M._FPDFLink_Enumerate(g, o, o + 4)) {
          const link = view(o, 8).getInt32(4, true); if (!M._FPDFLink_GetAnnotRect(link, o + 8)) continue;
          const v = view(o + 8, 16), at = box(g, v.getFloat32(0, true), v.getFloat32(4, true), v.getFloat32(8, true), v.getFloat32(12, true)), a = M._FPDFLink_GetAction(link);
          const d = M._FPDFLink_GetDest(doc, link) || (a && M._FPDFAction_GetDest(doc, a)), to = destPage(d);
          const address = !to && a && M._FPDFAction_GetType(a) === 3 ? take(4096, p => { const n = M._FPDFAction_GetURIPath(doc, a, p, 4096); return n > 1 && n <= 4096 ? new TextDecoder().decode(u8().slice(p, p + n - 1)) : ''; }) : '';
          if (to || address) out.push({at, page: to, d, address});
        }
        return out;
      }),
    }));
    got.links = got.links.map(({d, ...l}) => ({...l, top: destTop(d, l.page)})); return got;
  },
  // The fields of a page a person can fill: their kind, place, words and value.
  fields({i}) {
    if (!form) return [];
    return page(i, g => {
      const out = [], n = Math.min(M._FPDFPage_GetAnnotCount(g), 5000);
      for (let k = 0; k < n; k++) annot(g, k, a => {
        if (M._FPDFAnnot_GetSubtype(a) !== 20) return;
        const kind = KIND[M._FPDFAnnot_GetFormFieldType(form, a)], flags = M._FPDFAnnot_GetFormFieldFlags(form, a), hidden = M._FPDFAnnot_GetFlags(a) & 0x22; if (!kind || hidden) return;
        const str = f => wideOut((p, m) => M[f](form, a, p, m)), count = kind === 'combo' || kind === 'list' ? Math.min(Math.max(M._FPDFAnnot_GetOptionCount(form, a), 0), 2000) : 0;
        const [l, t, r, b] = place(a);
        out.push({k, kind, at: box(g, l, t, r, b), name: str('_FPDFAnnot_GetFormFieldName'), choice: kind === 'radio' ? str('_FPDFAnnot_GetFormFieldExportValue') : '', points: take(4, p => M._FPDFAnnot_GetFontSize(form, a, p) ? view(p, 4).getFloat32(0, true) : 0), title: str('_FPDFAnnot_GetFormFieldAlternateName'), value: str('_FPDFAnnot_GetFormFieldValue'), locked: !!(flags & 1), needed: !!(flags & 2),
          lines: kind === 'text' && !!(flags & 1 << 12), secret: kind === 'text' && !!(flags & 1 << 13), on: (kind === 'check' || kind === 'radio') && !!M._FPDFAnnot_IsChecked(form, a),
          options: Array.from({length: count}, (_, o) => ({title: wideOut((p, m) => M._FPDFAnnot_GetOptionLabel(form, a, o, p, m)), on: !!M._FPDFAnnot_IsOptionSelected(form, a, o)}))});
      });
      return out;
    });
  },
  // Fills one field as a person would, so PDFium holds it to the field's own rules and draws it in the field's own font.
  fill({i, k, text: words, option, press}) {
    return page(i, g => annot(g, k, a => {
      const [l, t, r, b] = place(a), x = (l + r) / 2, y = (t + b) / 2;
      if (press) { M._FORM_OnMouseMove(form, g, 0, x, y); M._FORM_OnLButtonDown(form, g, 0, x, y); M._FORM_OnLButtonUp(form, g, 0, x, y); }
      else {
        if (!M._FORM_SetFocusedAnnot(form, a)) throw new Error('field');
        if (option !== undefined) M._FORM_SetIndexSelected(form, g, option, 1);
        else { M._FORM_SelectAllText(form, g); wideIn(words, p => M._FORM_ReplaceSelection(form, g, p)); }
      }
      M._FORM_ForceToKillFocus(form);
      return {value: wideOut((p, m) => M._FPDFAnnot_GetFormFieldValue(form, a, p, m))};
    }));
  },
  // The file with what was filled in, written whole: PDFium's other way, adding at the end, leaves out a /Type and the Mac refuses the file.
  save() {
    const got = []; let n = 0;
    const write = addFunction((_, p, m) => { got.push(u8().slice(p, p + m)); n += m; return 1; }, 'iiii');
    const ok = take(8, p => { const v = view(p, 8); v.setInt32(0, 1, true); v.setInt32(4, write, true); return M._FPDF_SaveAsCopy(doc, p, 2); }); removeFunction(write);
    if (!ok) throw new Error('save'); const out = new Uint8Array(n); let at = 0; for (const b of got) { out.set(b, at); at += b.length; } return {px: out.buffer};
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
  try { const r = await does[data.do](data); postMessage({id: data.id, r}, r?.px ? [r.px] : []); } catch (e) {
    // After a crash inside PDFium its memory can't be trusted for the next call.
    postMessage({id: data.id, error: String(e?.message || e), fatal: e instanceof WebAssembly.RuntimeError || e instanceof RangeError});
  }
};
