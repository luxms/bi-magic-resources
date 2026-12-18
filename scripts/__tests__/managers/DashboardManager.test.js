const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const fixture = require('../platforms/SourceLocal.fixture');

test('manager canonical paths create/read/update/delete JSON5 configs with .json filenames in src', async t => {
  const { local, directory } = await fixture(t);
  await local.dashboards.createTopic({ schemaName: 'ds_clowns', id: 7, content: { title: 'Topic' } });
  await local.dashboards.createDashboard({ schemaName: 'ds_clowns', topicId: 7, id: 8, content: { title: 'Dashboard' } });
  await local.dashboards.createDashlet({ schemaName: 'ds_clowns', topicId: 7, dashboardId: 8, id: 9, content: { title: 'Widget' } });
  const logical = '/ds_clowns/topic.7/dashboard.8/9.json';
  assert.equal(await local.checkFileExists(logical), true);
  assert.equal(await local.checkFileExists(logical.slice(1)), true);
  assert.match(await fs.readFile(path.join(directory, logical.slice(1)), 'utf8'), /title:/);
  assert.equal((await local.dashboards.getDashboards('ds_clowns'))[0].content.title, 'Dashboard');
  assert.equal((await local.dashboards.getDashlets('ds_clowns'))[0].content.title, 'Widget');
  await local.dashboards.updateContent(logical, { title: 'Updated' });
  assert.deepEqual(await local.readFile(logical), { title: 'Updated' });
  await local.dashboards.deleteContent(logical);
  assert.equal(await local.checkFileExists(logical), false);
  assert.equal(await local.readFile(logical), null);
});
