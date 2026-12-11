import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import worker, { parseCode } from '../../api/src/worker.js';
import { fsStore } from '../../scripts/lib/fs-store.mjs';

process.env.SHEET_SECRET = 'unit-secret';
const { codeFor, parseCode: nodeParse } = await import('../../scripts/lib/token.mjs');
const png = fs.readFileSync(new URL('../cases/pet/drawing.png', import.meta.url));

function setup() {
  const dispatched = [];
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'ar-api-'));
  const store = fsStore(repo, { dispatch: (id) => dispatched.push(id) });
  const env = { store, SHEET_SECRET: 'unit-secret', ADMIN_KEY: 'a', SHEETS_ISSUED: '1-400', SITE_ORIGIN: 'https://example.github.io, https://example.org' };
  const call = async (method, p, { body, headers = {} } = {}) => {
    const r = await worker.fetch(new Request('https://api.test' + p, { method, body, headers }), env);
    const type = r.headers.get('content-type') || '';
    return { status: r.status, headers: r.headers, body: type.includes('json') ? await r.json() : await r.text() };
  };
  const state = (id) => JSON.parse(fs.readFileSync(path.join(repo, 'gallery', id, 'state.json'), 'utf8'));
  const put = (id, f, content) => { fs.mkdirSync(path.join(repo, 'gallery', id), { recursive: true }); fs.writeFileSync(path.join(repo, 'gallery', id, f), content); };
  return { env, call, dispatched, repo, store, state, put };
}

test('printed codes (Node) are accepted by the Worker, forged and unissued ones are not', async () => {
  const env = { SHEET_SECRET: 'unit-secret', SHEETS_ISSUED: '1-400' };
  assert.equal(await parseCode(env, codeFor('SAT-0042')), 'SAT-0042');
  assert.equal(nodeParse(codeFor('SAT-0042')), 'SAT-0042');
  assert.equal(await parseCode(env, 'SAT-0042-AAAAAAAA'), null);
  assert.equal(await parseCode(env, codeFor('SAT-0401')), null, 'outside the printed range');
  assert.equal(await parseCode({ ...env, SHEET_SECRET: 'other' }, codeFor('SAT-0042')), null);
});

test('submit: drawing + state in one commit, build dispatched, one shot per sheet', async () => {
  const { call, dispatched, repo, store, state } = setup();
  const code = codeFor('SAT-0007');
  assert.equal((await call('GET', `/api/sheet/${code}`)).body.state, 'empty');
  const r = await call('POST', `/api/submit/${code}`, { body: png, headers: { 'Content-Type': 'image/png', 'X-Handle': '@orbit-ola' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://example.github.io');
  const r2 = await call('GET', `/api/sheet/${code}`, { headers: { Origin: 'https://example.org' } });
  assert.equal(r2.headers.get('access-control-allow-origin'), 'https://example.org', 'second allowed origin is echoed');
  const r3 = await call('GET', `/api/sheet/${code}`, { headers: { Origin: 'https://evil.test' } });
  assert.equal(r3.headers.get('access-control-allow-origin'), 'https://example.github.io');
  assert.deepEqual(dispatched, ['SAT-0007']);
  assert.deepEqual(store.commits, [{ message: 'SAT-0007: new drawing by @orbit-ola', files: ['gallery/SAT-0007/drawing.png', 'gallery/SAT-0007/state.json'] }]);
  assert.deepEqual(fs.readFileSync(path.join(repo, 'gallery/SAT-0007/drawing.png')), png);
  assert.equal(state('SAT-0007').state, 'queued');
  assert.equal(state('SAT-0007').handle, '@orbit-ola');
  const s = (await call('GET', `/api/sheet/${code}`)).body;
  assert.equal(s.state, 'queued');
  assert.equal((await call('POST', `/api/submit/${code}`, { body: png })).status, 409);
  assert.equal((await call('GET', `/api/drawing/${code}`)).status, 200);
});

test('submit rejects forged codes, bad handles, non-PNG bodies', async () => {
  const { call, dispatched, store } = setup();
  assert.equal((await call('POST', '/api/submit/SAT-0007-AAAAAAAA', { body: png })).status, 404);
  assert.equal((await call('POST', `/api/submit/${codeFor('SAT-0007')}`, { body: png, headers: { 'X-Handle': 'no spaces' } })).status, 400);
  assert.equal((await call('POST', `/api/submit/${codeFor('SAT-0007')}`, { body: 'GIF89a nope' })).status, 400);
  assert.deepEqual(dispatched, []);
  assert.deepEqual(store.commits, []);
});

test('failed builds can be resubmitted', async () => {
  const { call, put, state } = setup();
  const code = codeFor('SAT-0008');
  put('SAT-0008', 'state.json', JSON.stringify({ id: 'SAT-0008', state: 'failed', attempts: 1 }));
  assert.equal((await call('POST', `/api/submit/${code}`, { body: png })).status, 200);
  assert.equal(state('SAT-0008').attempts, 2);
});

test('apps are served sandboxed, only with a valid code', async () => {
  const { call, put } = setup();
  const code = codeFor('SAT-0009');
  put('SAT-0009', 'state.json', JSON.stringify({ state: 'done', title: 'Hi' }));
  put('SAT-0009', 'index.html', '<p>hi');
  const app = await call('GET', `/app/${code}`);
  assert.equal(app.body, '<p>hi');
  assert.match(app.headers.get('content-security-policy'), /^sandbox allow-scripts allow-pointer-lock; default-src 'none'/);
  assert.equal((await call('GET', '/app/SAT-0009-AAAAAAAA')).status, 404);
  assert.equal((await call('GET', `/api/sheet/${code}`)).body.title, 'Hi');
});

test('admin: list, hide takes an app offline, retry re-queues and re-dispatches', async () => {
  const { call, put, dispatched, state } = setup();
  const code = codeFor('SAT-0010');
  put('SAT-0010', 'state.json', JSON.stringify({ state: 'done' }));
  put('SAT-0010', 'index.html', '<p>hi');
  assert.equal((await call('POST', '/admin/SAT-0010/hide')).status, 403);
  assert.equal((await call('POST', '/admin/SAT-0010/hide?key=a')).status, 200);
  assert.equal(state('SAT-0010').hidden, true);
  assert.equal((await call('GET', `/app/${code}`)).status, 404);
  await call('POST', '/admin/SAT-0010/retry?key=a');
  assert.equal(state('SAT-0010').state, 'queued');
  assert.deepEqual(dispatched, ['SAT-0010']);
  const list = (await call('GET', '/admin?key=a')).body;
  assert.equal(list.sheets[0].id, 'SAT-0010');
  assert.equal(list.sheets[0].hidden, true);
  assert.equal((await call('POST', '/admin/SAT-0099/retry?key=a')).status, 404);
});

test('a failed dispatch still keeps the drawing', async () => {
  const { env, call, state } = setup();
  env.store.dispatch = async () => { throw new Error('GitHub said no'); };
  assert.equal((await call('POST', `/api/submit/${codeFor('SAT-0011')}`, { body: png })).status, 200);
  assert.equal(state('SAT-0011').state, 'queued');
});
