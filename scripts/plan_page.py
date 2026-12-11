"""Render the repo's documents as site pages in the gallery's SatSummit style.

    python3 scripts/plan_page.py [out_dir]

PLAN.md + RESULTS.md -> plan.html; TRANSPARENCY.md -> transparency.html, with {{placeholders}}
filled from config.json, prompt/AGENT.md and the harness, so the page always states the live setup.
"""
import hashlib
import html as htmllib
import json
import pathlib
import re
import sys

import markdown

root = pathlib.Path(__file__).resolve().parent.parent
cfg = json.loads((root / 'config.json').read_text())
harness_src = (root / 'harness' / 'agent.mjs').read_text()
system = re.search(r"HARNESS_SYSTEM = `([^`]*)`", harness_src).group(1)
fill = {
    'model': cfg['model']['id'],
    'modelMaker': cfg['model'].get('modelMaker', ''),
    'apiProvider': cfg['model'].get('providerName', 'OpenRouter'),
    'temperature': cfg['model'].get('temperature'),
    'maxTurns': cfg['model'].get('maxTurns'),
    'repo': cfg['repo'],
    'operator': cfg.get('operator', {}).get('name', ''),
    'contact': cfg.get('operator', {}).get('contact', ''),
    'promptSha': hashlib.sha256((root / 'prompt' / 'AGENT.md').read_bytes()).hexdigest(),
    'harness': re.search(r"harness: '([^']+)'", harness_src).group(1),
    'harnessSystem': '"' + ' '.join(system.split()) + '"',
}

TEMPLATE = """<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>App Roulette · %TITLE%</title>
<meta name="description" content="%DESC%">
<style>
@font-face{font-family:Cond;font-weight:800;src:url(fonts/barlow-condensed-latin-800-normal.woff2)}
@font-face{font-family:Barlow;font-weight:400;src:url(fonts/barlow-latin-400-normal.woff2)}
@font-face{font-family:Barlow;font-weight:600;src:url(fonts/barlow-latin-600-normal.woff2)}
:root{color-scheme:light;--ink:#2a2118;--paper:#f6f6f5;--orange:#fd7400;--yellow:#ffcb21;--blue:#1A5BDB}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.6 Barlow,system-ui,sans-serif;overflow-x:clip}
nav{background:var(--ink);padding:12px max(5vw,16px);display:flex;gap:18px;flex-wrap:wrap}
nav a{color:#fff;font:800 16px Cond,sans-serif;text-transform:uppercase;text-decoration:none;letter-spacing:.3px}
nav a.on{color:var(--yellow)}
main{max-width:860px;margin:auto;padding:24px max(5vw,16px) 64px}
h1{font:800 clamp(40px,7vw,72px)/.95 Cond,sans-serif;text-transform:uppercase;margin:24px 0 16px;text-wrap:balance}
h2{font:800 32px/1.05 Cond,sans-serif;text-transform:uppercase;margin:48px 0 10px;padding-top:12px;border-top:3px solid var(--ink)}
h3{font:800 22px Cond,sans-serif;text-transform:uppercase;margin:28px 0 6px}
blockquote{margin:0 0 16px;padding:8px 14px;background:var(--orange);font-weight:600}
blockquote p{margin:0}
code{background:#2a211812;padding:1px 4px;font-size:.9em;overflow-wrap:anywhere}
pre{background:var(--ink);color:#f6f6f5;padding:16px;overflow-x:auto;font-size:13.5px;line-height:1.45}
pre code{background:none;padding:0;overflow-wrap:normal}
table{border-collapse:collapse;width:100%;margin:12px 0;font-size:15px;display:block;overflow-x:auto}
th{font:800 15px Cond,sans-serif;text-transform:uppercase;text-align:left;border-bottom:2px solid var(--ink);padding:6px 10px}
td{border-bottom:1px solid #2a211826;padding:6px 10px;vertical-align:top}
a{color:var(--blue)}
li{margin:3px 0}
</style></head><body>
<nav>%NAV%</nav>
<main>%BODY%</main></body></html>"""

NAV = [('index.html', 'Gallery'), ('transparency.html', 'AI transparency'), ('verify.html', 'Check a file'),
       ('compare.html', 'Model shoot-out'), ('plan.html', 'Plan &amp; results')]


def render(files, title, on, desc, replace=False):
    text = '\n'.join((root / f).read_text() for f in files)
    if replace:
        text = re.sub(r'\{\{(\w+)\}\}', lambda m: str(fill[m.group(1)]), text)
    body = markdown.Markdown(extensions=['tables', 'fenced_code', 'toc']).convert(text)
    nav = ''.join(f'<a{" class=on" if on == h else ""} href="{h}">{t}</a>' for h, t in NAV)
    return TEMPLATE.replace('%TITLE%', title).replace('%DESC%', htmllib.escape(desc)).replace('%NAV%', nav).replace('%BODY%', body)


out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / '_site'
out.mkdir(parents=True, exist_ok=True)
(out / 'plan.html').write_text(render(['PLAN.md', 'RESULTS.md'], 'plan', 'plan.html',
                                      "Plan and test results for App Roulette, a SatSummit Lisbon '27 booth activity."))
(out / 'transparency.html').write_text(render(['TRANSPARENCY.md'], 'AI transparency', 'transparency.html',
                                              'How App Roulette uses AI, which model and services, how AI-generated content is marked, and what happens to your data.', replace=True))
print(f'wrote {out}/plan.html, {out}/transparency.html')
