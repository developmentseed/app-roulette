// The reveal: copies every finished, not-hidden app out of the API into gallery/<ID>/, which is
// committed to the repo (that is the open-source release) and rendered by build-site.mjs.
//   API=... BUILD_SECRET=... REVEAL=true node scripts/export.mjs gallery
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
const API = (process.env.API || config.api).replace(/\/$/, '');
const out = path.resolve(process.argv[2] || path.join(root, 'gallery'));
const headers = { Authorization: `Bearer ${process.env.BUILD_SECRET}` };
const get = async (p) => { const r = await fetch(API + p, { headers }); if (!r.ok) throw new Error(`GET ${p}: ${r.status}`); return r; };

if (process.env.REVEAL === 'true') {
  const r = await fetch(`${API}/internal/reveal`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ revealed: true }) });
  if (!r.ok) throw new Error(`reveal: ${r.status}`);
  console.log('gallery revealed');
}
const { sheets } = await (await get('/internal/list')).json();
let n = 0;
for (const s of sheets) {
  const dir = path.join(out, s.id);
  if (s.hidden) { fs.rmSync(dir, { recursive: true, force: true }); continue; } // volunteers took it down
  if (s.state !== 'done') continue;
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ['drawing.png', 'index.html', 'phone.png', 'check.json', 'transcript.json']) {
    try { fs.writeFileSync(path.join(dir, f), Buffer.from(await (await get(`/internal/sheet/${s.id}/${f}`)).arrayBuffer())); } catch (e) { console.warn(s.id, e.message); }
  }
  // only what belongs in a public repo: no timestamps of individual people, no internal errors
  const pub = { id: s.id, handle: s.handle || null, title: s.title || null, model: s.model || null, seconds: s.seconds ?? null, cost: s.cost ?? null, pass: s.pass ?? null };
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(pub, null, 2) + '\n');
  n++;
}
console.log(`exported ${n} apps to ${out} (${sheets.length} sheets in the API)`);
