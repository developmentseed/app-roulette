// Builds the static site that GitHub Pages serves (the `pages` workflow runs this).
//   node scripts/build-site.mjs [_site]
//
// _site/
//   index.html          gallery: every event app (gallery/<ID>/, committed by build-app), plus the test runs
//   s/                  participant page the QR codes open (/s/#SAT-0042-xxxxxxxx)
//   apps/<key>/         each app, wrapped in a sandboxed iframe (see lib/wrap.mjs)
//   compare.html, plan.html, config.js, geometry.json, AGENT.md, fonts/
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { wrapApp, esc } from './lib/wrap.mjs';
import { stamp, readProvenance } from './stamp.mjs';
import { provenance, testRoundProvenance, summaryLine, sha256 } from './lib/provenance.mjs';
import { addPngMetadata } from './lib/png-meta.mjs';
import { detailPage } from './lib/detail-page.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(root, '_site'));
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
// the API URL can be overridden at deploy time (repo variable API_URL) without touching config.json
const api = process.env.API_URL || config.api;
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'web'), out, { recursive: true });
fs.writeFileSync(path.join(out, '.nojekyll'), '');
fs.writeFileSync(path.join(out, 'config.js'), `window.APP_ROULETTE = ${JSON.stringify({ name: config.name, site: config.site, api, repo: config.repo, model: config.model.id, modelMaker: config.model.modelMaker })};\n`);
fs.copyFileSync(path.join(root, 'sheet/geometry.json'), path.join(out, 'geometry.json'));
fs.copyFileSync(path.join(root, 'prompt/AGENT.md'), path.join(out, 'AGENT.md'));
const fontDir = path.join(out, 'fonts');
fs.mkdirSync(fontDir, { recursive: true });
for (const [pkg, f] of [['barlow-condensed', 'barlow-condensed-latin-800-normal.woff2'], ['barlow', 'barlow-latin-400-normal.woff2'], ['barlow', 'barlow-latin-600-normal.woff2']]) {
  fs.copyFileSync(path.join(root, 'node_modules/@fontsource', pkg, 'files', f), path.join(fontDir, f));
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const titleOf = (html) => ((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').trim();

// ---- collect entries ----
// event: gallery/<SAT-0042>/{drawing.png, phone.png, index.html, state.json, check.json, transcript.json}
// tests: tests/runs/<name>/{sheet.png|drawing.png, phone.png, index.html, check.json}
function collect(src, kind) {
  if (!fs.existsSync(src)) return [];
  return fs.readdirSync(src).sort().flatMap((d) => {
    const dir = path.join(src, d);
    if (!fs.existsSync(path.join(dir, 'index.html'))) return [];
    const state = readJson(path.join(dir, 'state.json')) || {};
    if (state.hidden) return [];
    const check = readJson(path.join(dir, 'check.json')) || {};
    let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    let prov = readProvenance(html);
    if (!prov && kind === 'event') {
      // event apps built before the AI-generated marking existed: mark them from their state.json
      prov = provenance({ id: d, handle: (state.handle || '').replace(/^@/, '') }, { model: state.model, harness: state.harness, seconds: state.seconds, usage: state.cost != null ? { cost: state.cost } : undefined },
        { title: state.title, date: state.built });
      html = stamp(html, { id: d, handle: (state.handle || '').replace(/^@/, '') }, prov);
    } else if (!prov) {
      // planning test rounds: built before the AI-generated marking existed, so mark them now
      prov = testRoundProvenance({ id: check.idFound, handle: check.handle, title: state.title || titleOf(html) || d, family: check.agent?.models?.[0] || (kind === 'test' ? 'opus' : null),
        seconds: check.seconds, turns: check.agent?.turns, cost: check.agent?.cost_usd, date: fs.statSync(path.join(dir, 'index.html')).mtime.toISOString() });
      html = stamp(html, { id: check.idFound, handle: (check.handle || '').replace(/^@/, '') }, prov);
    }
    const key = `${kind}-${d}`.toLowerCase();
    const dst = path.join(out, 'apps', key);
    fs.mkdirSync(dst, { recursive: true });
    const pic = ['drawing.png', 'sheet.png'].find((f) => fs.existsSync(path.join(dir, f)));
    if (pic) fs.copyFileSync(path.join(dir, pic), path.join(dst, 'drawing.png'));
    if (fs.existsSync(path.join(dir, 'phone.png'))) {
      const png = fs.readFileSync(path.join(dir, 'phone.png'));
      // event screenshots are marked by the runner; test-round ones get the same XMP here
      const marked = png.includes('trainedAlgorithmicMedia') ? png : addPngMetadata(png, prov);
      fs.writeFileSync(path.join(dst, 'phone.png'), marked);
      if (marked !== png) registry[sha256(marked)] = { file: 'phone.png', id: d, title: prov.name || null, aiGenerated: true, made: summaryLine(prov), date: prov.build.date, sitePath: `apps/${key}/phone.png` };
    }
    const pf = readJson(path.join(dir, 'provenance.json'));
    if (pf?.files) for (const [f, v] of Object.entries(pf.files)) registry[v.sha256] = { file: f, id: d, title: pf.name || null, aiGenerated: v.aiGenerated, made: summaryLine(pf), date: pf.build?.date || null, repoPath: `gallery/${d}/${f}` };
    const title = state.title || titleOf(html) || d;
    const handle = state.handle || check.handle || null;
    // index.html: the drawing, screenshot and build metadata; play.html: the app itself
    fs.writeFileSync(path.join(dst, 'play.html'), wrapApp(html, { title, back: './', backLabel: '← about this app', credit: handle || '', prov }));
    fs.writeFileSync(path.join(dst, 'index.html'), detailPage({ title, handle, id: kind === 'event' ? d : check.idFound, prov, pass: check.pass ?? state.pass, pic, fullSheet: pic === 'sheet.png', repoPath: kind === 'event' ? `gallery/${d}` : null }));
    return [{ key, made: summaryLine(prov), built: state.built || '', id: kind === 'event' ? d : check.idFound, handle, title, pass: check.pass, seconds: state.seconds ?? check.seconds, nominal: kind === 'test' && d.startsWith('blank'), fullSheet: pic === 'sheet.png' }];
  });
}
const registry = {};
const event = collect(path.resolve(process.env.GALLERY_DIR || path.join(root, 'gallery')), 'event').sort((a, b) => b.built.localeCompare(a.built));
const tests = collect(path.join(root, 'tests', 'runs'), 'test');
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ event, tests }, null, 2));
// SHA-256 of every published AI-generated file -> where it came from (read by verify.html)
fs.writeFileSync(path.join(out, 'registry.json'), JSON.stringify(registry));

// ---- gallery page ----
const who = (i) => (i.handle ? `<a href="https://github.com/${esc(i.handle.replace(/^@/, ''))}">${esc(i.handle)}</a>` : 'a human');
const card = (i) => `
<article>
  <a class="pair" href="apps/${i.key}/">
    <figure class="sheet${i.fullSheet ? ' full' : ''}"><img loading="lazy" src="apps/${i.key}/drawing.png" alt="hand drawing ${esc(i.id || '')}"><figcaption>Drawn</figcaption></figure>
    <span class="arrow">→</span>
    <figure class="app"><img loading="lazy" src="apps/${i.key}/phone.png" alt="app built from it"><figcaption>Built</figcaption></figure>
  </a>
  <h3>${esc(i.title)}</h3>
  <p class="meta">${i.id ? `<span class="id">${esc(i.id)}</span> ` : ''}drawn by ${who(i)}</p>
  <p class="meta ai"><b>AI-generated</b> · ${esc(i.made)}</p>
  <div class="acts"><a class="cb play" href="apps/${i.key}/play.html">▶ Play</a><a class="cb" href="apps/${i.key}/">Drawing &amp; details</a></div>
</article>`;
const logo = '<svg viewBox="0 0 128 80" aria-hidden="true"><path fill-rule="evenodd" d="M88 16L72 32V8L64 0L56 8V32L40 16H0V64H40L56 48V80H72V48L88 64H128V16H88ZM16 56H8V24H16V56ZM32 56H24V24H32V56ZM104 56H96V24H104V56ZM120 56H112V24H120V56Z" fill="#1A5BDB"/></svg>';
const steered = tests.filter((i) => !i.nominal), nominal = tests.filter((i) => i.nominal);
const repoUrl = `https://github.com/${config.repo}`;

const eventSection = event.length
  ? `<h2>Lisbon '27 <span class="tag">${event.length} drawings</span></h2>
<p>Every app below was built in one shot from one drawing and the same <a href="AGENT.md">AGENT.md</a>, newest first. Hit Play to try an app, or open a card for the drawing and how it was built.</p>
<div class="grid">${event.map(card).join('')}</div>`
  : `<section class="soon"><h2>No apps yet</h2>
<p>The first ones land here during SatSummit Lisbon '27, the moment the agent finishes them. Each drawing, app and agent transcript also goes into <a href="${repoUrl}/tree/main/gallery">the open repo</a>.</p></section>`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>App Roulette · SatSummit Lisbon '27</title>
<meta name="description" content="Same prompt. Same agent. The only thing that changes is a drawing. A Development Seed booth activity at SatSummit Lisbon '27.">
<link rel="stylesheet" href="style.css">
<style>
/* invitation: same words as the top of the printed sheet (scripts/make-sheet.mjs) */
.invite{background:var(--yellow);padding:18px 22px;margin:22px 0 4px;display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px 28px;font-size:18px}
.invite p{margin:0}.invite p:first-child{font-weight:600}
header{padding:36px 0 24px;border-bottom:3px solid var(--ink)}
nav{display:flex;gap:16px;flex-wrap:wrap;margin-left:auto}nav a{color:var(--ink);font:800 15px Cond,sans-serif;text-transform:uppercase;text-decoration:none}
.top{display:flex;gap:16px;align-items:center;flex-wrap:wrap}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.lede{font-size:20px;margin:0}
h2{font-size:34px;margin:40px 0 4px}h2+p{margin:0 0 20px;max-width:62ch}
.tag{background:var(--ink);color:#fff;font:800 14px Cond,sans-serif;text-transform:uppercase;padding:2px 8px;vertical-align:middle;margin-left:8px;letter-spacing:.5px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:24px}
article{background:#fff;border:2px solid var(--ink);padding:14px;transition:transform .15s}
article:hover{transform:translateY(-3px);box-shadow:6px 6px 0 var(--yellow)}
/* drawing frame is 172.9 x 122.1 mm (sheet/geometry.json); the phone shot is cropped to 3:4.
   1.89fr : 1fr makes both pictures the same height. */
.pair{display:grid;grid-template-columns:1.89fr auto 1fr;align-items:center;gap:8px;color:inherit;text-decoration:none}
figure{margin:0}figure img{width:100%;display:block;border:1px solid #0002;aspect-ratio:3/4;object-fit:cover;object-position:top;background:#fff}
.sheet img{aspect-ratio:172.9/122.1;object-fit:cover}.sheet.full img{object-position:center 74%}
figcaption{font:800 13px Cond,sans-serif;text-transform:uppercase;letter-spacing:.5px;margin-top:4px}
.arrow{font:800 30px Cond,sans-serif;color:var(--orange)}
.meta{font-size:14px;margin:0}.meta.ai{font-size:12.5px;opacity:.8;margin-top:2px}
.acts{display:flex;gap:8px;margin-top:10px}.cb{background:transparent;font:800 15px Cond,sans-serif;text-transform:uppercase;letter-spacing:.4px;text-decoration:none;color:var(--ink);border:2px solid var(--ink);padding:3px 12px}
.cb.play{background:var(--orange);border-color:var(--orange);color:#fff}.cb:hover{background:var(--ink);border-color:var(--ink);color:#fff}
.soon{background:var(--yellow);padding:6px 22px 14px;margin-top:30px}
.how{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:18px;margin-top:20px}
.how div{border-top:5px solid var(--orange);padding-top:6px}.how b{font:800 22px Cond,sans-serif;text-transform:uppercase;display:block}
details.tests{margin-top:40px;border-top:3px solid var(--ink)}details.tests>summary{cursor:pointer;font:800 30px Cond,sans-serif;text-transform:uppercase;padding:16px 0}
footer{padding:40px 0;font-size:14px}
</style></head><body><div class="wrap">
<header>
  <div class="top"><span class="brand">${logo}<span>This is SatSummit</span></span>
  <nav><a href="AGENT.md">The prompt</a><a href="transparency.html">AI transparency</a><a href="verify.html">Check a file</a><a href="compare.html">Model shoot-out</a><a href="plan.html">Plan</a><a href="${repoUrl}">GitHub</a></nav></div>
  <div class="invite"><p>We invite you to play app-roulette! Draw an app and see how a robot converts it into a working prototype. We would like to spark your imagination.</p><p>Once submitted, we would like you to think about how this human-machine interaction felt like. How much personality is still left after the AI interpreted your drawing? Compare your app with others, in what regard are all the apps the same, and where were they not?</p></div>
  <h1>App Roulette</h1>
  <div class="row"><span class="lis">Lisbon '27</span><p class="lede">Same prompt. Same agent. The only thing that changes is a drawing.</p></div>
  <div class="how">
    <div><b>Draw</b>Grab a sheet at the Development Seed booth. Read the prompt the agent gets. You can't change it. You can only draw the app.</div>
    <div><b>Snap</b>Scan your sheet's QR code and photograph the drawing frame. Keep the paper.</div>
    <div><b>See it</b>An agent builds your app in one shot. It lands here, open source, tagged with your GitHub handle. We dig through all of them together at the summary session.</div>
  </div>
</header>
${eventSection}
<details class="tests"${event.length ? '' : ' open'}><summary>Test runs</summary>
<h2>Steered <span class="tag">human drawing</span></h2>
<p>Pre-event test sheets and the apps an agent built from them, with <a href="AGENT.md">AGENT.md</a> as its only other input.</p>
<div class="grid">${steered.map(card).join('')}</div>
<h2>Nominal <span class="tag">nobody drew anything</span></h2>
<p>Blank sheets, same prompt. This is where the agent goes on its own: the average.</p>
<div class="grid">${nominal.map(card).join('')}</div>
</details>
<footer>Every app here is <b>AI-generated</b>: built in one shot by an AI coding agent from a human drawing, unedited. <a href="transparency.html">How, with which model, and what happens to your data</a>.<br>Drawings, apps and agent transcripts are CC BY 4.0, code is MIT: <a href="${repoUrl}">${esc(config.repo)}</a>. A Development Seed booth at SatSummit Lisbon '27.</footer>
</div></body></html>`;
fs.writeFileSync(path.join(out, 'index.html'), html);

// ---- the earlier pages: model shoot-out and the plan ----
execFileSync(process.execPath, [path.join(root, 'scripts/compare.mjs'), path.join(root, 'tests/models'), out], { stdio: 'inherit', cwd: root });
try {
  execFileSync('python3', [path.join(root, 'scripts/plan_page.py'), out], { stdio: 'inherit' });
} catch {
  console.warn('plan.html skipped (pip install markdown)');
}
console.log(`site: ${event.length} event apps, ${tests.length} test runs -> ${out}`);
