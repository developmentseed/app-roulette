// End-to-end: a phone opens the QR link, photographs the sheet, the page crops it, uploads it,
// a (fake) agent builds the app, the phone sees it. Real Worker code, in-memory R2, Chromium.
//   node tests/e2e.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const port = 8000 + Math.floor(Math.random() * 900);
const base = `http://localhost:${port}`;
const shots = process.env.E2E_SHOTS; // folder for screenshots, optional

const publishDir = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'ar-pub-'));
const dev = spawn(process.execPath, [path.join(root, 'scripts/dev.mjs'), '--fake-agent', '--port', String(port)], { env: { ...process.env, SHEET_SECRET: 'e2e-secret', PUBLISH_DIR: publishDir }, stdio: ['ignore', 'pipe', 'inherit'] });
let log = '';
dev.stdout.on('data', (d) => { log += d; });
const stop = () => dev.kill();
process.on('exit', stop);

const link = await new Promise((ok, no) => {
  const t = setInterval(() => { const m = log.match(/sheet 1: (\S+)/); if (m) { clearInterval(t); ok(m[1]); } }, 200);
  setTimeout(() => no(new Error('dev server did not start:\n' + log)), 60000);
});
const code = link.split('#')[1];
const results = [];
const step = async (name, fn) => { const t = Date.now(); await fn(); results.push(name); console.log(`ok  ${name} (${Date.now() - t}ms)`); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const shot = (n) => shots && page.screenshot({ path: path.join(shots, n + '.png'), fullPage: true });

try {
  await step('no code: asks to scan the QR', async () => {
    await page.goto(`${base}/s/`);
    await page.getByText('Scan the QR code').waitFor();
  });
  await step('forged code is refused', async () => {
    await page.goto(`${base}/s/#SAT-0001-AAAAAAAA`);
    await page.getByText("We don't recognise this sheet").waitFor();
  });
  await step('old-style /s/<code> link redirects to the hash form', async () => {
    await page.goto(`${base}/s/${code}`);
    await page.waitForURL(`**/s/#${code}`);
  });
  await step('valid sheet shows the upload step', async () => {
    await page.goto(link);
    await page.getByText('Ready for your drawing').waitFor();
    await shot('1-upload');
  });
  await step('photo without corner marks: retake message', async () => {
    await page.setInputFiles('#file', path.join(root, 'tests/cases/pet/drawing.png'));
    await page.getByText('Found 0 of 4 corner marks').waitFor();
    assert.equal(await page.isDisabled('#send'), true);
  });
  await step('tilted phone photo: cropped on the phone', async () => {
    await page.setInputFiles('#file', path.join(root, 'tests/cases/photo-pet/photo.png'));
    await page.locator('#crop-wrap:not(.hidden)').waitFor();
    const size = await page.$eval('#preview', (c) => [c.width, c.height]);
    assert.deepEqual(size, [1364, 1143]);
    assert.equal(await page.isDisabled('#send'), true, 'needs consent first');
  });
  await step('bad handle is refused before upload', async () => {
    await page.fill('#handle', 'not a handle!');
    await page.check('#ok');
    await page.click('#send');
    await page.getByText("doesn't look like a GitHub handle").waitFor();
  });
  await step('submit, build, see the app', async () => {
    await page.fill('#handle', '@orbit-ola');
    await shot('2-ready');
    await page.click('#send');
    await page.locator('#building:not(.hidden), #done:not(.hidden)').first().waitFor();
    await shot('3-building');
    await page.locator('#done:not(.hidden)').waitFor({ timeout: 120000 });
    const frame = page.frameLocator('#app');
    await frame.getByText('Launch').click();
    await frame.getByText('In orbit').waitFor();
    await frame.getByText('drawn by @orbit-ola').waitFor();
    await shot('4-done');
  });
  await step('second upload on the same sheet is refused', async () => {
    const r = await fetch(`${base}/api/submit/${code}`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: fs.readFileSync(path.join(root, 'tests/cases/pet/drawing.png')) });
    assert.equal(r.status, 409);
  });
  await step('app is served sandboxed with a no-network CSP', async () => {
    const r = await fetch(`${base}/app/${code}`);
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /^sandbox allow-scripts/);
    assert.match(csp, /default-src 'none'/);
  });
  await step('build artefacts stored: drawing, app, check, transcript, screenshot', async () => {
    const list = await (await fetch(`${base}/internal/list`, { headers: { Authorization: 'Bearer dev-build' } })).json();
    const s = list.sheets.find((x) => x.id === 'SAT-0001');
    assert.equal(s.state, 'done');
    assert.equal(s.handle, '@orbit-ola');
    assert.equal(s.title, 'Fake Orbit');
    assert.equal(s.pass, true);
  });
  await step('published folder for the open gallery: files + public state only', async () => {
    const dir = path.join(publishDir, 'SAT-0001');
    assert.deepEqual(fs.readdirSync(dir).sort(), ['check.json', 'drawing.png', 'index.html', 'phone.png', 'state.json', 'transcript.json']);
    const st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
    assert.equal(st.handle, '@orbit-ola');
    assert.equal(st.title, 'Fake Orbit');
    assert.deepEqual(Object.keys(st).sort(), ['cost', 'handle', 'harness', 'id', 'model', 'pass', 'seconds', 'title']);
  });
  await step('done page links to the gallery entry and the repo folder', async () => {
    assert.match(await page.getAttribute('#gallery-link', 'href'), /\/apps\/event-sat-0001\/$/);
    assert.match(await page.getAttribute('#repo-link', 'href'), /\/tree\/main\/gallery\/SAT-0001$/);
  });
  await step('internal and admin endpoints need their secrets', async () => {
    assert.equal((await fetch(`${base}/internal/list`)).status, 401);
    assert.equal((await fetch(`${base}/admin`)).status, 403);
    assert.equal((await fetch(`${base}/admin?key=dev-admin`)).status, 200);
  });
  assert.deepEqual(errors, [], 'page errors: ' + errors.join('; '));
  console.log(`\n${results.length} e2e steps passed`);
} finally {
  await browser.close();
  stop();
}
