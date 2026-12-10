"""Render PLAN.md + RESULTS.md into gallery/plan.html in the gallery's SatSummit style.

    python3 scripts/plan_page.py
"""
import pathlib
import sys

import markdown

root = pathlib.Path(__file__).resolve().parent.parent
md = markdown.Markdown(extensions=['tables', 'fenced_code', 'toc'])
body = '\n'.join(md.reset().convert((root / f).read_text()) for f in ['PLAN.md', 'RESULTS.md'])
html = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>App Roulette · plan</title>
<meta name="claude:search" content="Planning document for App Roulette, a SatSummit Lisbon '27 booth activity where participants draw an app on paper and a coding agent builds it from a fixed prompt. Covers the participant journey, the upload and build system, unique QR codes, budget and test results.">
<style>
@font-face{{font-family:Cond;font-weight:800;src:url(fonts/barlow-condensed-latin-800-normal.woff2)}}
@font-face{{font-family:Barlow;font-weight:400;src:url(fonts/barlow-latin-400-normal.woff2)}}
@font-face{{font-family:Barlow;font-weight:600;src:url(fonts/barlow-latin-600-normal.woff2)}}
:root{{color-scheme:light;--ink:#2a2118;--paper:#f6f6f5;--orange:#fd7400;--yellow:#ffcb21;--blue:#1A5BDB}}
*{{box-sizing:border-box;min-width:0}}
body{{margin:0;background:var(--paper);color:var(--ink);font:17px/1.6 Barlow,system-ui,sans-serif;overflow-x:clip}}
nav{{background:var(--ink);padding:12px max(5vw,16px);display:flex;gap:18px;flex-wrap:wrap}}
nav a{{color:#fff;font:800 16px Cond,sans-serif;text-transform:uppercase;text-decoration:none;letter-spacing:.3px}}
nav a.on{{color:var(--yellow)}}
main{{max-width:860px;margin:auto;padding:24px max(5vw,16px) 64px}}
h1{{font:800 clamp(40px,7vw,72px)/.95 Cond,sans-serif;text-transform:uppercase;margin:24px 0 16px;text-wrap:balance}}
h2{{font:800 32px/1.05 Cond,sans-serif;text-transform:uppercase;margin:48px 0 10px;padding-top:12px;border-top:3px solid var(--ink)}}
h3{{font:800 22px Cond,sans-serif;text-transform:uppercase;margin:28px 0 6px}}
blockquote{{margin:0 0 16px;padding:8px 14px;background:var(--orange);font-weight:600}}
blockquote p{{margin:0}}
code{{background:#2a211812;padding:1px 4px;font-size:.9em;overflow-wrap:anywhere}}
pre{{background:var(--ink);color:#f6f6f5;padding:16px;overflow-x:auto;font-size:13.5px;line-height:1.45}}
pre code{{background:none;padding:0;overflow-wrap:normal}}
table{{border-collapse:collapse;width:100%;margin:12px 0;font-size:15px;display:block;overflow-x:auto}}
th{{font:800 15px Cond,sans-serif;text-transform:uppercase;text-align:left;border-bottom:2px solid var(--ink);padding:6px 10px}}
td{{border-bottom:1px solid #2a211826;padding:6px 10px;vertical-align:top}}
a{{color:var(--blue)}}
li{{margin:3px 0}}
</style></head><body>
<nav><a href="index.html">Gallery</a><a href="compare.html">Model shoot-out</a><a class="on" href="plan.html">Plan &amp; results</a></nav>
<main>{body}</main></body></html>"""
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / '_site'
out.mkdir(parents=True, exist_ok=True)
(out / 'plan.html').write_text(html)
print(f'wrote {out}/plan.html')
