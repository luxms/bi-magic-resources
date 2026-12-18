const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const SourceLocal = require('../../../platforms/SourceLocal');
const { createDashboardMiddlewares } = require('../../../server/middlewares/dashboard-middleware');
const { createCubeMiddlewares } = require('../../../server/middlewares/cube-middleware');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'local-config-api-'));
  await fs.mkdir(path.join(root, 'ds_clowns'));
  const local = new SourceLocal(root);
  let upstreamCalls = 0;
  const forbidden = new Proxy({}, { get() { return () => { upstreamCalls++; throw new Error('Unexpected remote call'); }; } });
  const dashboards = createDashboardMiddlewares({ local });
  const cubes = createCubeMiddlewares({ local, server: { cubes: forbidden, dashboards: forbidden } });
  const routes = { dashboard_topics: dashboards.topicMiddleware, dashboards: dashboards.dashboardMiddleware,
    dashlets: dashboards.dashletMiddleware, cubes: cubes.cubeMiddleware, dimensions: cubes.dimensionMiddleware };
  let fallthrough = 0;
  const server = http.createServer((req, res) => {
    const match = req.url.match(/^\/api\/db\/(\w+)\.(dashboard_topics|dashboards|dashlets|cubes|dimensions)(?=\/|\?|$)(.*)$/);
    if (!match) { res.statusCode = 404; res.end(); return; }
    req.params = { schema_name: match[1] };
    req.url = match[3] || '/';
    routes[match[2]](req, res, () => { fallthrough++; res.statusCode = 418; res.end('upstream'); });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await fs.rm(root, { recursive: true, force: true }); });
  const request = (table, method = 'GET', body, suffix = '', schema = 'ds_clowns', split = true) => new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: server.address().port, path: `/api/db/${schema}.${table}/${suffix}`, method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        let json;
        try { json = JSON.parse(text); } catch (_) { json = text; }
        resolve({ status: res.statusCode, body: json });
      });
    });
    req.on('error', reject);
    if (body === undefined) req.end();
    else {
      const bytes = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
      if (split && bytes.length > 1) {
        const midpoint = Math.floor(bytes.length / 2);
        req.write(bytes.subarray(0, midpoint));
        setImmediate(() => req.end(bytes.subarray(midpoint)));
      } else req.end(bytes);
    }
  });
  const write = async (relative, content) => { const file = path.join(root, relative); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, content); };
  return { local, root, request, write, upstreamCalls: () => upstreamCalls, fallthrough: () => fallthrough };
}

module.exports = fixture;
