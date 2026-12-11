// Renders the App Roulette booth sheet.
//   node scripts/make-sheet.mjs --id SAT-0001 --pdf out.pdf            (blank printable sheet)
//   node scripts/make-sheet.mjs --id SAT-0001 --sketch pet --png out.png (simulated scanned sheet with a test drawing)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import QRCode from 'qrcode';
import fs from 'node:fs';
import { codeFor } from './lib/token.mjs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const id = args.id || 'SAT-0000';
const base = (args.base || JSON.parse(fs.readFileSync(new URL('../config.json', import.meta.url), 'utf8')).site).replace(/\/$/, '');
const font = (p) => pathToFileURL(path.join(root, 'node_modules/@fontsource', p)).href;

const agentMd = fs.readFileSync(path.join(root, 'prompt/AGENT.md'), 'utf8');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// light markdown colouring for the printed file
const agentHtml = esc(agentMd)
  .split('\n')
  .map((l) => (l.startsWith('#') ? `<b>${l}</b>` : l.replace(/`([^`]+)`/g, '<i>`$1`</i>')))
  .join('\n');

const qr = await QRCode.toString(`${base}/s/#${codeFor(id)}`, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#2a2118', light: '#0000' } });

let sketchJs = '';
if (args.sketch && args.sketch !== 'blank') {
  sketchJs = fs.readFileSync(path.join(root, 'tests/sketches', `${args.sketch}.js`), 'utf8');
}
// ArUco markers (DICT_4X4_50, ids 0-3 = TL, TR, BR, BL) just outside the drawing frame's corners.
// scripts/crop.py finds them in a phone photo and straightens the frame, so the agent sees only the drawing.
const MARKERS = JSON.parse(fs.readFileSync(path.join(root, 'scripts/lib/markers.json'), 'utf8'));
const markerSvg = (i) => `<svg class="mk mk${i}" viewBox="0 0 6 6" shape-rendering="crispEdges"><rect width="6" height="6" fill="#fff"/>${MARKERS[i].flatMap((row, y) => row.map((v, x) => (v ? '' : `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="#000"/>`))).join('')}</svg>`;
const roughJs = fs.readFileSync(path.join(root, 'node_modules/roughjs/bundled/rough.js'), 'utf8');
const scan = !!args.png;

const LOGO = '<svg viewBox="0 0 128 80" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="M88 16L72 32V8L64 0L56 8V32L40 16H0V64H40L56 48V80H72V48L88 64H128V16H88ZM16 56H8V24H16V56ZM32 56H24V24H32V56ZM104 56H96V24H104V56ZM120 56H112V24H120V56Z" fill="#1A5BDB"/></svg>';
const C = { ink: '#2a2118', paper: '#f6f6f5', paper2: '#ededec', orange: '#fd7400', yellow: '#ffcb21', blue: '#1A5BDB' };
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Cond;font-weight:600;src:url(${font('barlow-condensed/files/barlow-condensed-latin-600-normal.woff2')})}
@font-face{font-family:Cond;font-weight:800;src:url(${font('barlow-condensed/files/barlow-condensed-latin-800-normal.woff2')})}
@font-face{font-family:Barlow;font-weight:400;src:url(${font('barlow/files/barlow-latin-400-normal.woff2')})}
@font-face{font-family:Barlow;font-weight:600;src:url(${font('barlow/files/barlow-latin-600-normal.woff2')})}
@font-face{font-family:Mono;src:url(${font('ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2')})}
@font-face{font-family:Mono;font-weight:600;src:url(${font('ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2')})}
@font-face{font-family:Hand;src:url(${font('caveat/files/caveat-latin-400-normal.woff2')})}
@font-face{font-family:Hand;font-weight:700;src:url(${font('caveat/files/caveat-latin-700-normal.woff2')})}
@page{size:A4;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:210mm;height:297mm;background:${scan ? '#cfccc6' : '#fff'}}
.page{width:210mm;height:297mm;padding:9mm 10mm 8mm;background:${scan ? C.paper : '#fff'};color:${C.ink};display:flex;flex-direction:column;gap:3.5mm;font-family:Barlow;position:relative;
  ${scan ? 'transform:rotate(-0.7deg) scale(.985);box-shadow:0 1mm 4mm #0003;' : ''}}
/* invitation at the top of the sheet: same words as the landing page (scripts/build-site.mjs) */
.invite{background:${C.yellow};padding:2mm 3mm;font-size:8.2pt;line-height:1.35;display:grid;grid-template-columns:1fr 1fr;gap:4mm}
.invite p:first-child{font-weight:600}
header{display:grid;grid-template-columns:1fr auto;align-items:end;gap:4mm;border-bottom:.5mm solid ${C.ink};padding-bottom:3mm}
.brand{display:flex;align-items:center;gap:2mm;font-family:Cond;font-weight:800;font-size:10pt;letter-spacing:.3pt;text-transform:uppercase}
.brand svg{width:9mm}
h1{font-family:Cond;font-weight:800;font-size:40pt;line-height:.86;text-transform:uppercase;letter-spacing:-.3pt;margin-top:1.5mm}
.labels{display:flex;gap:2mm;align-items:center;margin-top:1.8mm}
.lis{background:${C.orange};color:${C.ink};font-family:Cond;font-weight:800;font-size:13pt;padding:0 2mm;text-transform:uppercase;line-height:1.25}
.sub{font-size:9pt;line-height:1.3;max-width:100mm}
.bubble{position:relative;background:${C.ink};color:#fff;font-family:Cond;font-weight:800;text-transform:uppercase;font-size:9pt;line-height:1.1;padding:1.6mm 2.6mm;margin-bottom:4mm;text-align:left}
.bubble:after{content:"";position:absolute;right:3mm;bottom:-2.6mm;border-width:2.7mm 2.7mm 0 0;border-style:solid;border-color:${C.ink} transparent transparent transparent}
.top{display:grid;grid-template-columns:1fr 38mm;gap:4mm}
.agent{border:.35mm solid ${C.ink};padding:2.8mm 3mm 2.4mm;position:relative;background:${C.paper2}}
.agent pre{font-family:Mono;font-size:6.1pt;line-height:1.32;white-space:pre-wrap;column-count:2;column-gap:5mm}
.agent pre b{font-weight:600}
.agent pre i{font-style:normal;color:${C.blue}}
.lock{position:absolute;top:-2.6mm;right:3mm;background:${C.ink};color:#fff;font-family:Cond;font-weight:800;font-size:7.5pt;padding:.2mm 2mm;letter-spacing:.4pt;text-transform:uppercase}
.side{display:flex;flex-direction:column;justify-content:space-between;font-size:7pt;line-height:1.35}
.qr{width:38mm;height:38mm}
.qr svg{width:100%;height:100%}
.sid{font-family:Cond;font-weight:800;font-size:17pt;letter-spacing:.6pt;text-align:center;background:${C.yellow};padding:.2mm 0}
.frame{flex:1;border:.6mm solid ${C.ink};position:relative;background:#fff;margin:7.5mm 8mm 6.5mm}
.mk{position:absolute;width:8mm;height:8mm}
.mk0{left:-9.5mm;top:-9.5mm}.mk1{right:-9.5mm;top:-9.5mm}.mk2{right:-9.5mm;bottom:-9.5mm}.mk3{left:-9.5mm;bottom:-9.5mm}
.frame .tag{position:absolute;top:-7mm;left:1mm;display:flex;align-items:center;gap:2mm}
.frame .tag b{background:${C.orange};font-family:Cond;font-weight:800;font-size:12pt;padding:0 2mm;line-height:1.3;text-transform:uppercase}
.frame .tag span{background:${scan ? C.paper : '#fff'};padding:0 1.5mm;font-size:8pt;font-weight:600}
.frame .hint{position:absolute;bottom:-5.6mm;left:1mm;right:1mm;font-size:7pt;color:${C.ink};display:flex;justify-content:space-between}
#draw{position:absolute;inset:0;width:100%;height:100%}
footer{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4mm;font-size:7pt;line-height:1.35;border-top:.5mm solid ${C.ink};padding-top:2mm}
footer b{font-family:Cond;font-weight:800;font-size:9pt;text-transform:uppercase;letter-spacing:.3pt}
.sig{border-bottom:.3mm dashed ${C.ink};height:7mm;margin:.5mm 0 1mm;font-family:Cond;font-weight:800;font-size:12pt;display:flex;align-items:flex-end;gap:.5mm}
.hand{font-family:Hand;font-weight:700;font-size:17pt;color:${C.blue};line-height:1;transform:rotate(-2deg)}
</style></head><body><div class="page">
<div class="invite"><p>We invite you to play app-roulette! Draw an app and see how a robot converts it into a working prototype. We would like to spark your imagination.</p><p>Once submitted, we would like you to think about how this human-machine interaction felt like. How much personality is still left after the AI interpreted your drawing? Compare your app with others, in what regard are all the apps the same, and where were they not?</p></div>
<header>
  <div>
    <div class="brand">${LOGO}<span>This is SatSummit</span></div>
    <h1>App Roulette</h1>
    <div class="labels"><span class="lis">Lisbon '27</span><span class="sub">Fixed prompt. AI drifts to the average. Your drawing steers it.</span></div>
  </div>
  <div class="bubble">March<br>16 &amp; 17, 2027</div>
</header>
<div class="top">
  <div class="agent"><span class="lock">AGENT.md · read-only</span><pre>${agentHtml}</pre></div>
  <div class="side">
    <div class="qr">${qr}</div>
    <div class="sid">${id}</div>
    <div><b>Done drawing?</b> Scan this, photograph the drawing frame, then watch your app being built.</div>
  </div>
</div>
<div class="frame">
  <div class="tag"><b>HUMAN.md</b><span>The only part you can write. Draw your app.</span></div>
  ${[0, 1, 2, 3].map(markerSvg).join('')}
  <svg id="draw" viewBox="0 0 1000 900" preserveAspectRatio="none"></svg>
  <div class="hint"><span>screens · buttons · arrows · words · colours. A phone outline is optional. Weird is welcome.</span><b>Photo: only this frame, all 4 ▣ corners in view</b></div>
</div>
<footer>
  <div><b>1 · Draw</b><br>Words beat pictures for the agent. Label things. Arrows mean "tap here, go there".</div>
  <div><b>2 · Snap it</b><br>Scan the QR, photograph the frame (the agent only sees what's inside it). Keep the paper: it's yours.</div>
  <div><b>3 · See it</b><br>An AI agent builds your app, labelled AI-generated, into the open gallery (CC BY). Add your GitHub handle to be tagged. Details: transparency page.</div>
</footer>
</div>
<script>${roughJs}</script>
<script>
const svg=document.getElementById('draw');const rc=rough.svg(svg);
const add=n=>svg.appendChild(n);
const M={ink:'#1d1d1f',red:'#e2382b',blue:'#1f5fd1',green:'#18924c',orange:'#f2860f',yellow:'#ffd43b',purple:'#7a3fc4',pink:'#ec5f9e'};
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const o=(c,x={})=>Object.assign({stroke:c||M.ink,strokeWidth:3.2,roughness:1.6,bowing:1.5,seed:Math.floor(rnd()*1e6)},x);
const H={
  rect:(x,y,w,h,c,x2)=>add(rc.rectangle(x,y,w,h,o(c,x2))),
  circle:(x,y,d,c,x2)=>add(rc.circle(x,y,d,o(c,x2))),
  ellipse:(x,y,w,h,c,x2)=>add(rc.ellipse(x,y,w,h,o(c,x2))),
  line:(x1,y1,x2,y2,c,x3)=>add(rc.line(x1,y1,x2,y2,o(c,x3))),
  curve:(pts,c,x)=>add(rc.curve(pts,o(c,x))),
  path:(d,c,x)=>add(rc.path(d,o(c,x))),
  arrow:(x1,y1,x2,y2,c)=>{add(rc.line(x1,y1,x2,y2,o(c)));const a=Math.atan2(y2-y1,x2-x1),L=22;
    add(rc.line(x2,y2,x2-L*Math.cos(a-.45),y2-L*Math.sin(a-.45),o(c)));add(rc.line(x2,y2,x2-L*Math.cos(a+.45),y2-L*Math.sin(a+.45),o(c)));},
  text:(x,y,s,size=34,c=M.ink,rot=0,weight=700)=>{const t=document.createElementNS('http://www.w3.org/2000/svg','text');
    t.setAttribute('x',x);t.setAttribute('y',y);t.setAttribute('font-family','Hand');t.setAttribute('font-weight',weight);t.setAttribute('font-size',size);
    t.setAttribute('fill',c);t.setAttribute('transform','rotate('+(rot+(rnd()-.5)*2.5)+' '+x+' '+y+')');t.textContent=s;add(t);},
};
${sketchJs}
</script></body></html>`;

const tmp = path.join(root, '.sheet-tmp.html');
fs.writeFileSync(tmp, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: scan ? 1.6 : 1 });
await page.goto(pathToFileURL(tmp).href);
await page.evaluate(() => document.fonts.ready);
// crop geometry in mm, relative to the page: marker squares + inner drawing area
const geo = await page.evaluate(() => {
  const mm = (px) => +(px * 25.4 / 96).toFixed(3);
  const pg = document.querySelector('.page').getBoundingClientRect();
  const box = (e) => { const b = e.getBoundingClientRect(); return { x: mm(b.left - pg.left), y: mm(b.top - pg.top), w: mm(b.width), h: mm(b.height) }; };
  const f = document.querySelector('.frame'); const bw = parseFloat(getComputedStyle(f).borderLeftWidth);
  const fb = box(f);
  return { markers: [0, 1, 2, 3].map((i) => box(document.querySelector('.mk' + i))), drawing: { x: fb.x + mm(bw), y: fb.y + mm(bw), w: fb.w - 2 * mm(bw), h: fb.h - 2 * mm(bw) } };
});
if (!args.png) fs.writeFileSync(path.join(root, 'sheet/geometry.json'), JSON.stringify(geo, null, 2));
if (args.pdf) await page.pdf({ path: args.pdf, format: 'A4', printBackground: true });
if (args.png) await page.screenshot({ path: args.png, fullPage: false });
await browser.close();
fs.unlinkSync(tmp);
console.log('wrote', args.pdf || args.png);
