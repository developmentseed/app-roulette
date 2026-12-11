// Model shoot-out page: one row per drawing, one column per model.
//   node scripts/compare.mjs tests/models _site
import fs from 'node:fs';
import path from 'node:path';
import { wrapApp } from './lib/wrap.mjs';
import { stamp, readProvenance } from './stamp.mjs';
import { testRoundProvenance } from './lib/provenance.mjs';
import { addPngMetadata } from './lib/png-meta.mjs';

const [src = 'tests/models', out = 'gallery'] = process.argv.slice(2);
// Claude columns: planning test rounds built with Claude Code. Other columns: built with the event
// harness (harness/agent.mjs, via OpenRouter) by scripts/build-model-column.mjs, the way real sheets are.
const NAME = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus', qwen: 'Qwen' };
const models = ['haiku', 'sonnet', 'opus', 'qwen'].filter((m) => fs.existsSync(path.join(src, m)));
const cases = [...new Set(models.flatMap((m) => fs.readdirSync(path.join(src, m)).filter((d) => fs.statSync(path.join(src, m, d)).isDirectory())))]
  .sort((a, b) => (a.startsWith('blank') - b.startsWith('blank')) || a.localeCompare(b));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

const data = {};
for (const m of models) for (const c of cases) {
  const d = path.join(src, m, c);
  let check = {};
  try { check = JSON.parse(fs.readFileSync(path.join(d, 'check.json'), 'utf8')); } catch {}
  const dst = path.join(out, 'models', m, c);
  fs.mkdirSync(dst, { recursive: true });
  const title = fs.existsSync(path.join(d, 'index.html')) ? (fs.readFileSync(path.join(d, 'index.html'), 'utf8').match(/<title>([^<]*)<\/title>/i) || [])[1] : null;
  // planning test round, built before the AI-generated marking existed: mark it the same way now
  const caseHtml = fs.existsSync(path.join(d, 'index.html')) ? fs.readFileSync(path.join(d, 'index.html'), 'utf8') : '';
  const prov = readProvenance(caseHtml) || testRoundProvenance({ id: check.idFound, handle: check.handle, title: title?.trim() || c, family: m, seconds: check.seconds, turns: check.agent?.turns, cost: check.agent?.cost_usd });
  if (fs.existsSync(path.join(d, 'drawing.png'))) fs.copyFileSync(path.join(d, 'drawing.png'), path.join(dst, 'drawing.png'));
  if (fs.existsSync(path.join(d, 'phone.png'))) { const png = fs.readFileSync(path.join(d, 'phone.png')); fs.writeFileSync(path.join(dst, 'phone.png'), png.includes('trainedAlgorithmicMedia') ? png : addPngMetadata(png, prov)); }
  if (fs.existsSync(path.join(d, 'index.html'))) {
    let html = caseHtml;
    if (!readProvenance(html)) html = stamp(html, { id: check.idFound, handle: (check.handle || '').replace(/^@/, '') }, prov);
    fs.writeFileSync(path.join(dst, 'index.html'), wrapApp(html, { title: title?.trim() || c, back: '../../../compare.html', credit: check.handle || '', prov }));
  }
  data[`${m}/${c}`] = { ...check, title: title?.trim(), built: fs.existsSync(path.join(d, 'index.html')) };
}

const sum = models.map((m) => {
  const rs = cases.map((c) => data[`${m}/${c}`]);
  const ok = rs.filter((r) => r.pass).length;
  const avg = (k) => rs.filter((r) => r[k] != null).reduce((a, r) => a + r[k], 0) / Math.max(1, rs.filter((r) => r[k] != null).length);
  const cost = rs.reduce((a, r) => a + (r.agent?.cost_usd || 0), 0) / rs.length;
  const model = rs.find((r) => r.agent?.models?.length)?.agent.models.join(', ') || m;
  return { m, model, ok, n: rs.length, sec: Math.round(avg('seconds')), cost, warn: rs.filter((r) => r.overflowX?.length).length };
});

const cell = (m, c) => {
  const r = data[`${m}/${c}`];
  if (!r.built) return `<td class="miss">no app built</td>`;
  return `<td><a href="models/${m}/${c}/index.html"><img loading="lazy" src="models/${m}/${c}/phone.png" alt="${esc(m)} app for ${esc(c)}"></a>
  <div class="t">${esc(r.title || c)}</div>
  <div class="m">${r.seconds}s · $${(r.agent?.cost_usd || 0).toFixed(2)}${r.pass ? '' : ' · <b class="bad">rule check failed</b>'}${r.overflowX?.length ? ' · <span class="warn">layout overflow</span>' : ''}</div></td>`;
};
const label = { pet: 'SATAGOTCHI', nata: 'Nata from space', vinyl: 'The Earth is a record', dashboard: 'EO dashboard (an “average” drawing)', 'photo-pet': 'SATAGOTCHI, tilted phone photo', blank: 'Blank frame', 'blank-b': 'Blank frame, again' };

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>App Roulette · model shoot-out</title>
<meta name="claude:search" content="Side-by-side comparison of Claude Haiku, Sonnet, Opus and Qwen building the same hand-drawn app sketches for the App Roulette booth at SatSummit Lisbon '27. Each row is one drawing, each column one model, with pass rate, build time and cost per model.">
<style>
@font-face{font-family:Cond;font-weight:800;src:url(fonts/barlow-condensed-latin-800-normal.woff2)}
@font-face{font-family:Barlow;font-weight:400;src:url(fonts/barlow-latin-400-normal.woff2)}
@font-face{font-family:Barlow;font-weight:600;src:url(fonts/barlow-latin-600-normal.woff2)}
:root{color-scheme:light;--ink:#2a2118;--paper:#f6f6f5;--orange:#fd7400;--yellow:#ffcb21;--blue:#1A5BDB}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.5 Barlow,system-ui,sans-serif;overflow-x:clip}
nav{background:var(--ink);padding:12px max(4vw,16px);display:flex;gap:18px;flex-wrap:wrap}
nav a{color:#fff;font:800 16px Cond,sans-serif;text-transform:uppercase;text-decoration:none}nav a.on{color:var(--yellow)}
main{max-width:1320px;margin:auto;padding:20px max(4vw,16px) 60px}
h1{font:800 clamp(40px,7vw,80px)/.92 Cond,sans-serif;text-transform:uppercase;margin:16px 0 10px}
.lede{max-width:70ch;font-size:18px}
.sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin:22px 0 30px}
.sum div{background:#fff;border:2px solid var(--ink);padding:14px}
.sum h3{font:800 28px Cond,sans-serif;text-transform:uppercase;margin:0}
.sum .big{font:800 40px/1 Cond,sans-serif;margin:6px 0}.sum p{margin:2px 0;font-size:14px}
.scroll{overflow-x:auto}
table{border-collapse:separate;border-spacing:10px 14px;width:100%;min-width:${220 * (models.length + 1)}px}
th{font:800 22px Cond,sans-serif;text-transform:uppercase;text-align:left}
td{vertical-align:top;background:#fff;border:2px solid var(--ink);padding:8px;width:${Math.round(100 / (models.length + 1))}%}
td img{width:100%;display:block;aspect-ratio:9/16;object-fit:cover;object-position:top;border:1px solid #0002}
td.draw img{aspect-ratio:auto;object-fit:contain;background:#fff}
td.draw .t{font:800 20px/1.05 Cond,sans-serif;text-transform:uppercase}
.t{font-weight:600;margin-top:6px;line-height:1.2}.m{font-size:13px;opacity:.75}
.bad{color:#c00}.warn{color:var(--orange)}.miss{text-align:center;vertical-align:middle;font-weight:600}
</style></head><body>
<nav><a href="index.html">Gallery</a><a class="on" href="compare.html">Model shoot-out</a><a href="transparency.html">AI transparency</a><a href="verify.html">Check a file</a><a href="plan.html">Plan &amp; results</a></nav>
<main>
<h1>${models.map((m) => esc(NAME[m] || m)).join(' vs ')}</h1>
<p class="lede">The same ${cases.length} cropped drawings, the same AGENT.md, one shot each. Every app here is AI-generated; nobody edited the code. The agent sees only the inside of the drawing frame. Click any app to play it.${models.includes('qwen') ? ' The Claude columns come from the planning round, built with Claude Code. The Qwen column is built the way event sheets are: the App Roulette harness, the event model (qwen/qwen4-max via OpenRouter), the same drawings.' : ''}</p>
<div class="sum">${sum.map((s) => `<div><h3>${esc(NAME[s.m] || s.m)}</h3><div class="big">${s.ok}/${s.n} pass</div><p>${s.sec}s average build · $${s.cost.toFixed(2)} per app</p><p>${s.warn} with layout overflow</p><p class="m">${esc(s.model)}</p></div>`).join('')}</div>
<div class="scroll"><table>
<tr><th>Drawing</th>${models.map((m) => `<th>${esc(NAME[m] || m)}</th>`).join('')}</tr>
${cases.map((c) => `<tr><td class="draw"><img loading="lazy" src="models/${models[0]}/${c}/drawing.png" alt="drawing ${esc(c)}"><div class="t">${esc(label[c] || c)}</div></td>${models.map((m) => cell(m, c)).join('')}</tr>`).join('\n')}
</table></div>
</main></body></html>`;
fs.writeFileSync(path.join(out, 'compare.html'), html);
console.log(JSON.stringify(sum));
