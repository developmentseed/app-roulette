// Marks a built app as AI-generated and locks it down. Same for every app, added after the build,
// so the prompt stays identical for everyone (EU AI Act Art. 50(2); see TRANSPARENCY.md):
//   <head>: no-network Content-Security-Policy, <meta> tags (ai-generated, generator,
//           digital source type) and a JSON-LD provenance record (scripts/lib/provenance.mjs)
//   <body>: a visible "AI-generated" label in the bottom-right corner (the corner AGENT.md keeps
//           free); tap it for model, provider, build time, cost and where to read more
//   node scripts/stamp.mjs <dir>     reads <dir>/meta.json {id, handle}, rewrites <dir>/index.html
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { provenance, summaryLine, DIGITAL_SOURCE_TYPE } from './lib/provenance.mjs';

export const CSP_META = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:">`;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

export function headBlock(prov) {
  const g = prov.generator;
  return `<!--ar:head-->${CSP_META}
<meta name="ai-generated" content="true">
<meta name="generator" content="${esc(`App Roulette (${g.harness}) · ${g.servedModel || g.model} · ${g.apiProvider}`)}">
<meta name="digital-source-type" content="${DIGITAL_SOURCE_TYPE}">
<script type="application/ld+json" id="ai-provenance">${JSON.stringify(prov).replace(/</g, '\\u003c')}</script><!--/ar:head-->`;
}

export function badge(prov) {
  const handle = prov.humanInput.author || 'a human';
  const id = prov.identifier || '';
  const s = 'position:fixed;right:6px;bottom:6px;z-index:2147483647;max-width:min(330px,calc(100vw - 12px));font:600 11px/1.35 system-ui,sans-serif;background:rgba(42,33,24,.92);color:#fff;padding:3px 7px;border-radius:3px;letter-spacing:.2px;text-align:left';
  return `<!--ar:badge--><details id="ar-credit" aria-label="AI-generated content, credits" style="${s}"><summary style="cursor:pointer;list-style:none">AI-generated · drawn by ${esc(handle)}${id ? ' · ' + esc(id) : ''}</summary><div style="font-weight:400;padding:4px 0 2px">Built in one shot by an AI coding agent from a hand drawing. Nobody edited the code.<br>${esc(summaryLine(prov))}<br>Same prompt for everyone: AGENT.md.<br>More: ${esc(prov.transparency.replace(/^https?:\/\//, ''))}</div></details><!--/ar:badge-->`;
}

// meta: {id, handle}; prov: from provenance() (built from meta alone if missing)
export function stamp(html, meta = {}, prov = provenance(meta)) {
  let out = html
    .replace(/<!--ar:head-->[\s\S]*?<!--\/ar:head-->/, '')
    .replace(/<!--ar:badge-->[\s\S]*?<!--\/ar:badge-->/, '')
    .replace(/<div id="r?ar-credit"[^>]*>.*?<\/div>/s, '') // older badge formats (test rounds)
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/gi, '');
  // first thing in <head>, so the CSP applies before any of the app's own code
  const head = headBlock(prov);
  out = /<head[^>]*>/i.test(out) ? out.replace(/<head[^>]*>/i, (m) => m + head) : head + out;
  const b = badge(prov);
  return /<\/body>/i.test(out) ? out.replace(/<\/body>(?![\s\S]*<\/body>)/i, b + '</body>') : out + b;
}

// read the provenance back out of a stamped app (for the gallery, the checker and tests)
export function readProvenance(html) {
  const m = String(html).match(/<script type="application\/ld\+json" id="ai-provenance">([\s\S]*?)<\/script>/);
  try { return m ? JSON.parse(m[1]) : null; } catch { return null; }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dir = path.resolve(process.argv[2]);
  let meta = {};
  try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); } catch {}
  const f = path.join(dir, 'index.html');
  fs.writeFileSync(f, stamp(fs.readFileSync(f, 'utf8'), meta));
}
