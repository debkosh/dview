# dview

Open a PDF, Markdown or JSON file in the browser: **[debkosh.github.io/dview](https://debkosh.github.io/dview/)**

Choose a file, drop one on the page, or give it an address. PDF forms can be filled in and saved as a copy. The page never sends your
file anywhere: there is no server behind it, only the files in this repo.

A link can open a file: `https://debkosh.github.io/dview/#url=https://example.com/file.pdf`. The part after `#` isn't sent to
the page's own server. The file's site has to let other sites read it (CORS), and most don't; the page then says so, and offers to
open the file once you've downloaded it.

## Your own copy of the page

    npm ci && npm run build

makes `site/`, a folder any web server can serve, at any path. It must be served, not opened as a file. `npm run try` shows it on this computer.

## In your own page

    npm install @debkosh/dview

The library is the folder `node_modules/@debkosh/dview/dist/`. Serve it with your page, here as `/dview/`:

```html
<div id="place" style="height: 600px"></div>
<script type="module">
  import {dview, fromAddress} from '/dview/host.js';
  const view = dview({place: document.getElementById('place')});
  view.open(await fromAddress('tides.pdf'));
</script>
```

With a bundler, import from `@debkosh/dview`, still serve that folder, and say where it is: `dview({place, files: '/dview/'})`.

`open` takes any `File`, so one from a file field works as it is. The web page above is built on this same call (`web/page.js`).

| | |
|---|---|
| `dview({place, files, look, actions, on})` | Only `place` is needed. `files` is where `dist/` is served, ending in a slash, if a bundler moved `host.js` away from it. `look`, `actions` and `on` are in `dist/host.d.ts` |
| `open(file)`, `close()` | |
| `save()`, then `kept()` | The file's bytes with what was filled in, and word that you have stored them |
| `print()` | The bytes of a PDF to print |
| `send(message)` | Any message in [INTERFACE.md](INTERFACE.md), such as `{t: 'find', text: 'tide'}` or `{t: 'zoom', step: 1}` |

A press on your own page doesn't count as one in the document, and for five seconds after it no press in there does either: a link
pressed then does nothing. So put your buttons in your page, as the web page does, and not in `actions`.

## How it is sealed

A document is a file nobody vouches for, and the code that reads one is large. So the viewer runs in a frame with no origin
(`sandbox="allow-scripts"`), and every file gets a new one. It has no cookies, no storage and no network. It asks the page round it for
the file, piece by piece, and that page takes every answer as a hostile file's own words.

What holds depends on what your server can send. `PAGE=1 node test/walls.mjs` runs the web page from a server that sends no headers, puts
code in the frame as if a file had taken it over, and tries 49 ways out of it, in Chromium.

| | A plain host, such as GitHub Pages | With the headers below |
|---|---|---|
| Requests, pictures, styles, frames, windows, downloads, going elsewhere, other sites' storage | stopped | stopped |
| WebRTC | **open**: a file that took the frame over could send what it says out this way | stopped, in a browser that knows `Connection-Allowlist` |
| A site that opened the page itself, talking with a file that took the frame over | **open** | stopped |

So on a plain host an ordinary file goes nowhere, and a hostile one can't reach your other sites; but one that breaks PDFium or the
viewer could send out its own words and what you typed in it. The headers that close both:

    viewer.html   Connection-Allowlist: ()
                  Content-Security-Policy: sandbox allow-scripts
    your page     Cross-Origin-Opener-Policy: same-origin
                  Content-Security-Policy: frame-ancestors 'none'; frame-src https://your.site/dview/viewer.html

Your page has to say the `frame-src`, in a header or a `<meta>`: it is what keeps the frame from going elsewhere. The web page
says its own.

An app with a web view can go further: [INTERFACE.md](INTERFACE.md) has the messages, what a host must do, and how to add a format.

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
- Printing from the web page, and printing Markdown and JSON at all. Signatures, and forms that work things out by script.

## Licence

MIT. PDFium and the other libraries inside have their own, all in `dist/LICENSES.txt` once built.
