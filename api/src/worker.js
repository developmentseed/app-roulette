// App Roulette API: a Cloudflare Worker with no storage of its own. The GitHub repo is the database:
// every sheet lives in gallery/<ID>/ (drawing.png, state.json, and after the build index.html,
// phone.png, check.json, transcript.json). Everything is public anyway; the Worker exists only to
// check the QR token and to hold the GitHub token that may write to the repo.
//
// Participant (the QR code holds SAT-0042-<token>; token = HMAC(SHEET_SECRET, id)):
//   GET  /api/sheet/:code       status  {state: empty|queued|done|failed, ...}
//   POST /api/submit/:code      body = the cropped drawing (PNG, cropped on the phone), header X-Handle
//                               -> one commit (drawing.png + state.json), then a build is dispatched
//   GET  /api/drawing/:code     the drawing as submitted
//   GET  /app/:code             the built app, served sandboxed (own origin, no network)
// Volunteers (?key=ADMIN_KEY):
//   GET  /admin                        every sheet's state
//   POST /admin/:id/(hide|unhide|retry)
//
// Secrets: SHEET_SECRET, ADMIN_KEY, GITHUB_TOKEN (fine-grained, this repo only:
// Contents read/write + Actions read/write). Vars: GITHUB_REPO, SITE_ORIGIN, SHEETS_ISSUED.

const MAX_DRAWING = 8 * 1024 * 1024;
const APP_CSP = "sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:";
const HANDLE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const dir = (id) => `gallery/${id}`;

// ---------- tokens (same scheme as scripts/lib/token.mjs, so printed sheets work here) ----------
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function tokenFor(secret, id) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(id))).slice(0, 8);
}
const issued = (env, id) => (env.SHEETS_ISSUED || '1-9999').split(',').some((r) => { const [a, b = a] = r.split('-').map(Number); const n = +id.slice(4); return n >= a && n <= b; });
function safeEqual(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
export async function parseCode(env, code) {
  const m = /^(SAT-\d{4})-([\w-]{8})$/.exec(code || '');
  if (!m || !issued(env, m[1])) return null;
  return safeEqual(m[2], await tokenFor(env.SHEET_SECRET, m[1])) ? m[1] : null;
}

// ---------- the repo as storage ----------
function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
// ETag cache for reads: conditional requests answered 304 don't count against GitHub's rate limit,
// so phones polling their status cost (almost) nothing.
const etags = new Map();

export function githubStore(env) {
  const api = (env.GITHUB_API || 'https://api.github.com') + `/repos/${env.GITHUB_REPO}`;
  const branch = env.GITHUB_BRANCH || 'main';
  const headers = { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'app-roulette-api', 'X-GitHub-Api-Version': '2022-11-28' };
  async function gh(method, p, body, extra = {}) {
    const r = await fetch(api + p, { method, headers: { ...headers, ...extra, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok && r.status !== 304 && r.status !== 404) throw Object.assign(new Error(`GitHub ${method} ${p.split('?')[0]}: ${r.status} ${(await r.text()).slice(0, 200)}`), { status: r.status });
    return r;
  }
  return {
    // -> Uint8Array or null
    async read(path) {
      const url = `/contents/${path}?ref=${branch}`;
      const hit = etags.get(api + url);
      const r = await gh('GET', url, null, { Accept: 'application/vnd.github.raw+json', ...(hit ? { 'If-None-Match': hit.etag } : {}) });
      if (r.status === 404) { etags.delete(api + url); return null; }
      if (r.status === 304 && hit) return hit.bytes;
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (r.headers.get('etag')) {
        if (etags.size > 2000) etags.clear();
        etags.set(api + url, { etag: r.headers.get('etag'), bytes });
      }
      return bytes;
    },
    // -> folder names under a path
    async list(path) {
      const r = await gh('GET', `/contents/${path}?ref=${branch}`);
      if (r.status === 404) return [];
      return (await r.json()).filter((e) => e.type === 'dir').map((e) => e.name);
    },
    // one commit with several files; rebuilt and retried if a build pushed to main in between
    async commit(files, message) {
      const tree = [];
      for (const [path, content] of Object.entries(files)) {
        if (typeof content === 'string') tree.push({ path, mode: '100644', type: 'blob', content });
        else tree.push({ path, mode: '100644', type: 'blob', sha: (await (await gh('POST', '/git/blobs', { content: b64(content), encoding: 'base64' })).json()).sha });
      }
      for (let attempt = 1; ; attempt++) {
        const head = (await (await gh('GET', `/git/ref/heads/${branch}`)).json()).object.sha;
        const base = (await (await gh('GET', `/git/commits/${head}`)).json()).tree.sha;
        const t = (await (await gh('POST', '/git/trees', { base_tree: base, tree })).json()).sha;
        const c = (await (await gh('POST', '/git/commits', { message, tree: t, parents: [head] })).json()).sha;
        try {
          await gh('PATCH', `/git/refs/heads/${branch}`, { sha: c, force: false });
          return c;
        } catch (e) {
          if (e.status !== 422 || attempt >= 5) throw e; // 422: not a fast-forward, main moved on
          await new Promise((ok) => setTimeout(ok, 300 * attempt + Math.random() * 500));
        }
      }
    },
    async dispatch(id) {
      await gh('POST', '/actions/workflows/build-app.yml/dispatches', { ref: branch, inputs: { id } });
    },
  };
}

const store = (env) => env.store || githubStore(env); // env.store: local dev / tests
async function getState(env, id) {
  const b = await store(env).read(`${dir(id)}/state.json`);
  return b ? JSON.parse(new TextDecoder().decode(b)) : { state: 'empty' };
}
const stateFile = (s) => JSON.stringify(s, null, 2) + '\n';

// ---------- helpers ----------
// SITE_ORIGIN: one origin or a comma-separated list (GitHub Pages may redirect to a custom domain)
function allowOrigin(env) {
  const list = (env.SITE_ORIGIN || '*').split(',').map((s) => s.trim()).filter(Boolean);
  if (list.includes('*')) return '*';
  return list.includes(env.REQ_ORIGIN) ? env.REQ_ORIGIN : list[0];
}
const cors = (env) => ({ 'Access-Control-Allow-Origin': allowOrigin(env), Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,X-Handle', 'Access-Control-Max-Age': '86400' });
const json = (env, status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(env) } });
const isPng = (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
async function file(env, id, f, type, extra = {}) {
  const b = await store(env).read(`${dir(id)}/${f}`);
  if (!b) return new Response('not found', { status: 404, headers: cors(env) });
  return new Response(b, { headers: { 'Content-Type': type, 'Cache-Control': 'no-store', ...cors(env), ...extra } });
}

export default {
  async fetch(req, env) {
    env = { ...env, REQ_ORIGIN: req.headers.get('Origin') || '' }; // per request, never shared
    const url = new URL(req.url);
    const p = url.pathname.split('/').filter(Boolean);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env) });
    try {
      // ----- participant -----
      if (p[0] === 'api' && p.length === 3) {
        const id = await parseCode(env, p[2]);
        if (!id) return json(env, 404, { error: 'unknown sheet' });
        if (p[1] === 'sheet' && req.method === 'GET') {
          const s = await getState(env, id);
          return json(env, 200, { id, state: s.state, handle: s.handle || null, title: s.title || null, hidden: !!s.hidden, submitted: s.submitted || null,
            model: s.model || null, modelMaker: s.modelMaker || null, apiProvider: s.apiProvider || null, seconds: s.seconds ?? null, cost: s.cost ?? null });
        }
        if (p[1] === 'drawing' && req.method === 'GET') return file(env, id, 'drawing.png', 'image/png');
        if (p[1] === 'submit' && req.method === 'POST') {
          const s = await getState(env, id);
          if (!['empty', 'failed'].includes(s.state)) return json(env, 409, { error: 'This sheet has already been submitted.' });
          const handle = (req.headers.get('X-Handle') || '').trim().replace(/^@/, '');
          if (handle && !HANDLE.test(handle)) return json(env, 400, { error: "That doesn't look like a GitHub handle." });
          if ((+req.headers.get('Content-Length') || 0) > MAX_DRAWING) return json(env, 413, { error: 'Image too large.' });
          const body = new Uint8Array(await req.arrayBuffer());
          if (body.length > MAX_DRAWING) return json(env, 413, { error: 'Image too large.' });
          if (!isPng(body)) return json(env, 400, { error: 'Please send the cropped drawing as a PNG.' });
          const next = { id, state: 'queued', handle: handle ? `@${handle}` : null, submitted: new Date().toISOString(), attempts: (s.attempts || 0) + 1 };
          // drawing + state in one commit: the drawing is public from this moment on
          await store(env).commit({ [`${dir(id)}/drawing.png`]: body, [`${dir(id)}/state.json`]: stateFile(next) }, `${id}: new drawing${next.handle ? ' by ' + next.handle : ''}`);
          try {
            await store(env).dispatch(id);
          } catch (e) {
            // the drawing is safe in the repo; a volunteer can start the build with /admin/<id>/retry
            console.error('dispatch failed', id, e.message);
          }
          return json(env, 200, { ok: true });
        }
      }
      if (p[0] === 'app' && p[1] && req.method === 'GET') {
        const id = await parseCode(env, p[1]);
        if (!id || (await getState(env, id)).hidden) return new Response('not found', { status: 404 });
        return file(env, id, 'index.html', 'text/html; charset=utf-8', { 'Content-Security-Policy': APP_CSP });
      }

      // ----- volunteers -----
      if (p[0] === 'admin') {
        if (!env.ADMIN_KEY || !safeEqual(url.searchParams.get('key') || '', env.ADMIN_KEY)) return json(env, 403, { error: 'forbidden' });
        const id = /^SAT-\d{4}$/.test(p[1] || '') ? p[1] : null;
        if (req.method === 'POST' && id) {
          const s = await getState(env, id);
          if (s.state === 'empty') return json(env, 404, { error: 'no such sheet' });
          if (p[2] === 'hide' || p[2] === 'unhide') {
            const next = { ...s, hidden: p[2] === 'hide' };
            await store(env).commit({ [`${dir(id)}/state.json`]: stateFile(next) }, `${id}: ${p[2]} (volunteer)`);
            return json(env, 200, next);
          }
          if (p[2] === 'retry') {
            await store(env).commit({ [`${dir(id)}/state.json`]: stateFile({ ...s, state: 'queued', error: null }) }, `${id}: retry (volunteer)`);
            await store(env).dispatch(id);
            return json(env, 200, { ok: true });
          }
        }
        if (req.method === 'GET') {
          const ids = (await store(env).list('gallery')).filter((d) => /^SAT-\d{4}$/.test(d)).sort();
          return json(env, 200, { sheets: await Promise.all(ids.map(async (i) => ({ id: i, ...(await getState(env, i)) }))) });
        }
      }
      return json(env, 404, { error: 'not found' });
    } catch (e) {
      console.error(e);
      return json(env, 500, { error: 'server error', detail: env.DEBUG ? e.message : undefined });
    }
  },
};
