// Mana symbols in the table's words: "{4}" is drawn as its symbol, never shown as typed (public/card-frame.js, public/table/util.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { symbolsHTML, hasSymbols, symbolWords, kwIconSVG } from '../public/card-frame.js';
import { textHTML } from '../public/table/util.js';

test('costs in a label, a prompt or a log line become symbols', () => {
  for (const [text, files] of [['Ward {4}', ['4']], ['Pay {2}{W/U}?', ['2', 'WU']], ['{T}: Add {C}', ['T', 'C']], ['{X}{½}', ['X', '½']]]) {
    const html = textHTML(text);
    assert.deepEqual([...html.matchAll(/src="\/symbols\/([^"]+)\.svg"/g)].map((m) => decodeURIComponent(m[1])), files, text);
    assert.ok(!/\{/.test(html.replace(/<[^>]*>/g, '')), `${text}: no braces left to read`);
  }
  assert.equal(textHTML('Sam <b>& co</b>'), 'Sam &lt;b&gt;&amp; co&lt;/b&gt;');
});

test('only a symbol counts as one: other braces, in a chat line say, stay plain and harmless', () => {
  for (const text of ["{'+x()+'}", '{a b}', '{"><b>}', '{}']) {
    assert.ok(!hasSymbols(text), text);
    assert.ok(!symbolsHTML(text).includes('<'), text);
  }
});

test('a tooltip, which can’t hold a picture, says it in words', () => {
  assert.equal(symbolWords('Ward {4} from Sam'), 'Ward 4 from Sam');
  assert.equal(symbolWords('{T}: Add {C}{C}'), 'Tap: Add CC');
});

test('a gained ward wears the ward icon whatever it costs', () => {
  assert.ok(kwIconSVG('ward {4}').startsWith('<svg'));
  assert.equal(kwIconSVG('ward {4}'), kwIconSVG('ward'));
  assert.equal(kwIconSVG('cantblock'), '');
});
