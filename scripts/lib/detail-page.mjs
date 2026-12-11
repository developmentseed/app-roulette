// One page per app, between the gallery card and the app itself: the drawing big, the screenshot,
// and the build metadata (who drew it, which model, provider, time, tokens, cost) in plain view.
// The app itself is at play.html next to it.
import { esc } from './wrap.mjs';
import { config } from './provenance.mjs';

const when = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(d) ? null : d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
};
const n = (x) => (x == null ? null : Number(x).toLocaleString('en-US'));

export function detailPage({ title, handle, id, prov, pass, pic, fullSheet, repoPath }) {
  const g = prov.generator, b = prov.build;
  const repo = `https://github.com/${config.repo}`;
  const gh = handle ? `<a href="https://github.com/${esc(handle.replace(/^@/, ''))}">${esc(handle)}</a>` : 'a human';
  const rows = [
    ['Drawn by', `${gh}${id ? ` <span class="id">${esc(id)}</span>` : ''}`],
    ['Built', [when(b.date), b.seconds != null ? `in ${b.seconds} s` : null, b.turns != null ? `${b.turns} agent turns` : null].filter(Boolean).map(esc).join(' · ') || null],
    ['Model', `${esc(g.servedModel || g.model)}${g.modelMaker ? ` <span class="soft">by ${esc(g.modelMaker)}</span>` : ''}`],
    ['Provider', g.apiProvider ? esc(g.apiProvider) : null],
    ['Cost', b.costUsd != null ? `$${b.costUsd.toFixed(3)} <span class="soft">model API cost</span>` : null],
    ['Tokens', b.promptTokens != null ? `${n(b.promptTokens)} in · ${n(b.completionTokens)} out` : null],
    ['Prompt', `<a href="../../AGENT.md">AGENT.md</a> <span class="soft">same for everyone · sha256 ${esc((prov.prompt.sha256 || '').slice(0, 12))}…</span>`],
    ['Agent', esc(g.harness)],
    ['Rule check', pass == null ? null : pass ? 'passed' : '<span class="bad">some rules not met</span>'],
    ['Human edits', esc(b.humanEdits || 'none')],
    ['License', '<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>'],
  ].filter(([, v]) => v);
  const files = [
    pic && ['drawing.png', 'drawing (human)'],
    ['phone.png', 'screenshot'],
    ...(repoPath ? [[`${repo}/tree/main/${repoPath}`, 'repo folder'], [`${repo}/blob/main/${repoPath}/transcript.json`, 'agent transcript'], [`${repo}/blob/main/${repoPath}/provenance.json`, 'provenance.json']] : []),
  ].filter(Boolean);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · App Roulette</title>
<meta name="ai-generated" content="true">
<meta name="description" content="${esc(title)}: an app an AI agent built in one shot from a hand drawing${handle ? ' by ' + esc(handle) : ''}.">
<link rel="stylesheet" href="../../style.css">
<script type="application/ld+json">${JSON.stringify(prov).replace(/</g, '\\u003c')}</script>
<style>
.bar{display:flex;gap:16px;align-items:center;padding:18px 0;border-bottom:3px solid var(--ink)}
.bar a.back{margin-left:auto;font:800 15px Cond,sans-serif;text-transform:uppercase;color:var(--ink);text-decoration:none}
h1{font-size:clamp(34px,6vw,64px);line-height:.95;margin:22px 0 6px}
.ai{display:inline-block;background:var(--ink);color:#fff;font:800 13px Cond,sans-serif;text-transform:uppercase;letter-spacing:.5px;padding:2px 8px}
.play{display:inline-block;background:var(--orange);color:#fff;font:800 26px Cond,sans-serif;text-transform:uppercase;text-decoration:none;padding:10px 22px;margin:14px 0 4px;box-shadow:5px 5px 0 var(--ink)}
.play:hover{background:var(--ink)}
.pics{display:grid;grid-template-columns:2.2fr 1fr;gap:20px;margin:22px 0;align-items:start}
figure{margin:0}figure img{width:100%;display:block;background:#fff;border:2px solid var(--ink)}
.shot img{aspect-ratio:9/16;object-fit:cover;object-position:top}
figcaption{font:800 14px Cond,sans-serif;text-transform:uppercase;letter-spacing:.5px;margin-top:6px}
dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 18px;background:#fff;border:2px solid var(--ink);padding:16px 18px;margin:0}
dt{font:800 15px Cond,sans-serif;text-transform:uppercase;letter-spacing:.4px;padding-top:2px}dd{margin:0;overflow-wrap:anywhere}
.soft{opacity:.65;font-size:14px}.bad{color:#c00}.id{font:800 14px Cond,sans-serif;background:var(--yellow);padding:1px 6px;margin-left:4px}
.cols{display:grid;grid-template-columns:2.2fr 1fr;gap:20px;margin-bottom:30px}
.files a{display:block;margin:2px 0}
.note{font-size:14px;margin-top:10px}
@media (max-width:760px){.pics,.cols{grid-template-columns:1fr}.shot{max-width:280px}}
</style></head><body><div class="wrap">
<div class="bar"><a class="brand" href="../../">App Roulette · Lisbon '27</a><a class="back" href="../../">← gallery</a></div>
<span class="ai">AI-generated app</span>
<h1>${esc(title)}</h1>
<a class="play" href="play.html">▶ Play the app</a>
<div class="pics">
  <figure><a href="${pic ? 'drawing.png' : 'phone.png'}"><img src="${pic ? 'drawing.png' : 'phone.png'}" alt="the hand drawing${handle ? ' by ' + esc(handle) : ''}"${fullSheet ? '' : ''}></a><figcaption>Drawn by a human${handle ? ' · ' + esc(handle) : ''} <span class="soft">· open full size</span></figcaption></figure>
  <figure class="shot"><a href="play.html"><img src="phone.png" alt="screenshot of the app"></a><figcaption>Built by the AI agent <span class="soft">· tap to play</span></figcaption></figure>
</div>
<div class="cols">
  <dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
  <div><h3 style="margin:0 0 6px;font:800 20px Cond,sans-serif;text-transform:uppercase">Files</h3><div class="files">${files.map(([h, t]) => `<a href="${esc(h)}">${esc(t)}</a>`).join('')}</div>
  <p class="note">Built in one shot by an AI coding agent from this drawing. Nobody edited the code. <a href="../../transparency.html">AI transparency</a> · <a href="../../verify.html">check a file</a></p></div>
</div>
</div></body></html>`;
}
