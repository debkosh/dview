// The formats, one line each. The first that knows a file's ending or type shows it.
import json from './json.js';
import markdown from './markdown.js';
import pdf from './pdf.js';

const formats = [pdf, markdown, json];

export const endings = formats.flatMap(f => f.types.endings);
export const mimes = formats.flatMap(f => f.types.mimes);

export function formatOf(name, type) {
  const n = name.toLowerCase(), t = (type || '').split(';')[0].trim().toLowerCase();
  return formats.find(f => f.types.endings.some(e => n.endsWith(e))) || formats.find(f => f.types.mimes.includes(t));
}
