const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../../../lib/config');
const auth = require('../../../lib/auth');
const middleware = require('../../../server/middlewares/auth-middleware');

test('dev middleware forwards cookie on first page and scopes the local cookie to root', async () => {
  const session = 'test-browser-session';
  config.OPTIONS_CACHE = {session};
  auth._setBaseUrl('https://localhost');
  auth.COOKIE_JAR.setCookieSync(`LuxmsBI-User-Session=${session}; Path=/`, auth.BASE_URL);
  const req = {url: '/', headers: {}}, res = {};
  let next = false;
  middleware(req, res, () => { next = true; });
  assert.equal(next, true);
  assert.equal(req.headers.cookie, `LuxmsBI-User-Session=${session}`);
  auth.LOGIN_PROMISE = Promise.resolve({id: 42});
  const headers = {};
  await new Promise(resolve => middleware({url: '/api/auth/check', headers: {}}, {
    setHeader(key, value) { headers[key] = value; },
    end(body) { assert.equal(JSON.parse(body).id, 42); resolve(); },
  }, () => {}));
  assert.equal(headers['Set-Cookie'], `LuxmsBI-User-Session=${session}; Path=/; HttpOnly; SameSite=Lax`);
});
