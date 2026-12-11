# Test results

Same `AGENT.md` for every run, built headless with Claude Code (`claude -p`, Read/Write/Edit only,
no shell, no web), default model at the time of testing. Sheets are synthetic marker drawings
(`tests/sketches/`), rendered as clean scans or as messy phone photos (`scripts/phone_photo.py`).
Open `gallery/index.html` to see every sheet next to its app; click a card to run the app.

## Round 2: App Roulette sheet (SatSummit branding, GitHub handle), `tests/runs/`

| run | input | rule check | handle read | time | cost |
|---|---|---|---|---|---|
| pet / pet-b | SATAGOTCHI scan (×2) | pass / pass | @orbit-ola ✓ ✓ | 126 / 138 s | $0.51 / 0.53 |
| nata | NATA FROM SPACE scan | pass | @natafan42 ✓ | 103 s | $0.43 |
| vinyl | THE EARTH IS A RECORD scan | pass | (none) ✓ | 169 s | $0.61 |
| dashboard | generic EO dashboard scan | pass | (none) ✓ | 212 s | $0.78 |
| photo-pet / photo-nata / photo-vinyl | **phone photo**: tilted, shadow, glare, JPEG | pass ×3 | ✓ ✓ ✓ | 123–207 s | $0.51–0.76 |
| blank / -b / -c | empty frame (×3) | pass ×3 | — | 117–169 s | $0.46–0.63 |

**11/11 passed** the automated rules: one file, no network requests, no console errors,
credit line present, sheet ID read correctly. One warning: in `pet-b`, a heading on screen 2
overflows at desktop width.

Plus the end-to-end upload test (`tests/e2e-upload.mjs`, screenshots in `tests/e2e/`): an
emulated iPhone opens the QR link, takes a photo, sends it, and watches the real build (127 s)
through to its sandboxed app. It also rejects forged tokens, non-image uploads, double uploads,
the gallery before the reveal, and admin without a key.

## Round 1: first sheet design (HUMAN.md-inspired, no handle), `tests/runs-v1-offnominal/`

8/8 passed. 85–215 s, $0.46–0.83 per build.

## What we learned

1. **The average is real and very consistent.** With nothing drawn, the agent converged on
   *one* concept 3/3 times. Round 1: "draw a coastline and a satellite maps it". Round 2:
   "100% cloud cover, rub to clear it". Even the titles nearly match. This is the punchline for
   the reveal: put all the blank-sheet apps on screen and they look like one app.
2. **The average moves with the framing.** Changing only the sheet design (not the prompt)
   changed the blank-sheet attractor completely. The context *around* the human input steers too.
3. **Drawings steer hard.** Every drawn sheet produced its own app: the record player spins
   and plays notes, the nata hunt has a timer and clouds, the tamagotchi has two screens joined
   by the drawn arrow. Two runs of the same drawing (`pet`, `pet-b`) produced the same app with
   small variations. The drawing explains far more of the result than the agent's randomness does.
4. **An "average" drawing gets an average app.** The EO-dashboard sketch produced an EO
   dashboard (a charming one: the forbidden "login" became a joke). People who draw a generic
   app get a generic app: that is the lesson.
5. **The sheet's look leaks into the apps.** Most apps copy the paper texture, dot grid,
   corner ticks and fonts. In round 2 that means SatSummit-ish apps. Decide whether that is a
   house style or a bias to crop away (PLAN.md §6).
6. **Phone photos are fine.** Tilt, shadows, glare and JPEG made no difference in quality or
   handle reading. No cropping or computer vision needed.
7. **Words carry the most weight.** Labels like "if you ignore it, it drifts off into space"
   and "1.4 kcal of science" show up as real features. The sheet tells people this.

## Budget

About **$0.45–0.80 and 2–3.5 minutes per sheet**. 400 sheets ≈ $250–300, and with 6 workers
the queue clears at about 2 sheets per minute.

## Round 3: cropped drawings, model shoot-out with Claude Code (`tests/models-claude-code/`)

The agent now sees only the straightened inside of the drawing frame (ArUco corner markers +
`scripts/crop.py`). Same 7 cases × 3 models, one shot each, 21 builds run concurrently.

| model | pass | avg build | cost per app | notes |
|---|---|---|---|---|
| Haiku 5.5 | 7/7 | 131 s | **$0.02** | faithful to the drawing, plainer visuals |
| Sonnet 5.5 | 7/7 | **49 s** | $0.18 | faithful, good polish, fastest |
| Opus 5.5 | 7/7 | 166 s | $0.65 | richest detail, one layout overflow |

Without the sheet around the drawing, the blank-frame apps lost the branded look, and each model
has its *own* average: Opus went for "100% cloud cover" both times, Haiku for tap-the-satellite
photo games, Sonnet for a "blank page planet". Timings were measured with all 21 builds running at
once, so re-test speed under the real booth load.

These apps were built with the Claude Code CLI, not the event harness. Round 4 replaces them on
`compare.html`; they stay in `tests/models-claude-code/` for the record.

## Round 4: model shoot-out with the event harness (`tests/models/`, `compare.html`)

Every model now goes through what an event sheet goes through: `harness/agent.mjs` (four tools,
no shell, no browser) via OpenRouter, the same 7 cropped drawings, the same `AGENT.md`, one shot
each. Built on GitHub Actions by the `model-shootout` workflow (`scripts/build-model-column.mjs`),
one workflow run per model, the three Claude runs in parallel.

| model | pass | avg build | cost per app | turns | notes |
|---|---|---|---|---|---|
| Haiku 5.5 (`anthropic/claude-haiku-5.5`) | 7/7 | **40 s** | **$0.005** | 1 | smallest apps (10–18 KB) |
| Sonnet 5.5 (`anthropic/claude-sonnet-5.5`) | 7/7 | 63 s | $0.12 | 2–3 | |
| Opus 5.5 (`anthropic/claude-opus-5.5`) | 7/7 | 87 s | $0.23 | 1–2 | richest detail, one layout overflow (vinyl: "Drop the needle" button on phone) |
| Qwen4 Max (`qwen/qwen4-max`, event model) | 7/7 | 230 s | $0.08 | 2–7 | slowest; dashboard took 431 s, one blank sheet 7 turns |

What changed against round 3:

1. **The harness is lighter than Claude Code.** Every Claude model got cheaper (Opus $0.65 →
   $0.23, Sonnet $0.18 → $0.12, Haiku $0.02 → $0.005), mostly because they finish in 1–3 turns
   with nothing but AGENT.md and the drawing in context. Haiku (131 → 40 s) and Opus (166 → 87 s)
   got faster; Sonnet got a bit slower (49 → 63 s). Round 3 ran 21 builds at once on one machine,
   so the timings are not strictly comparable.
2. **All four still pass every rule check.** One file, no network, no console errors, credit
   line, AI marking, sheet ID and handle read correctly.
3. **Each model still has its own average.** Blank frames: Haiku made "Orbit Snap" / "Snap Orbit"
   (near-identical), Opus "100% Cloud Cover" / "Cloudy Pass" (the same cloud idea as round 3),
   Sonnet "Blank Orbit" / "What Planet Is This?", Qwen "Sat Spotter" / "Orbit Snapper" (a
   satellite photo booth both times).
4. **Qwen is the cost/quality middle**: about Haiku's price × 16, a third of Opus, and on `compare.html`
   it follows the drawings about as closely as the Claude models do. Its build time (2–7 min) is the thing to watch
   at the booth: people wait for it on their phone.

Budget with the event model: 400 sheets × $0.08 × 1.3 (retries) ≈ **$45**.
