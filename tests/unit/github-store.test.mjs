// The Worker's GitHub storage against a mock of the GitHub REST endpoints it uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { githubStore } from '../../api/src/worker.js';

// a tiny in-memory "repo": commits hold a full path -> Buffer map
function mockGitHub({ raceOnce = false } = {}) {
  const objs = new Map(); // sha -> object
  const sha = (o) => { const h = crypto.createHash('sha1').update(JSON.stringify(o) + Math.random()).digest('hex'); objs.set(h, o); return h; };
  let head = sha({ type: 'commit', files: {}, parents: [] });
  const log = [];
  let raced = !raceOnce;
  const files = () => objs.get(head).files;
  const srv = http.createServer(async (req, res) => {
    const c = []; for await (const d of req) c.push(d);
    const body = c.length ? JSON.parse(Buffer.concat(c).toString()) : null;
    const u = new URL(req.url, 'http://x');
    const p = u.pathname.replace('/repos/org/repo', '');
    log.push(`${req.method} ${p}`);
    const send = (status, obj, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(obj === undefined ? '' : JSON.stringify(obj)); };
    assert.equal(req.headers.authorization, 'Bearer t');
    if (req.method === 'GET' && p === '/git/ref/heads/main') return send(200, { object: { sha: head } });
    if (req.method === 'GET' && p.startsWith('/git/commits/')) return send(200, { tree: { sha: sha({ type: 'tree', files: objs.get(p.split('/').pop()).files }) } });
    if (req.method === 'POST' && p === '/git/blobs') { assert.equal(body.encoding, 'base64'); return send(201, { sha: sha({ type: 'blob', data: Buffer.from(body.content, 'base64') }) }); }
    if (req.method === 'POST' && p === '/git/trees') {
      const f = { ...objs.get(body.base_tree).files };
      for (const e of body.tree) f[e.path] = e.content !== undefined ? Buffer.from(e.content) : objs.get(e.sha).data;
      return send(201, { sha: sha({ type: 'tree', files: f }) });
    }
    if (req.method === 'POST' && p === '/git/commits') return send(201, { sha: sha({ type: 'commit', files: objs.get(body.tree).files, parents: body.parents, message: body.message }) });
    if (req.method === 'PATCH' && p === '/git/refs/heads/main') {
      if (!raced) { // someone else (a build) pushes first
        raced = true;
        head = sha({ type: 'commit', files: { ...files(), 'gallery/SAT-0001/index.html': Buffer.from('<p>other') }, parents: [head] });
      }
      if (objs.get(body.sha).parents[0] !== head) return send(422, { message: 'Update is not a fast forward' });
      head = body.sha;
      return send(200, { object: { sha: head } });
    }
    if (req.method === 'GET' && p.startsWith('/contents/')) {
      const fp = decodeURIComponent(p.slice('/contents/'.length));
      if (files()[fp]) {
        const etag = `"${crypto.createHash('md5').update(files()[fp]).digest('hex')}"`;
        if (req.headers['if-none-match'] === etag) return send(304);
        assert.equal(req.headers.accept, 'application/vnd.github.raw+json');
        res.writeHead(200, { ETag: etag });
        return res.end(files()[fp]);
      }
      const dirs = [...new Set(Object.keys(files()).filter((k) => k.startsWith(fp + '/')).map((k) => k.slice(fp.length + 1).split('/')[0]))];
      return dirs.length ? send(200, dirs.map((name) => ({ name, type: 'dir' }))) : send(404, { message: 'Not Found' });
    }
    if (req.method === 'POST' && p === '/actions/workflows/build-app.yml/dispatches') { log.push(`dispatch ${body.inputs.id} @${body.ref}`); return send(204); }
    send(404, { message: 'unexpected ' + p });
  });
  return new Promise((ok) => srv.listen(0, () => ok({ url: `http://localhost:${srv.address().port}`, log, files, close: () => srv.close() })));
}

test('commit writes binary + text files in one commit, read returns them, list finds folders', async () => {
  const gh = await mockGitHub();
  const store = githubStore({ GITHUB_API: gh.url, GITHUB_REPO: 'org/repo', GITHUB_TOKEN: 't' });
  const png = new Uint8Array(crypto.randomBytes(300_000)); // bigger than one String.fromCharCode chunk
  await store.commit({ 'gallery/SAT-0002/drawing.png': png, 'gallery/SAT-0002/state.json': '{"state":"queued"}\n' }, 'SAT-0002: new drawing');
  assert.equal(gh.log.filter((l) => l === 'PATCH /git/refs/heads/main').length, 1);
  assert.deepEqual(Buffer.from(await store.read('gallery/SAT-0002/drawing.png')), Buffer.from(png));
  assert.equal(new TextDecoder().decode(await store.read('gallery/SAT-0002/state.json')), '{"state":"queued"}\n');
  assert.equal(await store.read('gallery/SAT-0404/state.json'), null);
  assert.deepEqual(await store.list('gallery'), ['SAT-0002']);
  await store.dispatch('SAT-0002');
  assert.ok(gh.log.includes('dispatch SAT-0002 @main'));
  gh.close();
});

test('re-reads use ETags (304s are free against the rate limit)', async () => {
  const gh = await mockGitHub();
  const store = githubStore({ GITHUB_API: gh.url, GITHUB_REPO: 'org/repo', GITHUB_TOKEN: 't' });
  await store.commit({ 'gallery/SAT-0003/state.json': '{"state":"queued"}' }, 'x');
  await store.read('gallery/SAT-0003/state.json');
  const again = await store.read('gallery/SAT-0003/state.json');
  assert.equal(new TextDecoder().decode(again), '{"state":"queued"}');
  await store.commit({ 'gallery/SAT-0003/state.json': '{"state":"done"}' }, 'y');
  assert.equal(new TextDecoder().decode(await store.read('gallery/SAT-0003/state.json')), '{"state":"done"}');
  gh.close();
});

test('a build pushing in between: the commit is rebuilt on the new head, nothing is lost', async () => {
  const gh = await mockGitHub({ raceOnce: true });
  const store = githubStore({ GITHUB_API: gh.url, GITHUB_REPO: 'org/repo', GITHUB_TOKEN: 't' });
  await store.commit({ 'gallery/SAT-0004/state.json': '{"state":"queued"}' }, 'SAT-0004');
  assert.equal(gh.log.filter((l) => l === 'PATCH /git/refs/heads/main').length, 2);
  assert.ok(gh.files()['gallery/SAT-0001/index.html'], "the other push survived");
  assert.ok(gh.files()['gallery/SAT-0004/state.json'], 'ours landed');
  gh.close();
});
