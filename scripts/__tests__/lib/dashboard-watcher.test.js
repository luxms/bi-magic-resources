const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDashboardPath, makeDashboardRtMessage } = require('../../lib/dashboard-watcher');

test('dev watcher emits the same entity messages for each physical config format', () => {
  for (const extension of ['json', 'json5', 'yaml', 'yml']) {
    assert.deepEqual(parseDashboardPath(`ds_clowns/topic.2/index.${extension}`), { kind: 'topic', schema: 'ds_clowns', id: 2 });
    const parsed = parseDashboardPath(`ds_clowns/topic.2/dashboard.3/4.${extension}`);
    assert.deepEqual(parsed, { kind: 'dashlet', schema: 'ds_clowns', id: 4, dashboard_id: 3 });
    assert.equal(makeDashboardRtMessage('change', parsed, { title: 'hello' })[0].payload.config.title, 'hello');
    assert.deepEqual(makeDashboardRtMessage('unlink', parsed)[0].payload, { id: 4, dashboard_id: 3 });
  }
});
