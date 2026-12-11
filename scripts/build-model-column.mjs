// Builds one model's column of the model shoot-out (compare.html) with the event harness.
//   OPENROUTER_API_KEY=... node scripts/build-model-column.mjs qwen [--model qwen/qwen4-max]
//
// in:  tests/models/<column>/<case>/{drawing.png, meta.json}   (the same drawings every model gets)
// out: tests/models/<column>/<case>/{index.html, phone.png, check.json, transcript.json, provenance.json}
// Cases that already have an index.html are skipped, so a rerun only fills the gaps.
// Runs in the model-shootout workflow; the agent only ever sees a scratch folder with drawing.png.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runAgent } from '../harness/agent.mjs';
import { stamp } from './stamp.mjs';
import { provenance, sha256 } from './lib/provenance.mjs';
import { addPngMetadata } from './lib/png-meta.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [column, ...rest] = process.argv.slice(2);
if (!/^[a-z0-9-]+$/.test(column || '')) { console.error('usage: node scripts/build-model-column.mjs <column> [--model id]'); process.exit(2); }
const mi = rest.indexOf('--model');
const over = mi >= 0 ? { id: rest[mi + 1] } : {};
const dir = path.join(root, 'tests/models', column);
const cases = fs.readdirSync(dir).filter((c) => fs.existsSync(path.join(dir, c, 'drawing.png'))).sort();

let failed = 0;
for (const c of cases) {
  const dst = path.join(dir, c);
  if (fs.existsSync(path.join(dst, 'index.html'))) { console.log(`${c}: already built, skipped`); continue; }
  const run = fs.mkdtempSync(path.join(os.tmpdir(), `shootout-${c}-`));
  const work = path.join(run, 'work');
  fs.mkdirSync(work);
  fs.copyFileSync(path.join(dst, 'drawing.png'), path.join(work, 'drawing.png'));
  const m = JSON.parse(fs.readFileSync(path.join(dst, 'meta.json'), 'utf8'));
  const meta = { id: m.id, handle: (m.handle || '').replace(/^@/, '') };
  fs.writeFileSync(path.join(run, 'meta.json'), JSON.stringify(meta));
  try {
    const log = await runAgent(work, { ...over, transcriptFile: path.join(run, 'transcript.json') });
    console.log(`${c}: ${log.built ? 'built' : 'not built'} in ${log.seconds}s, ${log.turns} turns, $${log.usage.cost.toFixed(4)}${log.error ? ' · ' + log.error : ''}`);
    fs.copyFileSync(path.join(run, 'transcript.json'), path.join(dst, 'transcript.json'));
    if (!log.built) throw new Error(log.error || 'no index.html');
    const raw = fs.readFileSync(path.join(work, 'index.html'), 'utf8');
    const title = ((raw.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').trim().slice(0, 80) || null;
    const prov = provenance(meta, log, { title });
    fs.writeFileSync(path.join(run, 'index.html'), stamp(raw, meta, prov));
    execFileSync(process.execPath, [path.join(root, 'scripts/check.mjs'), run], { stdio: 'inherit' });
    if (fs.existsSync(path.join(run, 'phone.png'))) fs.writeFileSync(path.join(run, 'phone.png'), addPngMetadata(fs.readFileSync(path.join(run, 'phone.png')), prov));
    const files = {};
    for (const f of ['index.html', 'phone.png']) if (fs.existsSync(path.join(run, f))) files[f] = { sha256: sha256(fs.readFileSync(path.join(run, f))), aiGenerated: true };
    fs.writeFileSync(path.join(run, 'provenance.json'), JSON.stringify({ ...prov, files }, null, 2) + '\n');
    for (const f of ['index.html', 'phone.png', 'check.json', 'provenance.json']) if (fs.existsSync(path.join(run, f))) fs.copyFileSync(path.join(run, f), path.join(dst, f));
  } catch (e) {
    console.error(`${c}: build failed: ${e.message}`);
    failed++;
  }
}
console.log(`${column}: ${cases.length - failed}/${cases.length} built`);
process.exitCode = failed ? 1 : 0;
