// Builds one sheet's app. Runs inside the build-app GitHub Actions workflow (one run per sheet),
// or locally against `scripts/dev.mjs`.
//
//   API=https://app-roulette-api.example.workers.dev BUILD_SECRET=... OPENROUTER_API_KEY=... \
//     node scripts/runner.mjs SAT-0042
//
// 1. fetch the cropped drawing + meta from the API   2. run the harness (model from config.json)
// 3. stamp the credit badge + CSP                      4. check the rules, take the phone screenshot
// 5. upload index.html, phone.png, check.json, transcript.json, and mark the sheet done/failed
// 6. with PUBLISH_DIR set (the workflow sets it to `publish`), also write <PUBLISH_DIR>/<ID>/ for the
//    open gallery; a separate job commits that folder to gallery/<ID>/ in the repo
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runAgent } from '../harness/agent.mjs';
import { stamp } from './stamp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
const id = process.argv[2];
if (!/^SAT-\d{4}$/.test(id || '')) { console.error('usage: node scripts/runner.mjs SAT-0042'); process.exit(2); }
const API = (process.env.API || config.api).replace(/\/$/, '');
const auth = { Authorization: `Bearer ${process.env.BUILD_SECRET}` };
const runUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null;

async function call(method, p, body, type) {
  let r;
  for (let attempt = 1; ; attempt++) {
    try {
      r = await fetch(API + p, { method, headers: { ...auth, ...(type ? { 'Content-Type': type } : {}) }, body });
      if (r.status < 500 || attempt >= 4) break;
    } catch (e) {
      // dropped keep-alive sockets, flaky conference wifi on the API side: retry a few times
      if (attempt >= 4) throw new Error(`${method} ${p}: ${e.cause?.code || e.message}`);
    }
    await new Promise((ok) => setTimeout(ok, 1000 * 2 ** attempt));
  }
  if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
}
const setState = (patch) => call('POST', `/internal/state/${id}`, JSON.stringify(patch), 'application/json');
const put = (f, type) => call('PUT', `/internal/sheet/${id}/${f}`, fs.readFileSync(path.join(run, f)), type);

const run = path.resolve(process.env.RUN_DIR || path.join(root, 'data', 'runs', id));
const work = path.join(run, 'work');
fs.rmSync(run, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });

try {
  await setState({ state: 'building', started: new Date().toISOString(), runUrl, model: config.model.id, error: null });
  fs.writeFileSync(path.join(work, 'drawing.png'), Buffer.from(await (await call('GET', `/internal/sheet/${id}/drawing.png`)).arrayBuffer()));
  const meta = await (await call('GET', `/internal/sheet/${id}/meta.json`)).json();
  fs.writeFileSync(path.join(run, 'meta.json'), JSON.stringify(meta));

  // the agent only ever sees work/ (drawing.png in, index.html out)
  const log = await runAgent(work, { transcriptFile: path.join(run, 'transcript.json') });
  console.log(`${id}: ${log.built ? 'built' : 'not built'} in ${log.seconds}s, ${log.turns} turns, $${log.usage.cost.toFixed(4)}${log.error ? ' · ' + log.error : ''}`);
  if (!log.built) throw new Error(log.error || 'no index.html');

  fs.writeFileSync(path.join(run, 'index.html'), stamp(fs.readFileSync(path.join(work, 'index.html'), 'utf8'), meta));
  try { execFileSync(process.execPath, [path.join(root, 'scripts/check.mjs'), run], { stdio: 'inherit' }); } catch (e) { console.warn('check failed to run:', e.message); }
  const check = fs.existsSync(path.join(run, 'check.json')) ? JSON.parse(fs.readFileSync(path.join(run, 'check.json'), 'utf8')) : {};

  await put('index.html', 'text/html; charset=utf-8');
  await put('transcript.json', 'application/json');
  if (fs.existsSync(path.join(run, 'check.json'))) await put('check.json', 'application/json');
  if (fs.existsSync(path.join(run, 'phone.png'))) await put('phone.png', 'image/png');
  // the app ships even if a rule check flags it: the check is for the volunteers and the write-up
  const done = { title: (check.title || '').slice(0, 80) || null, pass: !!check.pass, seconds: log.seconds, cost: +log.usage.cost.toFixed(5) };
  if (process.env.PUBLISH_DIR) {
    const pub = path.resolve(process.env.PUBLISH_DIR, id);
    fs.rmSync(pub, { recursive: true, force: true });
    fs.mkdirSync(pub, { recursive: true });
    fs.copyFileSync(path.join(work, 'drawing.png'), path.join(pub, 'drawing.png'));
    for (const f of ['index.html', 'phone.png', 'check.json', 'transcript.json']) if (fs.existsSync(path.join(run, f))) fs.copyFileSync(path.join(run, f), path.join(pub, f));
    // everything here goes into a public repo: the handle the person chose to give, nothing else about them
    fs.writeFileSync(path.join(pub, 'state.json'), JSON.stringify({ id, handle: meta.handle ? '@' + meta.handle : null, model: log.served_model || config.model.id, harness: log.harness, ...done }, null, 2) + '\n');
  }
  await setState({ state: 'done', ...done });
} catch (e) {
  console.error(`${id}: build failed: ${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ""}`);
  try { if (fs.existsSync(path.join(run, 'transcript.json'))) await put('transcript.json', 'application/json'); } catch {}
  try { await setState({ state: 'failed', error: e.message.slice(0, 300) }); } catch (e2) { console.error('could not report failure:', e2.message); }
  process.exitCode = 1;
}
