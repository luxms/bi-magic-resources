const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const fixture = require('../platforms/SourceLocal.fixture');

test('cube canonical paths preserve existing YAML and semantic no-op preserves exact comments', async t => {
  const { local, directory, write } = await fixture(t);
  const physical = 'ds_clowns/.cubes/source.sales.yaml';
  const original = '# handwritten\nsource_ident: source\nname: sales\ndimensions: []\n';
  await write(physical, original);
  const logical = local.cubes.createPath('ds_clowns', 'source.sales');
  assert.deepEqual(await local.cubes.enumerate('ds_clowns'), [logical]);
  const content = await local.cubes.getContent(logical);
  await local.cubes.updateContent(logical, content);
  assert.equal(await fs.readFile(path.join(directory, physical), 'utf8'), original);
  await local.cubes.updateContent(logical, { ...content, title: 'Sales' });
  assert.equal((await local.cubes.getContent(logical)).title, 'Sales');
  assert.equal(await local.checkFileExists('ds_clowns/.cubes/source.sales.json5'), true);
  assert.equal(await fs.stat(path.join(directory, physical)).then(() => true), true);
  await assert.rejects(fs.stat(path.join(directory, 'ds_clowns/.cubes/source.sales.json5')), { code: 'ENOENT' });
  await local.cubes.deleteContent(logical);
  assert.equal(await local.checkFileExists(logical), false);
});
