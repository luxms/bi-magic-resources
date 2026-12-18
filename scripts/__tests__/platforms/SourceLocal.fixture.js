const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const SourceLocal = require('../../platforms/SourceLocal');

async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bi-source-config-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const local = new SourceLocal(directory);
  const write = async (name, text) => {
    const file = path.join(directory, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
  };
  return { directory, local, write };
}

module.exports = fixture;
