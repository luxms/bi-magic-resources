const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs').promises;
const path = require('path');
const fixture = require('./restore.fixture');

async function mapped(f, name, sources) {
  await f.put(`dist/ds_test/${name}.js`, `compiled\n//# sourceMappingURL=${path.posix.basename(name)}.js.map`);
  await f.put(`dist/ds_test/${name}.js.map`, JSON.stringify({version: 3, file: `ds_test/${name}.js`, sources: sources.map(s => s[0]), sourcesContent: sources.map(s => s[1])}));
}

test('multi-source webpack map restores entry, dependency and original nested Sass without loader wrappers', async t => {
  const f = await fixture(t);
  const style = '.foo { color: red; }';
  const nested = JSON.stringify({version:3, sources:['webpack://./src/ds_test/style.scss'],sourcesContent:[style]});
  await mapped(f, 'widget', [
    ['webpack://app/./src/ds_test/widget.tsx', "import './style.scss'; import {n} from './model'; export default n;"],
    ['webpack://app/./src/ds_test/model.ts', 'export const n: number = 1;'],
    ['webpack://app/./src/ds_test/style.scss', `___CSS_LOADER_EXPORT___.push([module.id, "css", "",${nested}]);`],
    ['webpack://app/./src/ds_test/style.scss?abcd', 'import API from "style-loader/dist/runtime/foo";'],
    ['webpack://app/./node_modules/react/index.js', 'module.exports = React;'],
  ]);
  await f.run();
  assert.equal(await f.read('src/ds_test/style.scss'), style);
  const metadata = JSON.parse(await f.read('src/ds_test/.bi-build.json'));
  assert.deepEqual(metadata.entries, ['widget.tsx']);
  assert.deepEqual(metadata.bundledSources, ['model.ts', 'style.scss', 'widget.tsx']);
  await assert.rejects(f.read('src/ds_test/widget.js'), {code:'ENOENT'});
  await f.put('src/ds_test/model.ts', 'local edit');
  await f.run();
  assert.equal(await f.read('src/ds_test/model.ts'), 'local edit');
});

for (const source of ['webpack://app/./src/ds_test/../../escape.ts', 'webpack://app/./src/ds_other/widget.tsx']) test(`unsafe/cross-atlas source keeps bundle: ${source}`, async t => {
  const f = await fixture(t);
  await mapped(f, 'widget', [[source, 'export default 1;']]);
  await f.run();
  assert.match(await f.read('src/ds_test/widget.js'), /compiled/);
});

test('shared source outside an atlas is restored without entering atlas build metadata', async t => {
  const f = await fixture(t);
  await mapped(f, 'widget', [
    ['webpack:///./src/ds_test/widget.tsx', "import value from '../shared/model'; import '../shared/style.scss'; export default value;"],
    ['webpack:///./src/shared/model.ts', 'export default 1;'],
    ['webpack:///./src/shared/style.scss', '.shared { color: red; }'],
  ]);
  await f.run();
  assert.equal(await f.read('src/shared/model.ts'), 'export default 1;');
  assert.equal(await f.read('src/shared/style.scss'), '.shared { color: red; }');
  const metadata = JSON.parse(await f.read('src/ds_test/.bi-build.json'));
  assert.deepEqual(metadata.entries, ['widget.tsx']);
  assert.deepEqual(metadata.bundledSources, ['widget.tsx']);
});

test('different versions of shared sources from multiple bundles fail atomically', async t => {
  const f = await fixture(t);
  for (const name of ['one', 'two']) await mapped(f, name, [
    [`webpack:///./src/ds_test/${name}.tsx`, 'export default 1;'],
    ['webpack:///./src/ds_test/model.ts', `export default '${name}';`],
  ]);
  await assert.rejects(f.run(), /source collision/);
  await assert.rejects(f.read('src/ds_test/one.tsx'), {code:'ENOENT'});
});

test('incomplete style map retains executable JS rather than writing loader code as SCSS', async t => {
  const f = await fixture(t);
  await mapped(f, 'widget', [
    ['webpack:///./src/ds_test/widget.tsx', "import './style.scss';"],
    ['webpack:///./src/ds_test/style.scss', '___CSS_LOADER_EXPORT___.push([module.id, "css"]);'],
  ]);
  await f.run();
  assert.match(await f.read('src/ds_test/widget.js'), /compiled/);
  await assert.rejects(f.read('src/ds_test/style.scss'), {code:'ENOENT'});
});

test('missing imported source or bundled dependency leaves original JS/map intact', async t => {
  const f = await fixture(t);
  await mapped(f, 'widget', [['webpack:///./src/ds_test/widget.tsx', "import './missing';"]]);
  await f.run();
  assert.match(await f.read('src/ds_test/widget.js'), /compiled/);
  await mapped(f, 'widget', [
    ['webpack:///./src/ds_test/widget.tsx', 'export default 1;'],
    ['webpack:///./node_modules/nonexistent-map-dependency/index.js', 'module.exports = 1;'],
  ]);
  await f.run();
  assert.match(await f.read('src/ds_test/widget.js'), /compiled/);
  await assert.rejects(f.read('src/ds_test/widget.tsx'), {code:'ENOENT'});
});

test('Sass @use requires the original partial before replacing the working bundle', async t => {
  const f = await fixture(t);
  await mapped(f, 'widget', [
    ['webpack:///./src/ds_test/widget.tsx', "import './style.scss';"],
    ['webpack:///./src/ds_test/style.scss', "@use './colors'; .a { color: colors.$red; }"],
  ]);
  await f.run();
  assert.match(await f.read('src/ds_test/widget.js'), /compiled/);
  await assert.rejects(f.read('src/ds_test/style.scss'), {code:'ENOENT'});
});

test('project directory named webpack is restored rather than discarded as runtime', async t => {
  const f = await fixture(t);
  await mapped(f, 'widget', [
    ['webpack://app/./src/ds_test/widget.tsx', "import {n} from './webpack/helper'; export default n;"],
    ['webpack://app/./src/ds_test/webpack/helper.ts', 'export const n = 1;'],
    ['webpack://app/webpack/bootstrap', 'runtime implementation'],
  ]);
  await f.run();
  assert.equal(await f.read('src/ds_test/webpack/helper.ts'), 'export const n = 1;');
  await assert.rejects(f.read('src/ds_test/widget.js'), {code:'ENOENT'});
});

test('installed package with subpath-only exports does not require a root export', async t => {
  const f = await fixture(t);
  await fs.unlink(path.join(f.root, 'node_modules'));
  await f.put('node_modules/subpath-only/package.json', JSON.stringify({name:'subpath-only', exports:{'./feature':'./internal.js'}}));
  await f.put('node_modules/subpath-only/internal.js', 'module.exports = 1;');
  await mapped(f, 'widget', [
    ['webpack://app/./src/ds_test/widget.tsx', "import n from 'subpath-only/feature'; export default n;"],
    ['webpack://app/./node_modules/subpath-only/internal.js', 'module.exports = 1;'],
  ]);
  await f.run();
  assert.match(await f.read('src/ds_test/widget.tsx'), /subpath-only\/feature/);
  await assert.rejects(f.read('src/ds_test/widget.js'), {code:'ENOENT'});
});
