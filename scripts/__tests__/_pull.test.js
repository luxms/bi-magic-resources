const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('_pull command transfers dist without restoring src', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../_pull.js'), 'utf8');
  const calls = [];
  const modules = {
    './lib/auth': {init: callback => callback()},
    './lib/transfer-dist': direction => { calls.push(direction); },
  };
  vm.runInNewContext(source, {require: name => modules[name]});
  assert.deepEqual(calls, ['pull']);
});
