// Adds the standard credit badge and a no-network Content-Security-Policy to a built app.
// Same for every app, added after the build, so the prompt stays identical for everyone.
//   node scripts/stamp.mjs <dir>     reads <dir>/meta.json {id, handle}, rewrites <dir>/index.html
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CSP_META = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:">`;

export function stamp(html, meta = {}) {
  const handle = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(meta.handle || '') ? '@' + meta.handle : 'a human';
  const id = /^SAT-\d{4}$/.test(meta.id || '') ? meta.id : '';
  const badge = `<div id="ar-credit" aria-label="credit" style="position:fixed;right:6px;bottom:6px;z-index:2147483647;font:600 11px/1.3 system-ui,sans-serif;background:rgba(42,33,24,.88);color:#fff;padding:3px 7px;border-radius:3px;pointer-events:none;letter-spacing:.2px">drawn by ${handle} · built by an agent${id ? ' · ' + id : ''}</div>`;
  let out = html.replace(/<div id="ar-credit"[^>]*>.*?<\/div>/s, '').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i, '');
  // CSP first thing in <head>, so it applies before any of the app's own code (works on static hosting too)
  out = /<head[^>]*>/i.test(out) ? out.replace(/<head[^>]*>/i, (m) => m + CSP_META) : CSP_META + out;
  return /<\/body>/i.test(out) ? out.replace(/<\/body>(?![\s\S]*<\/body>)/i, badge + '</body>') : out + badge;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dir = path.resolve(process.argv[2]);
  let meta = {};
  try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); } catch {}
  const f = path.join(dir, 'index.html');
  fs.writeFileSync(f, stamp(fs.readFileSync(f, 'utf8'), meta));
}
