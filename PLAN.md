# App Roulette: a SatSummit Lisbon '27 booth activity

> Fixed prompt. AI drifts to the average. Your drawing steers it.

The booth asks:
if everyone gives a coding agent **the exact same prompt**, and the only thing a human
controls is **a drawing**, how far from the average can the human pull the result?

Inspired by [HUMAN.md](https://www.human-md.ai/) by Briana May ("Models are trained on the
average. The average is the floor, not the ceiling."). That framing carries into the booth:

| file | who writes it | on the sheet |
|---|---|---|
| `AGENT.md` | us, once, for everybody | printed, read-only, grey box |
| `HUMAN.md` | each participant | the big drawing frame, the only thing they can change |

---

## 1. Participant journey (about 5 minutes at the booth)

1. **Pick up a sheet and markers.** Every printed sheet has its own QR code and ID (`SAT-0042`).
2. **Read `AGENT.md`.** The full prompt is printed on the sheet. Nothing is hidden.
3. **Draw the app** in the `HUMAN.md` frame. Words, boxes, arrows, colours.
4. **Scan the QR with your own phone and photograph the drawing frame.** The page finds the four
   corner marks, straightens the drawing and cuts away everything else, on the phone. The
   participant sees exactly what the agent will see. The paper stays with them as a takeaway.
5. **Optional: type a GitHub handle** and tick the consent box, then send. Once the gallery is
   public we tag them in the open repo, and the app's credit badge says "drawn by @handle".
6. **Same link, live status:** *queued → building (1–4 min) → your app*, and nobody else's.
7. **Big reveal** (day 2, plenary or closing): the screen shows every sheet next to its app, plus
   the **nominal** section: what the agent builds from *blank* sheets (see RESULTS.md: it's
   uncannily the same app every time).
8. **After the reveal** the gallery opens and every status page links to it. The repo goes public
   under CC BY: drawings, prompt, apps and agent transcripts.

## 2. The theme constraint ("easy enough to one-shot")

`AGENT.md` fixes the domain (**satellites / EO / maps**), the tone (**playful, one minute on a
phone**) and the technical box. These rules make one-shot success very likely:

- **one self-contained `index.html`** (no build step, trivially hostable and archivable)
- **no network at all**: no tiles, CDNs, fonts or APIs. The agent draws its own maps with SVG/canvas.
  This removes the most common one-shot failure (broken external deps), and it lets the gallery
  serve every app in a locked-down sandbox
- phone-first, no data collection

The prompt includes a *deliberate* anti-averaging line ("If it is strange, build the strange thing.
Do not swap it for a generic app"). That puts the steering power in the drawing. **This is
a dial worth discussing with co-organisers**: drop those lines and the drift to the average gets
stronger and more visible. See §6.

## 3. System overview

```
 printed sheet ─ QR ─► phone: <site>/s/#SAT-0042-<token>        GitHub Pages (web/s/)
                         │ photo → find 4 ArUco marks → straighten + crop the frame, on the phone
                         │ POST the cropped PNG + optional @handle
                         ▼
               API: Cloudflare Worker + one R2 bucket (api/)     verifies token, one shot per sheet
                         │ workflow_dispatch build-app.yml {id}
                         ▼
               GitHub Actions runner (scripts/runner.mjs), one run per sheet
                         │ harness/agent.mjs: AGENT.md + drawing → model on OpenRouter (config.json)
                         │ tools: write/read/edit index.html, finish. Nothing is executed.
                         │ stamp badge + CSP → check.mjs (headless rule check + phone screenshot)
                         ▼ PUT index.html, phone.png, check.json, transcript.json → API
 phone polls the API ─► sees its app at <api>/app/<code> (CSP sandbox, opaque origin, no network)

 reveal.yml (a button in the Actions tab): opens the gallery, exports every app into gallery/<ID>/,
 commits it to the repo (that's the open-source release), redeploys Pages.
```

| part | where it runs | why |
|---|---|---|
| participant page, gallery | GitHub Pages, deployed by `pages.yml` | static, free, open source from day one |
| crop | the participant's phone (js-aruco2, `web/s/crop.js`) | only the drawing leaves the phone; no Python/OpenCV server |
| API + storage | Cloudflare Worker + R2 (`api/`) | Pages can't take uploads or keep secrets; free tier is plenty |
| builds | GitHub Actions, `build-app.yml` | ephemeral VM per build, free logs, built-in queue, no server to babysit |
| model | OpenRouter, set in `config.json` | one key, any model; switch with one line |

**Only people with a printed sheet can take part.** Each QR holds
`SAT-0042-<token>` with `token = HMAC(SHEET_SECRET, id)`, so there is no database of codes. The
Worker recomputes the token, compares in constant time, and checks that the ID is in the
printed range (`SHEETS_ISSUED=1-400`). That gives:
- a code can't be guessed (48-bit token) or forged without the secret;
- a code works **once**: after the upload, more uploads are refused (409) unless the build failed.
  Someone posting their QR online gives away nothing useful;
- sheets that weren't printed don't exist.
The code sits after `#` in the URL, so it never reaches GitHub Pages' logs.
Print with `SHEET_SECRET=… node scripts/print-batch.mjs 1 400 sheet/print.pdf` and keep the
secret in a password manager: lose it and every printed sheet stops working.

**Embargo.** Before the reveal the Pages gallery shows only the pre-event test runs, and an
event app is reachable only through its sheet's secret link. The `reveal` workflow flips the flag
and publishes everything.

**Safety.** Generated apps never run on a real origin. From the API they are served with
`Content-Security-Policy: sandbox allow-scripts; default-src 'none'; …`. On Pages
(`developmentseed.github.io` is shared with other projects) they are embedded via `srcdoc` in a
sandboxed iframe, and the stamped `<meta>` CSP blocks all network. Volunteers have
`<api>/admin?key=…` (list, hide, retry). A human skims every app before the reveal: it's a
public wall.

**Wrong or unreadable photo?** The page refuses photos without at least 3 corner marks and asks
for a retake before anything is uploaded. Failed builds can be resubmitted from the same link, or
retried by a volunteer.

### Build options we considered

| option | how | for | against |
|---|---|---|---|
| **GitHub Actions** (chosen) | Worker dispatches `build-app.yml` per sheet | free for public repos, ephemeral VM, logs + artifacts per build, 20 parallel jobs, nothing to run | 20–40 s runner start-up; needs a fine-grained token in the Worker |
| E2B / Modal / Daytona sandbox | Worker calls the sandbox API, runs the agent inside | ~1 s start, made for running untrusted agent code | another account and bill; only pays off if the agent **runs** code |
| small VM + queue | the old `server.mjs` + N workers | lowest latency, full control | someone babysits a server during the conference |
| Cloudflare Worker alone | call the model from the Worker | no runner at all | no headless browser for the check/screenshot; 15 min wall clock limits |

E2B-style sandboxing answers "the agent executes code we don't trust". Our harness never executes
anything: the model can only write one file through four tools, and the result runs later in a
sandboxed iframe in a browser. So the sandbox is the browser, and Actions is enough. If we later
let the agent test its own app (a shell, a headless browser), that's when E2B becomes worth it,
or a Claude Code / opencode harness inside the Actions VM.

## 4. Numbers to plan with

- Throughput: Actions runs up to 20 builds in parallel on a free plan. A build is runner start-up
  (~30 s) + model time (1–3 min) + check (~20 s). **300+ sheets over two days is comfortable.**
- Cost per build (OpenRouter, see RESULTS.md for measured numbers): Qwen4 Max ≈ $0.07–0.29,
  Claude Haiku ≈ $0.03, Sonnet ≈ $0.18, Opus ≈ $0.65. Budget that × sheets × 1.3 (retries).
  Cloudflare and GitHub cost nothing at this scale.
- **Pin the model** in `config.json` for the whole event. The badge and `state.json` record the
  model per app. Same prompt and same model for everyone is the point of the experiment.
- Print: 400 sheets A4 via `scripts/print-batch.mjs`, one unique QR each. Markers: 8 colours. The
  prompt rewards colour, so offer more than black.

## 5. Tests in this repo

`tests/sketches/*.js` are four synthetic "marker drawings" (rough.js and a handwriting font)
spanning the spectrum, plus blank control sheets:

| run | drawing | what it probes |
|---|---|---|
| `pet` / `pet-b` | SATAGOTCHI: a pet satellite, two screens and an arrow | multi-screen flow, follows labels; **pet-b = same sheet again (variance)** |
| `nata` | NATA FROM SPACE: find pastéis de nata on a Lisbon map before clouds | game loop, timer, its own map, local humour |
| `vinyl` | THE EARTH IS A RECORD: spin the planet, satellites are notes | weird, abstract, sound, "build the strange thing" |
| `dashboard` | a boring EO dashboard (layers, map, time series) | an *average* drawing: does it stay average? |
| `blank` ×3 | nothing drawn | **the nominal app**: what the model does with zero human input |

The apps in `tests/runs` and `tests/models` were built with Claude Code during planning
(rounds 1–3). The event harness is `harness/agent.mjs`; to build a test drawing with it:

```bash
mkdir -p /tmp/try && cp tests/cases/pet/drawing.png /tmp/try/
OPENROUTER_API_KEY=… node harness/agent.mjs /tmp/try            # model from config.json
node harness/agent.mjs /tmp/try --model <openrouter-model-id>     # try another model
```

Automated: `npm test` (tokens, API with an in-memory R2, harness against a stub model, badge) and
`npm run e2e` (Chromium as an iPhone: QR link → photo → crop on the phone → upload → build with a
stub model → app). Both run in `ci.yml`.

Results: see **RESULTS.md**.

## 6. Experiment knobs (decide before printing)

1. **Anti-average clause on/off.** With it on (current), the gallery shows "humans steer".
   With it off, the reveal can show *the pull*. Option: run every sheet twice, once with each
   prompt, and reveal both side by side. Strong story, double the cost.
2. **Runs per sheet.** 1 is simple. 3 shows "the model's own variance vs. the human's
   steering", a nice data-viz moment at the reveal (e.g. embed all apps' screenshots and
   plot how close each lands to the blank-sheet centroid).
3. **Sheet style leak.** Rounds 1–2 showed the agent copies the *sheet's own look* (paper, fonts,
   branding) into almost every app. Fixed: the phone crops to the drawing frame (ArUco corner
   marks), so the agent never sees the sheet.
4. **Let the agent look at its work?** Right now the agent has no shell or browser, so it never
   sees its app run. Every test passed anyway. Adding a screenshot tool would make it two-shot
   and slower. Keep it off: "one shot" is part of the story.
5. **Theme strictness.** "Satellites, EO or maps" lets people draw almost anything with a
   map. Tighten it (e.g. "about Lisbon from orbit") for more comparable results.

## 7. Open questions

- Reveal slot: plenary or closing? Needs ~5 min, ideally a big-screen grid that animates
  from all the blank apps to all the drawn ones.
- Consent wording (currently a checkbox on the upload page: published openly under CC BY 4.0
  after the reveal, optional GitHub handle). Check against the SatSummit code of conduct.
- Domain: the QR codes point at `config.json` → `site`. GitHub Pages under
  `developmentseed.github.io/app-roulette` works; a custom domain (e.g. `roulette.satsummit.io`)
  is nicer to read. **Decide before printing**: the URL is baked into 400 QR codes.
- Model: Qwen4 Max (config default) vs Claude Haiku/Sonnet via OpenRouter. Run the 7 test cases
  through each candidate with `harness/agent.mjs` and compare on `compare.html` before choosing.
- Accessibility: offer a "describe it to a volunteer who draws" option?
