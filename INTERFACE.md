# The interface

The viewer is one page, `dist/viewer.html`. A host shows it with an opaque origin: an iframe with
`sandbox="allow-scripts"`, or a page of its own served with `Content-Security-Policy: sandbox allow-scripts`.
The page carries its own policy: no network, no frames, no forms. It refuses to run in an origin of its own.

The host posts one message, `"port"`, with a MessagePort. All else goes over that port, as objects with a `t`.

## Host to viewer

| t | Fields | |
|---|---|---|
| `open` | `name, type, size` | Shows a file. The viewer reads it with `read`. |
| `bytes` | `id, bytes` or `id, error` | The answer to `read` or `part`. `bytes` is an ArrayBuffer. |
| `look` | `theme` ("light", "dark"), `colours`, `size`, `language`, `phone` | `colours` are CSS values by the names below. `size` is the root font size in px. `phone: true` has no strip, a page mark and the contents as a sheet; `false` has the strip; `null` lets the width and pointer decide. Words are English only so far. |
| `actions` | `actions: [{id, title, icon}]` | The host's own buttons, at the strip's end. `icon` is `download`, `print` or `open`. |
| `act` | `id` | Runs one of the viewer's own actions; `contents` opens the contents. |
| `find` | `text, step` | `step` 0 is a new search, 1 the next, -1 the one before. Empty text clears it. |
| `page` | `page` | Goes to a page. |
| `zoom` | `step` 1, -1 or 0 (as it opened), or `to` (1 is 100%) | |
| `print` | | Answered by `printable`. |
| `save` | | Answered by `saved`: the file with what was filled in, or the file as it came. |

## Viewer to host

| t | Fields | |
|---|---|---|
| `ready` | `version, endings, types` | What it can show. |
| `read` | `id, from, length` | Asks for a piece of the file. |
| `part` | `id, name` | Asks for a file that ships beside the viewer, such as `pdfium.wasm`. The host answers only the names it ships. |
| `shown` | `title, pages, page, zoom, actions, contents, can, edited, open` | What is on show; again whenever it changes. |
| `found` | `n, of` | |
| `act` | `id` | One of the host's buttons was pressed. |
| `link` | `address` | The person pressed a link. The host decides. |
| `printable` | `type, bytes` | |
| `saved` | `type, bytes` | |
| `failed` | `why` | Its words are on the page already. |

A host treats every message as coming from the document: it checks addresses, sizes and names itself.

## What a host must do

- Keep the page sealed: `sandbox allow-scripts`, nothing more.
- While `shown` says `edited`, ask before the page is closed, reloaded or given another file, and don't put it to sleep. What was typed is only in the page until `save`.
- On Android, let Back close the contents first: while `shown` says `open`, send `act` with `contents`.
- Ask before following a `link`; the address comes from the file.

## A format

One module in `src/formats/`, with a default export of five parts. A new format touches nothing else but the list in
`src/formats/index.js`.

- `types`: `{endings: ['.md'], mimes: ['text/markdown']}`
- `async open(file, host)` returns a `doc`, and throws if the file can't be shown.
  `file` is `{name, type, size, read(from, length)}`, and `read` resolves to a Uint8Array.
  `host` is `{link(address), changed(doc), part(name), password(wrong)}`. `password` asks on the page and resolves to what was typed.
- `draw(doc, el)` fills `el`, which scrolls.
- `find(doc, text, step)` returns `{n, of}`, or a promise of it.
- `close(doc)`

A `doc` may carry these; after a change, call `host.changed(doc)`:

- `title`
- `actions: [{id, title, on, off, group, run()}]`. One that is `off` shows, greyed. Those with one `group` are one switch, such as Rendered and Source.
- `contents: [{title, level, page, go()}]`, and `at`, the index of the one in view.
- `pages`, `page`, `goPage(n)`
- `zoom`, `setZoom({step, to})`
- `printable()` and `save()`, which resolve to `{type, bytes}`, and `edited`, true once something was filled in

The frame (`src/frame.js`) draws the strip, the contents, the phone's page mark, the password field and the failure page.
A format draws only its content.

## Colours

CSS variables: `--text --muted --surface --line --accent --code --mark --mark-now --strip --round --chosen --hover --on-accent --danger
--key --string --number`.
Dark is `data-theme="dark"` on the root element.
