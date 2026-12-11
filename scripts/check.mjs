// Checks one built app against AGENT.md's rules and takes gallery screenshots.
//   node scripts/check.mjs <run-dir>
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const run = path.resolve(process.argv[2]);
const file = path.join(run, 'index.html');
const r = { run: path.basename(run), exists: fs.existsSync(file), bytes: 0, network: [], consoleErrors: [], creditFound: false, idFound: null, overflowX: [] };
// the agent's own folder may only contain the drawing and the one file it was asked to write
r.extraFiles = fs.existsSync(path.join(run, 'work')) ? fs.readdirSync(path.join(run, 'work')).filter((f) => !['drawing.png', 'index.html'].includes(f)) : [];

if (r.exists) {
  const html = fs.readFileSync(file, 'utf8');
  r.bytes = html.length;
  r.creditFound = /id="(ar|rar)-credit"/.test(html);
  r.handle = (html.match(/id="(?:ar|rar)-credit"[^>]*>(?:<summary[^>]*>)?[^<]*?drawn by (@[\w-]+)/) || [null, null])[1];
  r.idFound = (html.match(/id="(?:ar|rar)-credit"[^>]*>(?:<summary[^>]*>)?[^<]*(SAT-\d{4})/) || [null, null])[1];
  // EU AI Act Art. 50(2): machine-readable marking present (meta + JSON-LD), visible label checked below
  r.aiMarked = /<meta name="ai-generated" content="true">/.test(html) && /id="ai-provenance"/.test(html);
  r.title = ((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').trim() || null;
  const browser = await chromium.launch();
  // phone screenshot at 2x is plenty for gallery cards; desktop only for the rule checks
  const targets = [
    ['phone', { ...devices['iPhone 13'], deviceScaleFactor: 2 }, [195, 420]],
    ['desktop', { viewport: { width: 1280, height: 800 } }, [640, 400]],
  ];
  for (const [name, opts, mid] of targets) {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    // any request that is not local is a rule violation: record and block it
    await ctx.route('**/*', (route) => {
      const u = route.request().url();
      if (/^(file|data|blob):/.test(u)) return route.continue();
      r.network.push(u);
      return route.abort();
    });
    page.on('console', (m) => { if (m.type() === 'error') r.consoleErrors.push(`${name}: ${m.text()}`); });
    page.on('pageerror', (e) => r.consoleErrors.push(`${name}: ${e.message}`));
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(1500);
    // poke it a little to surface runtime errors
    try { await page.mouse.click(mid[0], mid[1]); } catch {}
    for (const b of (await page.$$('button')).slice(0, 4)) {
      try { await b.click({ timeout: 800 }); await page.waitForTimeout(300); } catch {}
    }
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(3000); // let intro animations / fade-ins finish before the preview shot
    // layout smell: content wider than the screen (a warning, not a fail)
    const ov = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      // text that starts on screen but runs past the right edge (clipped headline, cut-off button)
      const wide = [...document.querySelectorAll('h1,h2,h3,p,button,a,label')].filter((e) => {
        const b = e.getBoundingClientRect();
        return b.width && b.left >= 0 && b.left < vw && (b.right > vw + 2 || e.scrollWidth > e.clientWidth + 2);
      });
      return wide.slice(0, 3).map((e) => e.tagName.toLowerCase() + ': ' + (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30));
    });
    if (ov.length) r.overflowX.push(`${name}: ${ov.join(' | ')}`);
    // the AI-generated label must be on screen and not covered by the app
    const vis = await page.evaluate(() => {
      const b = document.getElementById('ar-credit');
      if (!b) return false;
      const r = b.getBoundingClientRect();
      if (!r.width || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) return false;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!top && b.contains(top);
    });
    r.labelVisible = (r.labelVisible ?? true) && vis;
    if (name === 'phone') await page.screenshot({ path: path.join(run, 'phone.png') });
    await ctx.close();
  }
  await browser.close();
}
try {
  const t = JSON.parse(fs.readFileSync(path.join(run, 'transcript.json'), 'utf8'));
  r.agent = t.harness // app-roulette harness (OpenRouter) or Claude Code (earlier test rounds)
    ? { turns: t.turns, cost_usd: t.usage?.cost ?? null, models: [t.served_model || t.model], is_error: !!t.is_error, result: (t.result || t.error || '').slice(0, 600) }
    : { turns: t.num_turns, cost_usd: t.total_cost_usd, models: Object.keys(t.modelUsage || {}), is_error: !!t.is_error, result: (t.result || '').slice(0, 600) };
  if (t.seconds != null) r.seconds = t.seconds;
} catch {}
try { r.seconds ??= JSON.parse(fs.readFileSync(path.join(run, 'timing.json'), 'utf8')).seconds; } catch {}
r.pass = r.exists && !r.network.length && !r.consoleErrors.length && !r.extraFiles.length && r.creditFound && !!r.aiMarked && !!r.labelVisible;
fs.writeFileSync(path.join(run, 'check.json'), JSON.stringify(r, null, 2));
console.log(`${r.run}: ${r.pass ? 'PASS' : 'FAIL'}  ${r.bytes}B  net=${r.network.length} err=${r.consoleErrors.length} credit=${r.creditFound} ai-marked=${r.aiMarked} label=${r.labelVisible} handle=${r.handle} id=${r.idFound} extra=${r.extraFiles.join(',')} ${r.seconds}s${r.overflowX.length ? '  WARN overflow ' + r.overflowX.join(' ; ') : ''}`);
