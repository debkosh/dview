// scan reads JSON strictly, as JSON.parse does, but keeps where everything is in the text: a
// long number is not rounded, a repeated key not dropped and no key put in another order, and a
// broken file says which line is wrong. No recursion, so depth can't overflow the stack.
//
// It returns { error: { at, line, column, why } } or the nodes, in the file's order, as arrays:
//   kind        one of the letters { [ " 0 t f n
//   from, to    the value in the text
//   key, keyTo  its key, quotes included, or -1
//   parent, end the node it is in, or -1, and the first node after all it holds
//   count, index how many it holds, and its place in what holds it
export function scan(text) {
  const kind = [], from = [], to = [], key = [], keyTo = [], parent = [], end = [], count = [], index = [];
  let i = 0;
  const fail = (why, at = i) => {
    const before = text.slice(0, at).split(/\r\n|\r|\n/);
    return { error: { at, line: before.length, column: before.at(-1).length + 1, why } };
  };
  const space = () => {
    for (let c = text.charCodeAt(i); c === 32 || c === 10 || c === 13 || c === 9; c = text.charCodeAt(++i));
  };
  // string moves past the string at i, or says what is wrong with it.
  const string = () => {
    const start = i++;
    for (;;) {
      const c = text.charCodeAt(i);
      if (c === 34) return void i++;
      if (i >= text.length || c === 10 || c === 13) {
        i = start;
        return 'A closing quote is missing';
      }
      if (c < 32) return 'A string can’t hold this character as it is';
      if (c === 92) {
        const next = text[i + 1];
        if (next === 'u') {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) return 'An escape, \\u, needs four hex digits';
          i += 6;
        } else if (next && '"\\/bfnrt'.includes(next)) i += 2;
        else return 'A string can’t have this escape';
      } else i++;
    }
  };
  const number = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

  let open = -1; // The object or array being read.
  let first = true; // Nothing read in it yet.
  for (;;) {
    space();
    if (open >= 0) {
      const object = kind[open] === '{';
      const close = object ? '}' : ']';
      if (text[i] === close) {
        i++;
        to[open] = i;
        end[open] = kind.length;
        open = parent[open];
        first = false;
        if (open < 0) break;
        continue;
      }
      if (i >= text.length) return fail(`It ends before its ${close}`);
      if (!first) {
        if (text[i] !== ',') return fail(`A comma or ${close} is missing`);
        const comma = i++;
        space();
        if (text[i] === close) return fail('There is a comma after the last item', comma);
      }
    }
    let k = -1;
    let kTo = -1;
    if (open >= 0 && kind[open] === '{') {
      if (text[i] !== '"') return fail('A key in quotes is missing');
      k = i;
      const why = string();
      if (why) return fail(why);
      kTo = i;
      space();
      if (text[i] !== ':') return fail('A colon is missing after the key');
      i++;
      space();
    }
    if (i >= text.length) return fail(open < 0 && !kind.length ? 'The file is empty' : 'A value is missing');
    const c = text[i];
    const n = kind.length;
    from.push(i);
    key.push(k);
    keyTo.push(kTo);
    parent.push(open);
    index.push(open < 0 ? 0 : count[open]++);
    count.push(0);
    end.push(n + 1);
    if (c === '{' || c === '[') {
      kind.push(c);
      to.push(-1);
      i++;
      open = n;
      first = true;
      continue;
    }
    if (c === '"') {
      const why = string();
      if (why) return fail(why);
      kind.push('"');
    } else if (c === '-' || (c >= '0' && c <= '9')) {
      number.lastIndex = i;
      const m = number.exec(text);
      if (!m) return fail('This isn’t a number JSON has');
      i += m[0].length;
      kind.push('0');
    } else {
      const word = ['true', 'false', 'null'].find((w) => text.startsWith(w, i));
      if (!word) return fail('This isn’t a value JSON has');
      i += word.length;
      kind.push(c);
    }
    to.push(i);
    first = false;
    if (open < 0) break;
  }
  space();
  if (i < text.length) return fail('There is more after the end');
  return { kind, from, to, key, keyTo, parent, end, count, index };
}
