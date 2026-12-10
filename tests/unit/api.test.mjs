import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker, { parseCode } from '../../api/src/worker.js';
import { MemoryBucket } from '../../scripts/lib/memory-bucket.mjs';

process.env.SHEET_SECRET = 'unit-secret';
const { codeFor, parseCode: nodeParse } = await import('../../scripts/lib/token.mjs');
const png = fs.readFileSync(new URL('../cases/pet/drawing.png', import.meta.url));

function setup() {
  const dispatched = [];
  const env = { BUCKET: new MemoryBucket(), SHEET_SECRET: 'unit-secret', BUILD_SECRET: 'b', ADMIN_KEY: 'a', SHEETS_ISSUED: '1-400', SITE_ORIGIN: 'https://example.github.io', dispatch: (id) => dispatched.push(id) };
  const call = async (method, p, { body, headers = {} } = {}) => {
    const r = await worker.fetch(new Request('https://api.test' + p, { method, body, headers }), env);
    const type = r.headers.get('content-type') || '';
    return { status: r.status, headers: r.headers, body: type.includes('json') ? await r.json() : await r.text() };
  };
  return { env, call, dispatched };
}
const B = { Authorization: 'Bearer b' };

test('printed codes (Node) are accepted by the Worker, forged and unissued ones are not', async () => {
  const env = { SHEET_SECRET: 'unit-secret', SHEETS_ISSUED: '1-400' };
  assert.equal(await parseCode(env, codeFor('SAT-0042')), 'SAT-0042');
  assert.equal(nodeParse(codeFor('SAT-0042')), 'SAT-0042');
  assert.equal(await parseCode(env, 'SAT-0042-AAAAAAAA'), null);
  assert.equal(await parseCode(env, codeFor('SAT-0401')), null, 'outside the printed range');
  assert.equal(await parseCode({ ...env, SHEET_SECRET: 'other' }, codeFor('SAT-0042')), null);
});

test('submit: stores the drawing, queues a build, one shot per sheet', async () => {
  const { call, dispatched } = setup();
  const code = codeFor('SAT-0007');
  assert.equal((await call('GET', `/api/sheet/${code}`)).body.state, 'empty');
  const r = await call('POST', `/api/submit/${code}`, { body: png, headers: { 'Content-Type': 'image/png', 'X-Handle': '@orbit-ola' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://example.github.io');
  assert.deepEqual(dispatched, ['SAT-0007']);
  const s = (await call('GET', `/api/sheet/${code}`)).body;
  assert.equal(s.state, 'queued');
  assert.equal(s.handle, '@orbit-ola');
  assert.equal((await call('POST', `/api/submit/${code}`, { body: png })).status, 409);
  const meta = (await call('GET', '/internal/sheet/SAT-0007/meta.json', { headers: B })).body;
  assert.deepEqual(meta, { id: 'SAT-0007', handle: 'orbit-ola' });
});

test('submit rejects forged codes, bad handles, non-PNG bodies', async () => {
  const { call, dispatched } = setup();
  assert.equal((await call('POST', '/api/submit/SAT-0007-AAAAAAAA', { body: png })).status, 404);
  assert.equal((await call('POST', `/api/submit/${codeFor('SAT-0007')}`, { body: png, headers: { 'X-Handle': 'no spaces' } })).status, 400);
  assert.equal((await call('POST', `/api/submit/${codeFor('SAT-0007')}`, { body: 'GIF89a nope' })).status, 400);
  assert.deepEqual(dispatched, []);
});

test('failed builds can be resubmitted', async () => {
  const { call } = setup();
  const code = codeFor('SAT-0008');
  await call('POST', `/api/submit/${code}`, { body: png });
  await call('POST', '/internal/state/SAT-0008', { body: JSON.stringify({ state: 'failed', error: 'x' }), headers: B });
  assert.equal((await call('POST', `/api/submit/${code}`, { body: png })).status, 200);
});

test('runner endpoints: secret required, state patch whitelisted, app served sandboxed', async () => {
  const { call } = setup();
  const code = codeFor('SAT-0009');
  await call('POST', `/api/submit/${code}`, { body: png });
  assert.equal((await call('PUT', '/internal/sheet/SAT-0009/index.html', { body: '<p>hi' })).status, 401);
  assert.equal((await call('PUT', '/internal/sheet/SAT-0009/evil.js', { body: 'x', headers: B })).status, 404);
  assert.equal((await call('PUT', '/internal/sheet/SAT-0009/index.html', { body: '<p>hi', headers: B })).status, 200);
  const st = await call('POST', '/internal/state/SAT-0009', { body: JSON.stringify({ state: 'done', title: 'Hi', hidden: false, handle: '@mallory' }), headers: B });
  assert.equal(st.body.state, 'done');
  assert.equal(st.body.handle, null, 'handle cannot be changed by the runner');
  const app = await call('GET', `/app/${code}`);
  assert.equal(app.body, '<p>hi');
  assert.match(app.headers.get('content-security-policy'), /^sandbox allow-scripts allow-pointer-lock; default-src 'none'/);
  assert.equal((await call('GET', '/app/SAT-0009-AAAAAAAA')).status, 404);
});

test('admin: hide takes an app offline, retry re-dispatches; reveal flag', async () => {
  const { call, dispatched } = setup();
  const code = codeFor('SAT-0010');
  await call('POST', `/api/submit/${code}`, { body: png });
  await call('PUT', '/internal/sheet/SAT-0010/index.html', { body: '<p>hi', headers: B });
  assert.equal((await call('POST', '/admin/SAT-0010/hide')).status, 403);
  assert.equal((await call('POST', '/admin/SAT-0010/hide?key=a')).status, 200);
  assert.equal((await call('GET', `/app/${code}`)).status, 404);
  await call('POST', '/admin/SAT-0010/retry?key=a');
  assert.deepEqual(dispatched, ['SAT-0010', 'SAT-0010']);
  assert.equal((await call('GET', '/api/config')).body.revealed, false);
  await call('POST', '/internal/reveal', { body: JSON.stringify({ revealed: true }), headers: B });
  assert.equal((await call('GET', '/api/config')).body.revealed, true);
  const list = (await call('GET', '/admin?key=a')).body;
  assert.equal(list.sheets[0].id, 'SAT-0010');
  assert.equal(list.sheets[0].hidden, true);
});

test('a dispatch failure is recorded, not lost', async () => {
  const { env, call } = setup();
  env.dispatch = () => { throw new Error('GitHub said no'); };
  const code = codeFor('SAT-0011');
  assert.equal((await call('POST', `/api/submit/${code}`, { body: png })).status, 200);
  const list = (await call('GET', '/internal/list', { headers: B })).body;
  assert.equal(list.sheets[0].dispatchError, 'GitHub said no');
});
