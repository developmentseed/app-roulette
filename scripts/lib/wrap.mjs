// Generated apps never run on the site's own origin (developmentseed.github.io is shared by many
// projects). Each one is embedded with srcdoc in a sandboxed iframe: opaque origin, no cookies,
// no storage, no network (the stamped CSP), and there is no raw .html of it to navigate to.
const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

export function wrapApp(appHtml, { title = 'App', back = '../../', credit = '', prov = null, backLabel = '← gallery' } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · App Roulette</title><meta name="robots" content="noindex"><meta name="ai-generated" content="true">${prov ? `<script type="application/ld+json">${JSON.stringify(prov).replace(/</g, '\\u003c')}</script>` : ''}
<style>html,body{margin:0;height:100%;background:#2a2118}iframe{border:0;width:100%;height:100%;display:block;background:#fff}
a{position:fixed;left:6px;bottom:6px;z-index:2;font:600 11px/1.3 system-ui,sans-serif;background:rgba(42,33,24,.88);color:#fff;padding:3px 7px;border-radius:3px;text-decoration:none}</style></head>
<body><iframe title="${attr(title)}" sandbox="allow-scripts allow-pointer-lock" referrerpolicy="no-referrer" srcdoc="${attr(appHtml)}"></iframe><a href="${attr(back)}">${esc(backLabel)} · AI-generated app${credit ? ' · drawn by ' + esc(credit) : ''}</a></body></html>`;
}
export { esc };
