// Local dev: the real Worker code on Node, a local folder standing in for the GitHub repo
// (data/repo/gallery/<ID>/, or REPO_DIR), the built site, and builds run locally instead of
// dispatching GitHub Actions. No Cloudflare or GitHub account needed.
//
//   node scripts/dev.mjs [--port 8787] [--fake-agent]
//
// Prints a few valid sheet links. With --fake-agent the "model" is a stub that writes a tiny app,
// so you can click through the whole flow without an OpenRouter key.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import worker from '../api/src/worker.js';
import { codeFor } from './lib/token.mjs';
import { fsStore } from './lib/fs-store.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const port = +(args[args.indexOf('--port') + 1] || 0) || 8787;
const fake = args.includes('--fake-agent');
const base = `http://localhost:${port}`;
process.env.SHEET_SECRET ||= 'dev-secret';
const repoDir = path.resolve(process.env.REPO_DIR || path.join(root, 'data', 'repo'));
const env = {
  SHEET_SECRET: process.env.SHEET_SECRET, ADMIN_KEY: 'dev-admin', SHEETS_ISSUED: '1-400', SITE_ORIGIN: '*', DEBUG: '1',
  store: fsStore(repoDir, {
    dispatch: (id) => {
      const child = spawn(process.execPath, [path.join(root, 'scripts/runner.mjs'), id], {
        stdio: 'inherit',
        env: { ...process.env, GALLERY_DIR: path.join(repoDir, 'gallery'), PUBLISH_DIR: '', RUN_DIR: path.join(repoDir, '.runs', id), ...(fake ? { OPENROUTER_BASE_URL: `${base}/__fake-openrouter`, OPENROUTER_API_KEY: 'fake' } : {}) },
      });
      child.on('exit', (c) => console.log(`build ${id} exited ${c}`));
    },
  }),
};

const site = path.join(root, '_site');
execFileSync(process.execPath, [path.join(root, 'scripts/build-site.mjs'), site], { stdio: 'inherit', env: { ...process.env, API_URL: base, GALLERY_DIR: path.join(repoDir, 'gallery') } });
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, base);
  if (fake && url.pathname === '/__fake-openrouter/chat/completions') return fakeModel(req, res);
  if (/^\/(api|app|admin)(\/|$)/.test(url.pathname)) {
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
    const r = await worker.fetch(new Request(url, { method: req.method, headers: req.headers, body }), env);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  // static site; /app-roulette/... prefix tolerated so links match GitHub Pages
  let p = decodeURIComponent(url.pathname.replace(/^\/app-roulette/, ''));
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(site, path.normalize(p));
  if (!f.startsWith(site) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(fs.readFileSync(path.join(site, '404.html'))); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
server.keepAliveTimeout = 65000;
server.listen(port, () => {
  console.log(`\nApp Roulette dev: ${base}/`);
  for (const n of [1, 2, 3]) console.log(`  sheet ${n}: ${base}/s/#${codeFor(`SAT-${String(n).padStart(4, '0')}`)}`);
  console.log(`  admin: ${base}/admin?key=dev-admin${fake ? '\n  (fake agent: no model calls)' : ''}`);
});

// A stub "model": writes a small app on turn 1, finishes on turn 2.
async function fakeModel(req, res) {
  const c = []; for await (const d of req) c.push(d);
  const body = JSON.parse(Buffer.concat(c).toString());
  const turn = body.messages.filter((m) => m.role === 'assistant').length;
  const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width"><title>Fake Orbit</title></head><body style="margin:0;display:grid;place-items:center;height:100vh;background:#0b1d3a;color:#fff;font:24px system-ui"><button id="b" style="font-size:28px">Launch</button><script>b.onclick=()=>b.textContent="In orbit"</script></body></html>';
  const msg = turn === 0
    ? { role: 'assistant', content: 'Writing it.', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: 'index.html', content: html }) } }] }
    : { role: 'assistant', content: '', tool_calls: [{ id: 'c2', type: 'function', function: { name: 'finish', arguments: JSON.stringify({ summary: 'A launch button.' }) } }] };
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ model: 'fake/model', choices: [{ message: msg }], usage: { prompt_tokens: 1000, completion_tokens: 200, cost: 0.0001 } }));
}
