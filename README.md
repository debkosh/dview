# dview

A document viewer in one sealed page, for any app with a web view: PDF, Markdown and JSON.
`INTERFACE.md` says how a host talks to it and how to add a format.

    npm install && npm run try

## The PDF engine

Only `src/engines/pdfium.js`, its worker and `vendor/pdfium` know PDFium. `src/formats/pdf.js` asks an engine for these, and
nothing else in the viewer knows that there is one. Another engine is another file with the same `start`, named in one import.

`start(part, broke)` resolves to an engine; it calls `broke(error)` once if it crashes or hangs, and answers nothing after. `part(name)` gives it its own files. Pages count from 0. A box is `[left, top, width, height]`
as fractions of the page as it is shown, so no engine's units or turns come out.

| Call | Resolves to |
|---|---|
| `load(bytes)` | |
| `open(password)` | `{pages, sizes, title, contents, form, signed}`, or `{locked: true}`, or `{error}`. `sizes` is width and height in points for each page; `contents` is `[{title, level, page, top}]`, `page` from 1. A `signed` file isn't filled in, as `save` writes the file anew and would break the signature |
| `draw(i, w, h)` | an ArrayBuffer of RGBA, `w` by `h` |
| `text(i)` | `{runs: [[left, top, width, height, words]], links: [{at, page, top, address}]}` |
| `find(i, words)` | a list of matches, each a list of boxes |
| `fields(i)` | `[{k, kind, at, name, title, value, choice, points, locked, needed, lines, secret, on, options: [{title, on}]}]`; `kind` is `text`, `check`, `radio`, `combo` or `list` |
| `fill(i, k, value)` | `value` is `{text}`, `{option}` or `{press: true}` |
| `save()` | an ArrayBuffer: the file with what was filled in. Printing uses it too |
| `end()` | |

An engine without forms says `form: false`, and `fields`, `fill` and `save` are never asked for.

## Not yet

- Selecting on a turned page: the letters are right, but each has a box and a line of its own.
- Letting go of a finger's selection handle in blank space goes by the browser's own rules.
- Printing Markdown and JSON. Signatures, and forms that work things out by script.
