// App Roulette API: a Cloudflare Worker with one R2 bucket. No other infrastructure.
//
// Participant (the QR code holds SAT-0042-<token>; token = HMAC(SHEET_SECRET, id)):
//   GET  /api/sheet/:code       status  {state: empty|queued|building|done|failed, ...}
//   POST /api/submit/:code      body = the cropped drawing (PNG, cropped on the phone), header X-Handle
//                               -> stored, then a GitHub Actions build is dispatched for that sheet
//   GET  /api/drawing/:code     the drawing as submitted
//   GET  /app/:code             the built app, served sandboxed (own origin, no network)
// Build runner (GitHub Actions, Authorization: Bearer BUILD_SECRET):
//   GET  /internal/sheet/:id/:file     drawing.png | meta.json (+ the build outputs, for the export)
//   PUT  /internal/sheet/:id/:file     index.html | phone.png | check.json | transcript.json
//   POST /internal/state/:id           JSON patch of the sheet's state
//   GET  /internal/list                every sheet's state (for the reveal export)
//   POST /internal/reveal              {"revealed": true|false}
// Volunteers (?key=ADMIN_KEY):
//   GET  /admin                        queue overview
//   POST /admin/:id/(hide|unhide|retry)
//
// Bindings / vars (wrangler.toml + `wrangler secret put`):
//   BUCKET (R2), SHEET_SECRET, BUILD_SECRET, ADMIN_KEY, GITHUB_TOKEN (fine-grained, Actions: write
//   on the repo), GITHUB_REPO ("developmentseed/app-roulette"), SITE_ORIGIN, SHEETS_ISSUED ("1-400")

const MAX_DRAWING = 8 * 1024 * 1024;
const APP_CSP = "sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:";
const OUT_FILES = { 'index.html': 'text/html; charset=utf-8', 'phone.png': 'image/png', 'check.json': 'application/json', 'transcript.json': 'application/json' };
const IN_FILES = { 'drawing.png': 'image/png', 'meta.json': 'application/json' };
const HANDLE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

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

// ---------- storage ----------
const key = (id, f) => `sheets/${id}/${f}`;
async function getState(env, id) { const o = await env.BUCKET.get(key(id, 'state.json')); return o ? JSON.parse(await o.text()) : { state: 'empty' }; }
async function setState(env, id, patch) { const s = { ...(await getState(env, id)), ...patch, updated: new Date().toISOString() }; await env.BUCKET.put(key(id, 'state.json'), JSON.stringify(s), { httpMetadata: { contentType: 'application/json' } }); return s; }
async function revealed(env) { const o = await env.BUCKET.get('reveal.json'); return o ? !!JSON.parse(await o.text()).revealed : false; }

// ---------- GitHub Actions dispatch: one workflow run per sheet ----------
async function dispatchBuild(env, id) {
  if (env.dispatch) return env.dispatch(id); // local dev / tests
  const r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/build-app.yml/dispatches`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'app-roulette-api', 'X-GitHub-Api-Version': '2022-11-28' },
    body: JSON.stringify({ ref: env.GITHUB_REF || 'main', inputs: { id } }),
  });
  if (!r.ok) throw new Error(`dispatch failed: ${r.status} ${(await r.text()).slice(0, 200)}`);
}

// ---------- helpers ----------
const cors = (env) => ({ 'Access-Control-Allow-Origin': env.SITE_ORIGIN || '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,X-Handle', 'Access-Control-Max-Age': '86400' });
const json = (env, status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(env) } });
const isPng = (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
const bearer = (req, secret) => !!secret && safeEqual(req.headers.get('Authorization') || '', `Bearer ${secret}`);
async function file(env, id, f, type, extra = {}) {
  const o = await env.BUCKET.get(key(id, f));
  if (!o) return new Response('not found', { status: 404, headers: cors(env) });
  return new Response(o.body, { headers: { 'Content-Type': type, 'Cache-Control': 'no-store', ...cors(env), ...extra } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname.split('/').filter(Boolean);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env) });
    try {
      // ----- participant -----
      if (p[0] === 'api' && p[1] === 'config' && req.method === 'GET') return json(env, 200, { revealed: await revealed(env) });
      if (p[0] === 'api' && p.length === 3) {
        const id = await parseCode(env, p[2]);
        if (!id) return json(env, 404, { error: 'unknown sheet' });
        if (p[1] === 'sheet' && req.method === 'GET') {
          const s = await getState(env, id);
          return json(env, 200, { id, state: s.state, handle: s.handle || null, title: s.title || null, hidden: !!s.hidden, started: s.started || null, revealed: await revealed(env) });
        }
        if (p[1] === 'drawing' && req.method === 'GET') return file(env, id, 'drawing.png', 'image/png');
        if (p[1] === 'submit' && req.method === 'POST') {
          const s = await getState(env, id);
          if (!['empty', 'failed'].includes(s.state)) return json(env, 409, { error: 'This sheet has already been submitted.' });
          const handle = (req.headers.get('X-Handle') || '').trim().replace(/^@/, '');
          if (handle && !HANDLE.test(handle)) return json(env, 400, { error: "That doesn't look like a GitHub handle." });
          const len = +req.headers.get('Content-Length') || 0;
          if (len > MAX_DRAWING) return json(env, 413, { error: 'Image too large.' });
          const body = new Uint8Array(await req.arrayBuffer());
          if (body.length > MAX_DRAWING) return json(env, 413, { error: 'Image too large.' });
          if (!isPng(body)) return json(env, 400, { error: 'Please send the cropped drawing as a PNG.' });
          await env.BUCKET.put(key(id, 'drawing.png'), body, { httpMetadata: { contentType: 'image/png' } });
          await env.BUCKET.put(key(id, 'meta.json'), JSON.stringify({ id, handle }), { httpMetadata: { contentType: 'application/json' } });
          await setState(env, id, { state: 'queued', handle: handle ? `@${handle}` : null, submitted: new Date().toISOString(), attempts: (s.attempts || 0) + 1 });
          try { await dispatchBuild(env, id); } catch (e) { await setState(env, id, { dispatchError: e.message }); }
          return json(env, 200, { ok: true });
        }
      }
      if (p[0] === 'app' && p[1] && req.method === 'GET') {
        const id = await parseCode(env, p[1]);
        if (!id || (await getState(env, id)).hidden) return new Response('not found', { status: 404 });
        return file(env, id, 'index.html', 'text/html; charset=utf-8', { 'Content-Security-Policy': APP_CSP });
      }

      // ----- build runner -----
      if (p[0] === 'internal') {
        if (!bearer(req, env.BUILD_SECRET)) return json(env, 401, { error: 'unauthorized' });
        const id = /^SAT-\d{4}$/.test(p[2] || '') ? p[2] : null;
        if (p[1] === 'sheet' && id && req.method === 'GET' && (IN_FILES[p[3]] || OUT_FILES[p[3]])) return file(env, id, p[3], IN_FILES[p[3]] || OUT_FILES[p[3]]);
        if (p[1] === 'sheet' && id && req.method === 'PUT' && OUT_FILES[p[3]]) {
          await env.BUCKET.put(key(id, p[3]), await req.arrayBuffer(), { httpMetadata: { contentType: OUT_FILES[p[3]] } });
          return json(env, 200, { ok: true });
        }
        if (p[1] === 'state' && id && req.method === 'POST') {
          const patch = await req.json();
          const allowed = Object.fromEntries(Object.entries(patch).filter(([k]) => ['state', 'started', 'title', 'runUrl', 'error', 'pass', 'model', 'seconds', 'cost'].includes(k)));
          return json(env, 200, await setState(env, id, allowed));
        }
        if (p[1] === 'list' && req.method === 'GET') return json(env, 200, { revealed: await revealed(env), sheets: await listSheets(env) });
        if (p[1] === 'reveal' && req.method === 'POST') {
          const { revealed: r } = await req.json();
          await env.BUCKET.put('reveal.json', JSON.stringify({ revealed: !!r, at: new Date().toISOString() }));
          return json(env, 200, { revealed: !!r });
        }
        return json(env, 404, { error: 'not found' });
      }

      // ----- volunteers -----
      if (p[0] === 'admin') {
        if (!env.ADMIN_KEY || !safeEqual(url.searchParams.get('key') || '', env.ADMIN_KEY)) return json(env, 403, { error: 'forbidden' });
        const id = /^SAT-\d{4}$/.test(p[1] || '') ? p[1] : null;
        if (req.method === 'POST' && id) {
          if (p[2] === 'hide') return json(env, 200, await setState(env, id, { hidden: true }));
          if (p[2] === 'unhide') return json(env, 200, await setState(env, id, { hidden: false }));
          if (p[2] === 'retry') { await setState(env, id, { state: 'queued', error: null }); await dispatchBuild(env, id); return json(env, 200, { ok: true }); }
        }
        if (req.method === 'GET') return json(env, 200, { revealed: await revealed(env), sheets: await listSheets(env) });
      }
      return json(env, 404, { error: 'not found' });
    } catch (e) {
      return json(env, 500, { error: 'server error', detail: env.DEBUG ? e.message : undefined });
    }
  },
};

async function listSheets(env) {
  const ids = new Set();
  let cursor;
  do {
    const r = await env.BUCKET.list({ prefix: 'sheets/', cursor, delimiter: '/' });
    for (const pre of r.delimitedPrefixes || []) ids.add(pre.split('/')[1]);
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
  return Promise.all([...ids].sort().map(async (id) => ({ id, ...(await getState(env, id)) })));
}
