const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const fixture = require('./local-api.fixture');

test('empty lists, locally reserved IDs, chunked creates and partial config edits never contact upstream', async t => {
  const f = await fixture(t);
  assert.deepEqual((await f.request('dashboards')).body, []);
  const reserved = await f.request('dashboard_topics', 'GET', undefined, '?next_id');
  assert.equal(reserved.status, 200);
  const topic = await f.request('dashboard_topics', 'POST', { id: reserved.body.id, title: 'Тема', config: { a: 1 } });
  assert.equal(topic.status, 200);
  const dashboard = await f.request('dashboards', 'POST', { topic_id: topic.body.id, title: 'Dashboard', config: { x: 1, nested: { left: 1, right: 2 } } });
  const dashlet = await f.request('dashlets', 'POST', { dashboard_id: dashboard.body.id, title: 'Widget', config: { saved: true } });
  assert.equal(dashlet.status, 200);
  const edited = await f.request('dashboards', 'PUT', { title: 'Edited', config: { nested: { left: 7 } } }, dashboard.body.id);
  assert.equal(edited.status, 200);
  assert.deepEqual(edited.body.config, { x: 1, nested: { left: 7, right: 2 } });
  assert.equal(edited.body.topic_id, topic.body.id);
  assert.equal((await f.request('dashboards', 'GET', undefined, dashboard.body.id)).body.title, 'Edited');
  assert.equal((await f.request('dashlets', 'PUT', { title: 'Renamed' }, dashlet.body.id)).body.config.saved, true);
  assert.equal(f.upstreamCalls(), 0);
  assert.equal(f.fallthrough(), 0);
  assert.equal(await f.local.checkFileExists(`/ds_clowns/topic.${topic.body.id}/dashboard.${dashboard.body.id}/${dashlet.body.id}.json`), true);
});

test('concurrent local creations allocate unique IDs without any sequence request', async t => {
  const f = await fixture(t);
  const created = await Promise.all(Array.from({ length: 6 }, (_, i) => f.request('dashboard_topics', 'POST', { title: String(i) })));
  assert.ok(created.every(result => result.status === 200));
  assert.equal(new Set(created.map(result => result.body.id)).size, 6);
  assert.equal(f.upstreamCalls(), 0);
});

test('deleting dashboard or topic cascades children; deleting a dashlet cascades nested dashlets', async t => {
  const f = await fixture(t);
  await f.request('dashboard_topics', 'POST', { id: 1, title: 'Parent' });
  await f.request('dashboard_topics', 'POST', { id: 2, parent_id: 1, title: 'Child' });
  await f.request('dashboards', 'POST', { id: 3, topic_id: 2 });
  await f.request('dashlets', 'POST', { id: 4, dashboard_id: 3 });
  await f.request('dashlets', 'POST', { id: 5, dashboard_id: 3, parent_id: 4 });
  await f.request('dashlets', 'POST', { id: 6, dashboard_id: 3 });
  assert.equal((await f.request('dashlets', 'DELETE', undefined, 4)).status, 200);
  assert.deepEqual((await f.request('dashlets')).body.map(x => x.id), [6]);
  assert.equal((await f.request('dashboards', 'DELETE', undefined, 3)).status, 200);
  assert.deepEqual((await f.request('dashlets')).body, []);
  await f.request('dashboards', 'POST', { id: 7, topic_id: 2 });
  await f.request('dashlets', 'POST', { id: 8, dashboard_id: 7 });
  assert.equal((await f.request('dashboard_topics', 'DELETE', undefined, 1)).status, 200);
  assert.deepEqual((await f.request('dashboard_topics')).body, []);
  assert.deepEqual((await f.request('dashboards')).body, []);
  assert.deepEqual((await f.request('dashlets')).body, []);
});

test('YAML format and no-op comments survive UI updates; dashboard move retains child source filenames', async t => {
  const f = await fixture(t);
  await f.write('ds_clowns/topic.1/index.json5', '{title:"one"}');
  await f.write('ds_clowns/topic.2/index.json5', '{title:"two"}');
  const original = '# keep on no-op\ntitle: Before\ntopic_id: 1\nconfig: {a: 1}\n';
  await f.write('ds_clowns/topic.1/dashboard.3/index.yaml', original);
  await f.write('ds_clowns/topic.1/dashboard.3/4.json5', '{title:"child", dashboard_id:3}');
  const unchanged = await f.request('dashboards', 'PUT', { title: 'Before' }, 3);
  assert.equal(unchanged.status, 200);
  // API-only ID must not be added to persisted document on a semantic no-op.
  assert.equal(await fs.readFile(path.join(f.root, 'ds_clowns/topic.1/dashboard.3/index.yaml'), 'utf8'), original);
  const moved = await f.request('dashboards', 'PUT', { topic_id: 2 }, 3);
  assert.equal(moved.status, 200);
  assert.equal(await f.local.checkFileExists('/ds_clowns/topic.1/dashboard.3/index.json'), false);
  assert.equal(await f.local.checkFileExists('/ds_clowns/topic.2/dashboard.3/index.yaml'), true);
  assert.equal(await f.local.checkFileExists('/ds_clowns/topic.2/dashboard.3/4.json5'), true);
});

test('local collection queries order and filter correctly, and parent cycles are rejected', async t => {
  const f = await fixture(t);
  await f.request('dashboard_topics', 'POST', { id: 1, title: 'B', srt: 2 });
  await f.request('dashboard_topics', 'POST', { id: 2, title: 'A', srt: 1, parent_id: 1 });
  const ordered = await f.request('dashboard_topics', 'GET', undefined, '.order_by(srt,title)');
  assert.deepEqual(ordered.body.map(row => row.id), [2, 1]);
  const filtered = await f.request('dashboard_topics', 'GET', undefined, '.filter(parent_id=1).order_by(id)');
  assert.deepEqual(filtered.body.map(row => row.id), [2]);
  assert.equal((await f.request('dashboard_topics', 'PUT', { parent_id: 2 }, 1)).status, 400);
  assert.equal((await f.request('dashboard_topics', 'GET', undefined, 1)).body.parent_id, undefined);
});
