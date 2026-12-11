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
5. **Optional: type a GitHub handle** and tick the consent box, then send. The app's credit badge
   says "drawn by @handle" and we tag them in the open repo.
6. **Same link, live status:** *queued → building (1–4 min) → your app*.
7. **Straight into the open.** Nothing is embargoed: the moment an app is built it is committed to
   `gallery/SAT-0042/` in the public repo (drawing, app, screenshot, transcript) and appears in the
   gallery on Pages. The booth screen can just show the gallery, filling up live.
8. **Summary session** (day 2, or a slot near the close): we walk through the results together:
   drawn apps vs. the **nominal** ones the agent builds from *blank* sheets (see RESULTS.md: it's
   uncannily the same app every time), what people drew, where the agent ignored them.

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
               API: Cloudflare Worker, no storage (api/)         verifies token, one shot per sheet
                         │ commits gallery/<ID>/drawing.png + state.json {queued} to main (GitHub API)
                         │ workflow_dispatch build-app.yml {id}
                         ▼
               GitHub Actions, job 1 "build" (read-only token, scripts/runner.mjs)
                         │ harness/agent.mjs: AGENT.md + drawing → model on OpenRouter (config.json)
                         │ tools: write/read/edit index.html, finish. Nothing is executed.
                         │ stamp badge + CSP → check.mjs (headless rule check + phone screenshot)
                         ▼
               job 2 "publish" (repo write token, never opens model output)
                         │ commits index.html, phone.png, check.json, transcript.json,
                         │ state.json {done|failed} to gallery/<ID>/, then starts pages.yml
                         ▼
 phone polls the API (which reads state.json from the repo) ─► sees its app at <api>/app/<code>
 (CSP sandbox, opaque origin, no network). A minute later it's in the Pages gallery too.
```

| part | where it runs | why |
|---|---|---|
| participant page, gallery | GitHub Pages, deployed by `pages.yml` | static, free, open source from day one |
| crop | the participant's phone (js-aruco2, `web/s/crop.js`) | only the drawing leaves the phone; no Python/OpenCV server |
| API | Cloudflare Worker, free plan (`api/`) | Pages can't take uploads or keep the GitHub token; no card needed |
| storage | the repo itself, `gallery/<ID>/` | everything is public anyway; the gallery, the archive and the data for the summary session are one folder |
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

**Everything is open, immediately.** There is no embargo: build logs, artifacts, the committed
`gallery/` folder and the Pages gallery are all public as soon as a build finishes. The consent
checkbox on the upload page says so. The QR token still matters: it stops people who weren't at
the booth from adding apps, and gives each sheet exactly one shot.

**Where the data lives: only in the repo.** The Worker has no storage. On upload it commits the
drawing and a `state.json` (`queued`, handle, time) to `gallery/<ID>/`; the build commits the rest
and sets `done` or `failed`. The phone's status page and `<api>/app/<code>` read those files back
through the GitHub API, with ETag caching (unchanged files answer 304, which doesn't count against
GitHub's 5,000 requests/hour). Cost of this: ~2 commits per sheet (~800 for the event), and the
status says "queued" until the build is committed (no live "building" step).

**Safety.** Generated apps never run on a real origin. From the API they are served with
`Content-Security-Policy: sandbox allow-scripts; default-src 'none'; …`. On Pages
(`developmentseed.github.io` is shared with other projects) they are embedded via `srcdoc` in a
sandboxed iframe, and the stamped `<meta>` CSP blocks all network. Volunteers have
`<api>/admin?key=…` (list, hide, retry). Since apps go live without review, a volunteer keeps an
eye on the gallery during the event. "Hide" commits `hidden: true` to the sheet's `state.json`:
gone from the gallery after the next deploy, still in the repo (delete the folder for that).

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
- Cost per build through the event harness (OpenRouter, RESULTS.md round 4): Qwen4 Max ≈ $0.08
  (2–7 min), Claude Haiku 5.5 ≈ $0.005, Sonnet 5.5 ≈ $0.12, Opus 5.5 ≈ $0.23. Budget that ×
  sheets × 1.3 (retries): about $45 for 400 sheets on Qwen.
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

The apps in `tests/runs` and `tests/models-claude-code` were built with Claude Code during
planning (rounds 1–3). The apps in `tests/models` (the model shoot-out on `compare.html`, round 4)
were built with the event harness, `harness/agent.mjs`. To build a test drawing with it:

```bash
mkdir -p /tmp/try && cp tests/cases/pet/drawing.png /tmp/try/
OPENROUTER_API_KEY=… node harness/agent.mjs /tmp/try            # model from config.json
node harness/agent.mjs /tmp/try --model <openrouter-model-id>     # try another model
```

To add or rebuild a whole column on `compare.html`, run the `model-shootout` workflow (Actions tab,
or `gh workflow run model-shootout.yml -f column=<name> -f model=<openrouter-model-id>`). It
builds every drawing in `tests/models/<name>/` that has no app yet, commits the results and
redeploys Pages. To rebuild a column, delete its `index.html` files first. A new column also
needs its name added to `models` in `scripts/compare.mjs`.

Automated: `npm test` (tokens, API with a folder standing in for the repo, the GitHub storage
against a mock GitHub API, harness against a stub model, badge) and
`npm run e2e` (Chromium as an iPhone: QR link → photo → crop on the phone → upload → build with a
stub model → app). Both run in `ci.yml`.

Results: see **RESULTS.md**.

## 6. Experiment knobs (decide before printing)

1. **Anti-average clause on/off.** With it on (current), the gallery shows "humans steer".
   With it off, the summary session can show *the pull*. Option: run every sheet twice, once with
   each prompt, and compare both side by side. Strong story, double the cost.
2. **Runs per sheet.** 1 is simple. 3 shows "the model's own variance vs. the human's
   steering", a nice data-viz moment at the summary session (e.g. embed all apps' screenshots and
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

- Summary session slot: plenary, closing, or a side room? Needs 10–20 min. Material: a
  big-screen grid from all the blank apps to all the drawn ones, plus numbers from the
  `state.json`/`check.json` files (cost, time, rule checks, how many apps the agent "averaged").
- Consent wording (currently a checkbox on the upload page: published straight away under CC BY
  4.0, optional GitHub handle). Check against the SatSummit code of conduct.
- Unreviewed publishing: is a volunteer watching the gallery enough, or do we want a filter
  (e.g. a cheap model pass over each drawing) before the commit?
- Domain: the QR codes point at `config.json` → `site`. GitHub Pages under
  `developmentseed.github.io/app-roulette` works; a custom domain (e.g. `roulette.satsummit.io`)
  is nicer to read. **Decide before printing**: the URL is baked into 400 QR codes.
- Model: Qwen4 Max (config default) vs Claude Haiku/Sonnet/Opus. All four ran the 7 test cases
  through `harness/agent.mjs` (RESULTS.md round 4, `compare.html`): all pass, Qwen is the
  slowest (2–7 min per build) at $0.08. Decide whether that wait is OK at the booth.
- Accessibility: offer a "describe it to a volunteer who draws" option?
