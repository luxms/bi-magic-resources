const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');
const { createCubeMiddlewares } = require('../../../server/middlewares/cube-middleware');
const fixture = require('./local-api.fixture');

test('cube and dimension CRUD work locally with chunked bodies, filtering and partial edits', async t => {
  const f = await fixture(t);
  const created = await f.request('cubes', 'POST', { source_ident: 'sales', name: 'facts.daily', title: 'Cube', config: { a: 1 }, dimensions: [] });
  assert.equal(created.status, 200);
  assert.equal(created.body.id, 'sales.facts.daily');
  const dimension = await f.request('dimensions', 'POST', { source_ident: 'sales', cube_name: 'facts.daily', name: 'revenue.total', expression: 'sum(x)', config: { a: 1, b: 2 } });
  assert.equal(dimension.status, 200);
  assert.equal(dimension.body.id, 'sales.facts.daily.revenue.total');
  const changed = await f.request('dimensions', 'PUT', { config: { a: 3 } }, dimension.body.id);
  assert.equal(changed.status, 200);
  assert.equal(changed.body.expression, 'sum(x)');
  assert.deepEqual(changed.body.config, { a: 3, b: 2 });
  const filtered = await f.request('dimensions', 'GET', undefined, ".filter(source_ident='sales'%26%26cube_name='facts.daily'%26%26is_global=0)");
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body.length, 1);
  const renamed = await f.request('cubes', 'PUT', { name: 'renamed' }, created.body.id);
  assert.equal(renamed.status, 200);
  const dimensions = (await f.request('dimensions')).body;
  assert.equal(dimensions[0].id, 'sales.renamed.revenue.total');
  assert.equal((await f.request('dimensions', 'DELETE', undefined, dimensions[0].id)).status, 200);
  assert.deepEqual((await f.request('dimensions')).body, []);
  assert.equal((await f.request('cubes', 'DELETE', undefined, 'sales.renamed')).status, 200);
  assert.deepEqual((await f.request('cubes')).body, []);
  assert.equal(f.upstreamCalls(), 0);
});

test('dimensions batch is checked before writes and cube update requires an ID', async t => {
  const f = await fixture(t);
  await f.request('cubes', 'POST', { source_ident: 's', name: 'c' });
  const failed = await f.request('dimensions', 'POST', [{ source_ident: 's', cube_name: 'c', name: 'a' }, { source_ident: 's', cube_name: 'missing', name: 'b' }]);
  assert.equal(failed.status, 404);
  assert.deepEqual((await f.request('dimensions')).body, []);
  assert.equal((await f.request('cubes', 'PUT', { title: 'missing id' })).status, 400);
  assert.equal((await f.request('cubes', 'POST', { source_ident: 's', name: 'c' })).status, 409);
  assert.equal((await f.request('dimensions', 'PUT', '{broken', 's.c.a')).status, 400);
});

test('cube YAML no-op preserves comments and source fields while UI updates remain in YAML', async t => {
  const f = await fixture(t);
  const original = '# no-op comment\nsource_ident: s\nname: c\ntitle: Original\ndimensions: []\n';
  await f.write('ds_clowns/.cubes/s.c.yaml', original);
  const unchanged = await f.request('cubes', 'PUT', { title: 'Original' }, 's.c');
  assert.equal(unchanged.status, 200);
  assert.equal(await fs.readFile(path.join(f.root, 'ds_clowns/.cubes/s.c.yaml'), 'utf8'), original);
  const changed = await f.request('cubes', 'PUT', { title: 'Changed' }, 's.c');
  assert.equal(changed.status, 200);
  assert.equal((await f.local.cubes.getContent('/ds_clowns/.cubes/s.c.json')).title, 'Changed');
  assert.equal((await fs.readdir(path.join(f.root, 'ds_clowns/.cubes'))).includes('s.c.json5'), false);
});

test('nonlocal data POST passes to read-only proxy while malformed local data requests are caught', async t => {
  const f = await fixture(t);
  const handlers = createCubeMiddlewares({ local: f.local, server: { cubes: new Proxy({}, { get() { throw new Error('No remote data expected'); } }) } });
  let nextCalls = 0;
  const response = { statusCode: 200, setHeader() {}, end(body) { this.body = JSON.parse(body); this.writableEnded = true; } };
  const nonlocal = Readable.from(['{}']);
  Object.assign(nonlocal, { method: 'POST', url: '/', params: { schema_name: 'ds_unknown' } });
  await handlers.dataMiddleware(nonlocal, response, () => { nextCalls++; });
  assert.equal(nextCalls, 1);
  const malformed = Readable.from(['{"with":', 'bad}']);
  Object.assign(malformed, { method: 'POST', url: '/', params: { schema_name: 'ds_clowns' } });
  await handlers.dataMiddleware(malformed, response, () => { throw new Error('Local data must not fall through'); });
  assert.equal(response.statusCode, 400);
});
