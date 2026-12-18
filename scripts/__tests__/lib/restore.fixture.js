const fs = require('fs').promises;
const os = require('os');
const path = require('path');
const { restore } = require('../../lib/restore');
const {FORMAT} = require('../../lib/artifact-manifest');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bi-restore-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.symlink(path.resolve(__dirname, '../../../node_modules'), path.join(root, 'node_modules'));
  const put = async (name, content) => {
    await fs.mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await fs.writeFile(path.join(root, name), content);
  };
  const read = name => fs.readFile(path.join(root, name), 'utf8');
  const run = opts => restore({ rootDir: root, server: 'http://test', log() {}, ...opts });
  const pack = artifacts => put('dist/ds_test/_sources.json', JSON.stringify({ format: FORMAT, version: 1, artifacts }));
  return { root, put, read, run, pack };
}

module.exports = fixture;
