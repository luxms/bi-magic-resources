const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const https = require('node:https');
const selfsigned = require('selfsigned');
const config = require('../../lib/config');
const auth = require('../../lib/auth');
const Server = require('../../platforms/Server');

let server, baseUrl;
let requests = [];
let response = {status: 200, body: {id: 42}};
const session = 'test-browser-session';
before(async () => {
  const pems = selfsigned.generate([{name: 'commonName', value: 'localhost'}], {
    keySize: 2048,
    days: 1,
    algorithm: 'sha256',
  });
  server = https.createServer({key: pems.private, cert: pems.cert}, (req, res) => {
    requests.push({url: req.url, cookie: req.headers.cookie, method: req.method});
    req.resume();
    res.writeHead(response.status, {'Content-Type': 'application/json', ...(response.headers || {})});
    res.end(typeof response.body === 'string' ? response.body : JSON.stringify(response.body));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `https://127.0.0.1:${server.address().port}`;
  config.OPTIONS_CACHE = {session, insecureSessionTls: true};
  auth._setBaseUrl(baseUrl);
});
after(async () => {
  if (!server) return;
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
});

test('browser session authenticates and works for resource reads and writes', async () => {
  response = {status: 200, body: {id: 42}};
  assert.equal((await auth._getAuthenticationMethod()).id, 42);
  assert.equal(auth.getCookies(), `LuxmsBI-User-Session=${session}`);
  const platform = new Server();
  await platform.readFile('api/test');
  await platform.writeFile('api/test', {test: true});
  await platform.updateFile('api/test', 'test');
  await platform.deleteFile('api/test');
  assert.deepEqual(requests.slice(-4).map(r => r.method), ['GET', 'POST', 'PUT', 'DELETE']);
  assert.ok(requests.every(r => r.cookie === `LuxmsBI-User-Session=${session}`));
  const count = requests.length;
  await auth.logout();
  assert.equal(requests.length, count, 'imported browser session must not be logged out');
});

test('session check rejects redirects, expired sessions and HTML login pages', async () => {
  for (const reply of [
    {status: 302, headers: {Location: baseUrl + '/sso'}, body: {}},
    {status: 401, body: {}},
    {status: 200, body: '<html>SSO</html>'},
    {status: 200, body: {}},
  ]) {
    response = reply;
    const count = requests.length;
    await assert.rejects(auth._loginWithSession(session));
    assert.equal(requests.length, count + 1);
  }
  response = {status: 302, headers: {Location: baseUrl + '/sso'}, body: {}};
  const count = requests.length;
  await assert.rejects(new Server().readFile('api/test'));
  assert.equal(requests.length, count + 1, 'sync must not follow redirects either');
});

test('TLS bypass is explicit, and insecure HTTP or malformed cookies are rejected', async () => {
  response = {status: 200, body: {id: 42}};
  for (const value of [false, 'false', '0']) {
    config.OPTIONS_CACHE.insecureSessionTls = value;
    await assert.rejects(auth._loginWithSession(session), /certificate/i);
  }
  config.OPTIONS_CACHE.insecureSessionTls = true;
  auth._setBaseUrl(baseUrl.replace('https:', 'http:'));
  await assert.rejects(auth._loginWithSession(session), /HTTPS/);
  auth._setBaseUrl(baseUrl);
  await assert.rejects(auth._loginWithSession('bad; cookie'), /Invalid session/);
});
