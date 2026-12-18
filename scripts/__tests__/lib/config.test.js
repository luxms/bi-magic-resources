const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../../lib/config');

test('boolean CLI and environment options honor false and zero', t => {
  const originalArgv = process.argv;
  const originalCache = config.OPTIONS_CACHE;
  const envNames = ['BI_FORCE', 'BI_RESOURCES', 'BI_NO_REMOVE'];
  const originalEnv = Object.fromEntries(envNames.map(name => [name, process.env[name]]));
  t.after(() => {
    process.argv = originalArgv;
    config.OPTIONS_CACHE = originalCache;
    for (const name of envNames) {
      if (originalEnv[name] === undefined) delete process.env[name];
      else process.env[name] = originalEnv[name];
    }
  });

  process.argv = ['node', 'scripts/_pull.js', '--force=false', '--resources=0', '--no-remove=FALSE'];
  config.OPTIONS_CACHE = {};
  assert.equal(config.getForce(), false);
  assert.equal(config.hasResources(), false);
  assert.equal(config.hasNoRemove(), false);

  process.argv = ['node', 'scripts/_pull.js', '--force'];
  config.OPTIONS_CACHE = {};
  assert.equal(config.getForce(), true);

  process.argv = ['node', 'scripts/_pull.js', '--force=0'];
  config.OPTIONS_CACHE = {};
  assert.equal(config.getForce(), false);

  process.argv = ['node', 'scripts/_pull.js'];
  process.env.BI_FORCE = 'false';
  process.env.BI_RESOURCES = '0';
  process.env.BI_NO_REMOVE = 'FALSE';
  config.OPTIONS_CACHE = {};
  assert.equal(config.getForce(), false);
  assert.equal(config.hasResources(), false);
  assert.equal(config.hasNoRemove(), false);
});

test('session config takes precedence, masks logs, and supports CLI/environment values', () => {
  const session = 'test-browser-session';
  const baseUrl = 'https://localhost';
  config.OPTIONS_CACHE = {};
  config.AUTH_CONFIG_CACHE = {session, jwt: 'ignored-token', insecureSessionTls: false};
  assert.equal(config.getAuthConfig().SESSION, session);
  assert.equal(config.getJWT(), '');
  assert.equal(config.getOption('insecureSessionTls'), false);
  config.OPTIONS_CACHE.server = baseUrl;
  config.CONFIG_CACHE = {};
  const lines = [], log = console.log;
  console.log = (...args) => lines.push(args.join(' '));
  try { config.logAuthParams(); } finally { console.log = log; }
  assert.ok(!lines.join('\n').includes(session));
  const args = process.argv;
  process.argv = ['node', 'test', '--session=cli-session', '--insecure-session-tls=false'];
  try {
    config.OPTIONS_CACHE = {};
    assert.equal(config.getAuthConfig().SESSION, 'cli-session');
    assert.equal(config.getOption('insecureSessionTls'), 'false');
  } finally { process.argv = args; }
  const previous = process.env.BI_SESSION;
  process.env.BI_SESSION = 'env-session';
  try { config.OPTIONS_CACHE = {}; assert.equal(config.getAuthConfig().SESSION, 'env-session'); }
  finally {
    if (previous === undefined) delete process.env.BI_SESSION; else process.env.BI_SESSION = previous;
    config.OPTIONS_CACHE = {};
  }
});
