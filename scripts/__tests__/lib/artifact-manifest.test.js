const {test} = require('node:test');
const assert = require('node:assert/strict');
const {validateRelativePath} = require('../../lib/artifact-manifest');

test('artifact paths reject traversal and private files', () => {
  for (const input of ['../x', '/tmp/x', 'x/../y', 'x\\y', '.env', 'a/.env.local', 'authConfig.json', 'node_modules/x', '.bi-build.json', '_sources.json']) {
    assert.throws(() => validateRelativePath(input), /Unsafe/);
  }
});
