const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./local-api.fixture');

test('malformed chunked JSON and unknown entities return errors without mutation or proxy fallback', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('dashboard_topics', 'POST', '{"title":')).status, 400);
  assert.deepEqual((await f.request('dashboard_topics')).body, []);
  assert.equal((await f.request('dashboards', 'PUT', { title: 'lost' }, 999)).status, 404);
  assert.equal((await f.request('dashlets', 'DELETE', undefined, 999)).status, 404);
  assert.equal((await f.request('dashboard_topics', 'POST', { title: 'bad' }, '', 'ds_unknown')).status, 404);
  assert.equal((await f.request('dashboard_topics', 'GET', undefined, '?next_id', 'ds_unknown')).status, 404);
  assert.equal((await f.request('cubes', 'POST', { source_ident: 's', name: 'c' }, '', 'ds_unknown')).status, 404);
  assert.equal(f.fallthrough(), 0);
});
