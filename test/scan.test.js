import test from 'node:test';
import assert from 'node:assert/strict';
import { scan } from '../src/formats/json-scan.js';

// back builds the value the nodes say, to hold against JSON.parse's.
function back(text, s, n = 0) {
  if (s.kind[n] !== '{' && s.kind[n] !== '[') return JSON.parse(text.slice(s.from[n], s.to[n]));
  const list = s.kind[n] === '[';
  const out = list ? [] : {};
  for (let i = n + 1; i < s.end[n]; i = s.end[i]) {
    const v = back(text, s, i);
    if (list) out.push(v);
    else out[JSON.parse(text.slice(s.key[i], s.keyTo[i]))] = v;
  }
  return out;
}

const seeds = ['{"a":[1,-2.5e+3,{"b":null}],"c":"x\\n\\u00e9\\"","d":{},"e":[]}', ' [true , false,null] ', '"one"', '0', '-0.0', '{"a":{"a":{"a":[[[]]]}}}'];

test('takes what JSON.parse takes, with the same values, and nothing else', () => {
  let r = 7;
  const next = (n) => (r = (r * 48271) % 2147483647) % n;
  const letters = '{}[]:,"\\ue0-+.1tfn \n\t\u0001';
  let good = 0;
  for (const seed of seeds) {
    for (let i = 0; i < 20000; i++) {
      let t = seed;
      for (let k = i ? 1 + next(2) : 0; k > 0; k--) {
        const at = next(t.length + 1);
        t = t.slice(0, at) + (next(3) ? letters[next(letters.length)] : '') + t.slice(at + next(2));
      }
      let want, ok = true;
      try { want = JSON.parse(t); } catch { ok = false; }
      const s = scan(t);
      assert.equal(!s.error, ok, JSON.stringify(t));
      if (ok) {
        good++;
        assert.deepEqual(back(t, s), want, t);
      }
    }
  }
  assert.ok(good > 1000);
});

test('says which line is wrong, and why', () => {
  const at = (t) => { const { line, column, why } = scan(t).error; return [line, column, why]; };
  assert.deepEqual(at('{\n  "a": 1\n  "b": 2\n}'), [3, 3, 'A comma or } is missing']);
  assert.deepEqual(at('[\n  1,\n  2,\n]'), [3, 4, 'There is a comma after the last item']);
  assert.deepEqual(at('{"a": "x\n}'), [1, 7, 'A closing quote is missing']);
  assert.deepEqual(at("{'a': 1}"), [1, 2, 'A key in quotes is missing']);
  assert.deepEqual(at(''), [1, 1, 'The file is empty']);
  assert.deepEqual(at('{"a": [1, 2'), [1, 12, 'It ends before its ]']);
});

test('keeps long numbers, repeated keys and the order', () => {
  const t = '{"b":12345678901234567890,"1":0,"b":2}';
  const s = scan(t);
  assert.equal(s.count[0], 3);
  assert.deepEqual([1, 2, 3].map((n) => t.slice(s.key[n], s.to[n])), ['"b":12345678901234567890', '"1":0', '"b":2']);
});

test('is quick with several megabytes, and deep', () => {
  const t = JSON.stringify(Array.from({ length: 60000 }, (_, i) => ({ id: i, name: `station ${i}`, high: i / 7, on: true })));
  const start = performance.now();
  assert.ok(!scan(t).error);
  const ms = performance.now() - start;
  console.log(`${(t.length / 1e6).toFixed(1)} MB in ${ms.toFixed(0)} ms`);
  assert.ok(ms < 1500, `${ms} ms`);
  assert.ok(!scan('['.repeat(200000) + ']'.repeat(200000)).error);
});
