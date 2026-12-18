const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {parseConfig} = require('../../lib/config-codec');
const SourceLocal = require('../../platforms/SourceLocal');
const fixture = require('./SourceLocal.fixture');

test('new topic and cube .json files use JSON5 and preserve exact comments on no-op writes', async t => {
  const { local, directory, write } = await fixture(t);
  for (const name of ['ds_test/topic.1/index.json', 'ds_test/.cubes/source.sales.json']) {
    await local.writeFile(name, { title: 'Hello' });
    assert.match(await fs.readFile(path.join(directory, name), 'utf8'), /title: 'Hello'/);
    await assert.rejects(fs.stat(path.join(directory, name + '5')), { code: 'ENOENT' });
    const original = '// handwritten\n{ title: "Hello", }\n';
    await write(name, original);
    await local.writeFile(name, { title: 'Hello' });
    assert.equal(await fs.readFile(path.join(directory, name), 'utf8'), original);
  }
});

test('explicit new JSON5 and YAML config paths retain their extensions', async t => {
  const { local, directory } = await fixture(t);
  for (const extension of ['json5', 'yaml', 'yml']) {
    const name = `ds_test/topic.1/${extension}.${extension}`;
    await local.writeFile(name, { title: 'Hello' });
    assert.deepEqual(parseConfig(await fs.readFile(path.join(directory, name), 'utf8'), name), { title: 'Hello' });
  }
});

test('resource JSON/JSON5/YAML keep their names and exact bytes independently, while metadata stays private', async t => {
  const { local, directory, write } = await fixture(t);
  const originals = {
    'theme.json': '{ "raw": true }\r\n',
    'theme.json5': '// untouched\n{ raw: true, }\n',
    'theme.yaml': '# untouched\nraw: true\n',
    'theme.yml': 'not even valid: [yaml',
    'package.json': '{"name":"widget"}',
    'topic.custom/index.json5': 'not a config: leave bytes alone',
  };
  for (const [relative, original] of Object.entries(originals)) {
    await local.writeFile('/ds_clowns/' + relative, Buffer.from(original));
    const read = await local.readFile('/ds_clowns/' + relative);
    assert.ok(Buffer.isBuffer(read));
    assert.equal(read.toString(), original);
    assert.equal(await fs.readFile(path.join(directory, 'ds_clowns', relative), 'utf8'), original);
  }
  await write('ds_clowns/.bi-build.json', '{}');
  await write('ds_clowns/_sources.json', '{}');
  assert.deepEqual((await local.getFiles('ds_clowns')).sort(), Object.keys(originals).sort());
  // The resource manager receives byte content too, so object serialization cannot leak here.
  assert.equal((await local.resources.getContent('/ds_clowns/theme.json5')).toString(), originals['theme.json5']);
  await local.resources.updateContent('/ds_clowns/theme.yaml', '# changed\nraw: false\n');
  assert.equal((await local.readFile('/ds_clowns/theme.yaml')).toString(), '# changed\nraw: false\n');
  await local.deleteFile('/ds_clowns/theme.json');
  assert.equal(await local.checkFileExists('/ds_clowns/theme.json'), false);
  assert.equal(await local.checkFileExists('/ds_clowns/theme.json5'), true);
});

test('duplicate output configs fail enumeration and every canonical operation', async t => {
  const { local, write } = await fixture(t);
  await write('ds_clowns/topic.1/index.json5', '{a:1}');
  await write('ds_clowns/topic.1/index.yaml', 'a: 1\n');
  const logical = '/ds_clowns/topic.1/index.json';
  for (const action of [() => local.getFiles('ds_clowns'), () => local.readFile(logical),
    () => local.writeFile(logical, {}), () => local.checkFileExists(logical), () => local.deleteFile(logical)]) {
    await assert.rejects(action, /Multiple sources/);
  }
});

test('invalid existing config errors rather than appearing absent or being overwritten', async t => {
  const { local, directory, write } = await fixture(t);
  await write('ds_clowns/topic.1/index.json5', '{invalid');
  await assert.rejects(local.readFile('/ds_clowns/topic.1/index.json'), /Invalid config/);
  await assert.rejects(local.writeFile('/ds_clowns/topic.1/index.json', {}), /Invalid config/);
  assert.equal(await fs.readFile(path.join(directory, 'ds_clowns/topic.1/index.json5'), 'utf8'), '{invalid');
  await assert.rejects(local.writeFile('../escape.txt', 'bad'), /Invalid source path/);
});

test('source operations reject ancestor symlinks without touching the outside file', async t => {
  const { local, directory, write } = await fixture(t);
  await write('outside/index.json5', '{safe: true}');
  await fs.mkdir(path.join(directory, 'ds_clowns'));
  await fs.symlink(path.join(directory, 'outside'), path.join(directory, 'ds_clowns/topic.1'));
  const logical = '/ds_clowns/topic.1/index.json';
  for (const action of [() => local.readFile(logical), () => local.writeFile(logical, {}),
    () => local.deleteFile(logical), () => local.checkFileExists(logical),
    () => local.getFiles('ds_clowns/topic.1')]) {
    await assert.rejects(action, /Symlinks/);
  }
  assert.equal(await fs.readFile(path.join(directory, 'outside/index.json5'), 'utf8'), '{safe: true}');
});

test('existing JSON5 comments survive semantic no-op and mixed-case extensions resolve', async t => {
  const { local, directory, write } = await fixture(t);
  const source = '// retained comment\n{title: \'Hello\', config: {},}\n';
  await write('ds_clowns/topic.1/index.JSON5', source);
  const logical = '/ds_clowns/topic.1/index.json';
  await local.writeFile(logical, { config: {}, title: 'Hello' });
  assert.equal(await fs.readFile(path.join(directory, 'ds_clowns/topic.1/index.JSON5'), 'utf8'), source);
  assert.deepEqual(await local.getFiles('ds_clowns'), ['topic.1/index.json']);
});

test('an explicitly symlinked source root is rejected', async t => {
  const { directory, write } = await fixture(t);
  await write('real/ds_clowns/topic.1/index.json5', '{title: "unchanged"}');
  const alias = path.join(directory, 'linked-src');
  await fs.symlink(path.join(directory, 'real'), alias);
  const local = new SourceLocal(alias);
  await assert.rejects(local.readFile('/ds_clowns/topic.1/index.json'), /Symlinks/);
  await assert.rejects(local.getFiles('ds_clowns'), /Symlinks/);
});
