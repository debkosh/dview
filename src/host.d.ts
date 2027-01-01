export interface Shown { title: string; pages?: number; page?: number; zoom?: number; edited: boolean; open: boolean; actions: {id: string; title: string; on?: boolean; off?: boolean; group?: string}[]; contents: {title: string; level: number; page?: number}[]; can: {find: boolean; print: boolean; zoom: boolean; page: boolean; save: boolean} }
export interface Options {
  /** The element to show documents in. The viewer fills it, so give it a size and `display: flex`. */
  place: Element;
  /** The folder with the viewer's own files, ending in a slash. Beside host.js unless said. */
  files?: string | URL;
  /** The fields of the `look` message in INTERFACE.md. */
  look?: () => {theme?: 'light' | 'dark' | 'system'; colours?: object; size?: number; language?: string; phone?: boolean | null};
  /** Buttons of yours at the end of the viewer's strip. */
  actions?: {id: string; title: string; icon: 'download' | 'print' | 'open'}[];
  on?: {
    shown?(now: Shown): void; found?(match: {n: number; of: number}): void; failed?(why: {why: string}): void;
    /** One of your `actions` was pressed. */
    act?(id: string): void;
    /** A link in the file was pressed. Without this, the person is asked, and it opens in a new tab. */
    link?(address: URL): void;
  };
}
export interface View {
  open(file: File): void; close(): void;
  /** The file with what was filled in. Say `kept()` once it is stored. */
  save(): Promise<ArrayBuffer>; kept(): void;
  /** A PDF to print. */
  print(): Promise<ArrayBuffer>;
  /** Any message from "Host to viewer" in INTERFACE.md, such as `{t: 'find', text: 'tide'}`. */
  send(message: {t: string; [field: string]: unknown}): void;
}
export function dview(options: Options): View;
/** Reads a file from an address, on your own site or one that allows it (CORS). Throws with `unreadable`, or with the site's `status`. */
export function fromAddress(address: string | URL): Promise<File>;
