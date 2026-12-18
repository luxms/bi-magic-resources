const test = require('node:test');
const assert = require('node:assert/strict');
const { isConfigPath, toLogicalPath, parseConfig, stringifyConfig, canonicalJson } = require('../../lib/config-codec');

test('config scope is limited to numbered topics and cubes for every supported extension', () => {
  assert.equal(isConfigPath('ds_a/package.json'), false);
  assert.equal(isConfigPath('ds_a/topic.3/index.json'), true);
  assert.equal(isConfigPath('ds_a/.cubes/source.name.json'), true);
  for (const extension of ['json', 'json5', 'yaml', 'yml']) {
    assert.equal(isConfigPath(`ds_a/theme.${extension}`), false);
    assert.equal(isConfigPath(`ds_a/topic.custom/index.${extension}`), false);
    assert.equal(isConfigPath(`ds_a/topic.3/index.${extension}`), true);
    assert.equal(isConfigPath(`ds_a/.cubes/source.sales.${extension}`), true);
    assert.equal(toLogicalPath(`ds_a/theme.${extension}`), `ds_a/theme.${extension}`);
  }
  assert.equal(toLogicalPath('ds_a\\topic.3\\index.json5'), 'ds_a/topic.3/index.json');
  assert.equal(toLogicalPath('ds_a/package.json'), 'ds_a/package.json');
});

test('JSON5 and YAML compile to the same canonical JSON, retaining JSON types', () => {
  const a = parseConfig("{ // note\n label: 'hello', count: 2, values: [true, null,], }", 'test.json5');
  const b = parseConfig('values: [true, null]\ncount: 2\nlabel: hello\n', 'test.yaml');
  assert.equal(canonicalJson(a), canonicalJson(b));
  for (const extension of ['json', 'json5', 'yaml', 'yml']) {
    assert.deepEqual(parseConfig(stringifyConfig(a, 'test.' + extension), 'test.' + extension), a);
  }
  assert.equal(parseConfig('date: 2025-01-01\n', 'test.yaml').date, '2025-01-01');
});

test('only entity .json serialization uses JSON5', () => {
  const value = { title: 'Hello', enabled: true };
  for (const name of ['ds_test/topic.1/index.json', 'ds_test/.cubes/source.sales.json']) {
    const text = stringifyConfig(value, name);
    assert.match(text, /title: 'Hello'/);
    assert.deepEqual(parseConfig(text, name), value);
    assert.throws(() => JSON.parse(text));
  }
  for (const name of ['ds_test/data.json', 'ds_test/topic.notes/index.json']) {
    assert.deepEqual(JSON.parse(stringifyConfig(value, name)), value);
  }
});

test('rejects lossy JSON values, YAML non-string keys, duplicate keys, aliases cycles and unknown tags', () => {
  for (const text of ['{n: NaN}', '{n: Infinity}']) assert.throws(() => parseConfig(text, 'bad.json5'));
  for (const text of ['n: .nan\n', '1: value\n', 'n: 1\nn: 2\n', 'a: &a [*a]\n', 'a: !custom value\n']) {
    assert.throws(() => parseConfig(text, 'bad.yaml'), /Invalid config/);
  }
  for (const value of [undefined, { x: undefined }, { x: 1n }, new Date(), [ , 1]]) {
    assert.throws(() => canonicalJson(value));
  }
  const cycle = {}; cycle.self = cycle;
  assert.throws(() => stringifyConfig(cycle, 'bad.json5'), /cyclic/);
  assert.equal(canonicalJson(parseConfig('{__proto__: {x: 1}}', 'prototype.json5')), '{"__proto__":{"x":1}}');
});
