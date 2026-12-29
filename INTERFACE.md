# The interface

The viewer is one page, `dist/viewer.html`. A host shows it with an opaque origin: an iframe with
`sandbox="allow-scripts"`, or a page of its own served with `Content-Security-Policy: sandbox allow-scripts`.
The page carries its own policy: no network, no frames, no forms. It refuses to run in an origin of its own.

The host posts one message, `"port"`, with a MessagePort. All else goes over that port, as objects with a `t`.

Where the host is a browser's engine, there is no port to post. The engine gives the page an object, `documentHost`, before its script
runs, with `postMessage` and `onmessage`. It takes a text or an ArrayBuffer alone, so a message is JSON, and one with bytes goes as two: the
JSON with `bytes: true`, then the bytes. The messages are the same. The page speaks first, with `ready`.

## Host to viewer

| t | Fields | |
|---|---|---|
| `open` | `name, type, size` | Shows a file. The viewer reads it with `read`. |
| `bytes` | `id, bytes` or `id, error` | The answer to `read` or `part`. `bytes` is an ArrayBuffer. |
| `look` | `theme` ("light", "dark", "system"), `colours`, `size`, `language`, `phone` | "system" follows the system as it changes. `colours` are CSS values by the names below, or `{light, dark}` with a set for each. `size` is the root font size in px. `phone: true` has no strip, a page mark and the contents as a sheet; `false` has the strip; `null` lets the width and pointer decide. Words are English only so far. |
| `actions` | `actions: [{id, title, icon}]` | The host's own buttons, at the strip's end. `icon` is `download`, `print` or `open`. |
| `act` | `id` | Runs one of the viewer's own actions; `contents` opens the contents. |
| `find` | `text, step`, and `id` if you like | Answered by `found` with the same `id`; a search another took over from isn't answered. `step` 0 is a new search, 1 the next, -1 the one before. Empty text clears it. |
| `page` | `page` | Goes to a page. |
| `zoom` | `step` 1, -1 or 0 (as it opened), or `to` (1 is 100%) | |
| `print` | `here` | Answered by `printable`. With `here: true` the host prints this page itself, so the file never leaves it: the viewer lays its pages out for paper, each at its own size, answers with no bytes, and clears them away after `afterprint`. |
| `save` | | Answered by `saved`: the file with what was filled in, or the file as it came. |
| `kept` | | The host has the last `saved` safely stored. `edited` is false from here, until something more is filled in. |
| `unsealed` | | The walls round the page don't stand, so there will be no file. The page says it can't be shown. |

## Viewer to host

| t | Fields | |
|---|---|---|
| `ready` | `version, endings, types` | What it can show. |
| `read` | `id, from, length` | Asks for a piece of the file. |
| `part` | `id, name` | Asks for a file that ships beside the viewer, such as `pdfium.wasm`. The host answers only the names it ships. |
| `shown` | `title, pages, page, zoom, actions, contents, can, edited, open` | What is on show; again whenever it changes. |
| `found` | `id, n, of` | The match shown, from 1, and how many there are; 0 and 0 for none. |
| `act` | `id` | One of the host's buttons was pressed. |
| `link` | `address` | The person pressed a link. The host decides. |
| `printable` | `type, bytes`, or `here` | |
| `saved` | `type, bytes` | |
| `failed` | `why` | Its words are on the page already. |

A host treats every message as coming from the document: it checks addresses, sizes and names itself.

## What a host must do

`dist/host.js` does all of this for a web page. Another host does the same.

- Shut the page in from outside: see The walls, below.
- Give every file a page and a port of its own, and close the last file's first. Code from one file must not be there for the next.
- Take every message as a hostile file's own words. Do one thing for each real press on the viewer that the host itself knows of: one `act`, or one `link`. A press anywhere else, such as the one that opened the file, doesn't count.
- For a `link`, read the address first, and show and open that same reading, with its host by itself. An address can carry the file's words out.
- Take `saved` and `printable` only as the one answer to what was just asked. Take `printable` only as a PDF, and only print it. Never show what the page sends as a page or a tab: a link in it carries the file's words out.
- Let no other site open or frame the host (`Cross-Origin-Opener-Policy: same-origin`, `frame-ancestors 'none'`), as the page inside could talk to it.
- Name the tab by the file's name. The `title` in `shown` is the page's own words.
- Answer `read` one at a time and with 8 MB at most, and check that numbers are numbers.
- Give `read` only the open file, and `part` only the names in `dist/`.
- While `shown` says `edited`, ask before the page is closed, reloaded or given another file, and don't put it to sleep. What was typed is only in the page until `save`.
- On Android, let Back close the contents first: while `shown` says `open`, send `act` with `contents`.

What a web page can't stop, and an engine can: code in the page can write the clipboard after a press, which Copy needs, take the keyboard
without one, and fill the tab's history.

## The walls

Take it that a hostile file runs any code it likes in the page. What stops it is the host's, and none of it is the viewer's own code.

| Way out | What stops it |
|---|---|
| Any request: fetch, sockets, pictures, styles, fonts, workers, loading ahead, name lookups, WebRTC | `Connection-Allowlist: ()` on the page's response. The browser and its network process hold it. |
| The page moving itself: an address, a link, a refresh, a form, a download | The same, and `frame-src` in the host's own policy, which names only the viewer page |
| Moving the host, a new window, a saved file, another site's storage, a camera or a place | `sandbox allow-scripts` on the page's response and on the frame, and nothing more |
| The port | The host's rules above |

`node test/walls.mjs` runs hostile code through each way and counts what arrives. `OPEN=1` runs it with no walls, to show that the
count works. A browser that doesn't know `Connection-Allowlist` leaves WebRTC open.

`W=header node test/walls.mjs` leaves only the walls it names. The header alone holds every request and every move; only it holds WebRTC.

Not proven by this check, as they don't arrive here with no walls either: the page's icon, a manifest, a name lookup ahead, connecting ahead,
and a service worker. In full Chromium all but the name lookup were seen without walls, and stopped by the header.

The page's own policy, in `viewer.html`, is one more wall, but nothing rests on it.

## A format

One module in `src/formats/`, with a default export of five parts. A new format touches nothing else but the list in
`src/formats/index.js`.

- `types`: `{endings: ['.md'], mimes: ['text/markdown']}`
- `async open(file, host)` returns a `doc`, and throws if the file can't be shown.
  `file` is `{name, type, size, read(from, length)}`, and `read` resolves to a Uint8Array.
  `host` is `{link(address), changed(doc), part(name), password(wrong), failed(error)}`. `failed` is for a file that breaks after it opened. `password` asks on the page and resolves to what was typed.
- `draw(doc, el)` fills `el`, which scrolls.
- `find(doc, text, step)` returns `{n, of}`, or a promise of it.
- `close(doc)`

A `doc` may carry these; after a change, call `host.changed(doc)`:

- `title`
- `actions: [{id, title, on, off, group, run()}]`. One that is `off` shows, greyed. Those with one `group` are one switch, such as Rendered and Source.
- `contents: [{title, level, page, go()}]`, and `at`, the index of the one in view.
- `pages`, `page`, `goPage(n)`
- `zoom`, `setZoom({step, to})`
- `printable()` and `save()`, which resolve to `{type, bytes}`, `edits`, a count that goes up with each thing filled in, and `edited`, true while some of it isn't saved

The frame (`src/frame.js`) draws the strip, the contents, the phone's page mark, the password field and the failure page.
A format draws only its content.

## Colours

CSS variables: `--text --muted --surface --line --accent --fill --code --mark --mark-now --strip --round --chosen --hover --on-accent --danger
--key --string --number`. `--accent` is for words and lines, `--fill` for a main button, with `--on-accent` on it.
Dark is `data-theme="dark"` on the root element.
