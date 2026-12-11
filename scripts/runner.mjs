// Builds one sheet's app. Runs inside the build-app GitHub Actions workflow (one run per sheet),
// or locally from scripts/dev.mjs. No network calls except to the model: the sheet's folder in the
// repo checkout is the input, a folder of files is the output.
//
//   OPENROUTER_API_KEY=... node scripts/runner.mjs SAT-0042
//
// in:  <GALLERY_DIR>/<ID>/drawing.png + state.json        (GALLERY_DIR defaults to gallery)
// out: <PUBLISH_DIR>/<ID>/index.html, phone.png, check.json, transcript.json, provenance.json, state.json
//      (index.html and phone.png carry the AI-generated marking, provenance.json their hashes)
//      (PUBLISH_DIR defaults to GALLERY_DIR; the workflow uses a separate folder and a second job
//      commits it, so the job that opens model-written HTML holds no token that can write)
// state.json ends as "done" or "failed" either way; the exit code is 1 on failure.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runAgent } from '../harness/agent.mjs';
import { stamp } from './stamp.mjs';
import { provenance, sha256 } from './lib/provenance.mjs';
import { addPngMetadata } from './lib/png-meta.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
const id = process.argv[2];
if (!/^SAT-\d{4}$/.test(id || '')) { console.error('usage: node scripts/runner.mjs SAT-0042'); process.exit(2); }
const galleryDir = process.env.GALLERY_DIR || path.join(root, 'gallery');
const src = path.resolve(galleryDir, id);
const out = path.resolve(process.env.PUBLISH_DIR || galleryDir, id);
const run = path.resolve(process.env.RUN_DIR || path.join(root, 'data', 'runs', id));
const work = path.join(run, 'work');
const runUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null;

let state = {};
try { state = JSON.parse(fs.readFileSync(path.join(src, 'state.json'), 'utf8')); } catch {}
fs.rmSync(run, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });
fs.mkdirSync(out, { recursive: true });
const save = (patch) => fs.writeFileSync(path.join(out, 'state.json'), JSON.stringify({ ...state, ...patch, runUrl }, null, 2) + '\n');
const keep = (f) => { if (fs.existsSync(path.join(run, f))) fs.copyFileSync(path.join(run, f), path.join(out, f)); };

try {
  if (!fs.existsSync(path.join(src, 'drawing.png'))) throw new Error(`no drawing for ${id}`);
  // the agent only ever sees work/ (drawing.png in, index.html out)
  fs.copyFileSync(path.join(src, 'drawing.png'), path.join(work, 'drawing.png'));
  const meta = { id, handle: (state.handle || '').replace(/^@/, '') };
  fs.writeFileSync(path.join(run, 'meta.json'), JSON.stringify(meta));

  const log = await runAgent(work, { transcriptFile: path.join(run, 'transcript.json') });
  console.log(`${id}: ${log.built ? 'built' : 'not built'} in ${log.seconds}s, ${log.turns} turns, $${log.usage.cost.toFixed(4)}${log.error ? ' · ' + log.error : ''}`);
  keep('transcript.json');
  if (!log.built) throw new Error(log.error || 'no index.html');

  const raw = fs.readFileSync(path.join(work, 'index.html'), 'utf8');
  const title = ((raw.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').trim().slice(0, 80) || null;
  const prov = provenance(meta, log, { title });
  fs.writeFileSync(path.join(run, 'index.html'), stamp(raw, meta, prov));
  try { execFileSync(process.execPath, [path.join(root, 'scripts/check.mjs'), run], { stdio: 'inherit' }); } catch (e) { console.warn('check failed to run:', e.message); }
  const check = fs.existsSync(path.join(run, 'check.json')) ? JSON.parse(fs.readFileSync(path.join(run, 'check.json'), 'utf8')) : {};
  if (fs.existsSync(path.join(run, 'phone.png'))) fs.writeFileSync(path.join(run, 'phone.png'), addPngMetadata(fs.readFileSync(path.join(run, 'phone.png')), prov));
  // hashes of what we publish: the registry behind verify.html ("did App Roulette make this file?")
  const files = {};
  for (const f of ['index.html', 'phone.png']) if (fs.existsSync(path.join(run, f))) files[f] = { sha256: sha256(fs.readFileSync(path.join(run, f))), aiGenerated: true };
  files['drawing.png'] = { sha256: sha256(fs.readFileSync(path.join(work, 'drawing.png'))), aiGenerated: false, note: 'the human input' };
  fs.writeFileSync(path.join(run, 'provenance.json'), JSON.stringify({ ...prov, files }, null, 2) + '\n');
  for (const f of ['index.html', 'phone.png', 'check.json', 'provenance.json']) keep(f);
  // the app ships even if a rule check flags it: the check is for the volunteers and the write-up
  const g = prov.generator, b = prov.build;
  save({ state: 'done', error: null, built: b.date, title, model: g.servedModel || g.model, modelMaker: g.modelMaker, apiProvider: g.apiProvider, harness: g.harness,
    pass: !!check.pass, seconds: b.seconds, promptTokens: b.promptTokens, completionTokens: b.completionTokens, cost: b.costUsd });
} catch (e) {
  console.error(`${id}: build failed: ${e.message}`);
  save({ state: 'failed', error: e.message.slice(0, 300), model: config.model.id });
  process.exitCode = 1;
}
