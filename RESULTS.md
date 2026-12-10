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

## Round 3: cropped drawings, model shoot-out (`tests/models/`, `gallery/compare.html`)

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
