const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Local = require('../../platforms/Local');

test('local writes save text as LF and retain binary bytes and JSON string values', async t => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'bi-eol-local-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(scratch)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(scratch).startsWith('bi-eol-local-'));
    await fs.rm(scratch, {recursive: true, force: true});
  });
  const local = new Local(scratch);
  await local.writeFile('/ds_res/file.txt', Buffer.from('first\r\nsecond\r'));
  assert.equal(await fs.readFile(path.join(scratch, 'ds_res/file.txt'), 'utf8'), 'first\nsecond\n');
  const bytes = Buffer.from([0, 13, 10, 0xff]);
  await local.writeFile('/ds_res/file.png', bytes);
  assert.deepEqual(await local.readFile('/ds_res/file.png'), bytes);
  const data = {code: 'first\r\nsecond'};
  await local.writeFile('/ds_res/topic.1/index.json', data);
  assert.deepEqual(await local.readFile('/ds_res/topic.1/index.json'), data);
  await local.writeFile('/ds_res/file.json', Buffer.from('{\r\n  \"code\": \"first\\r\\nsecond\"\r\n}'));
  assert.deepEqual(JSON.parse((await local.readFile('/ds_res/file.json')).toString()), data);
});
