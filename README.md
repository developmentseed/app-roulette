# App Roulette 🎰🛰️

A booth activity for **SatSummit Lisbon '27**. Everyone gets the same prompt (`AGENT.md`, printed
read-only on the sheet). The only thing a participant controls is a **drawing**. A coding agent
builds the app they drew, in one shot, and it goes straight into the open gallery. At the summary
session we put the drawn apps next to what the agent builds from *blank* sheets: the average.

> Fixed prompt. AI drifts to the average. Your drawing steers it.

**Site:** https://developmentseed.org/app-roulette/ (gallery, the prompt, the model shoot-out, the plan)

| | |
|---|---|
| [`PLAN.md`](PLAN.md) | concept, participant journey, architecture and the options we weighed, budget, open questions |
| [`RESULTS.md`](RESULTS.md) | what the test rounds showed |
| [`prompt/AGENT.md`](prompt/AGENT.md) | the prompt, the only one, for everybody |
| [`config.json`](config.json) | event name, site + API URLs, **model** (OpenRouter) |
| `web/` | static site: participant page `s/` (QR target, crops the photo on the phone), styles |
| `api/` | Cloudflare Worker (free plan, no storage): checks QR tokens, commits uploads to the repo, starts builds, serves apps sandboxed |
| `harness/agent.mjs` | the coding harness: AGENT.md + drawing → `index.html`, via any OpenAI-compatible API |
| `scripts/` | `runner.mjs` (one build), `build-site.mjs`, `dev.mjs`, sheet printing, checks |
| `.github/workflows/` | `pages` (site), `build-app` (one run per sheet: build, then commit to `gallery/`), `deploy-api`, `ci` |
| `sheet/` | sample A4 sheet + `geometry.json` (where the corner marks and the frame are) |
| `tests/` | synthetic drawings, the test-round apps, unit + end-to-end tests |
| `gallery/` | the event's apps, one folder per sheet, committed by `build-app` as soon as each is built |

## How it works

```
QR on the sheet → <site>/s/#SAT-0042-<token>  (GitHub Pages)
   phone photographs the frame, the page finds the 4 corner marks and crops to the drawing
   → POST to the API (Cloudflare Worker): checks the token, commits drawing.png + state.json to
     gallery/<ID>/ through the GitHub API, dispatches a build
   → GitHub Actions build-app: harness → model on OpenRouter → index.html → check
   → second job commits the result to gallery/<ID>/ → Pages redeploys: it's in the public gallery
   → the phone polls the API (which reads gallery/<ID>/state.json) and shows the app (sandboxed)

The repo is the only storage. There is no database or bucket.
```

The harness gives the model four tools (write/read/edit `index.html`, finish) and never runs code,
so builds need no sandbox. Apps only ever run in a sandboxed iframe. Details in [PLAN.md](PLAN.md).

## AI transparency (EU AI Act Art. 50)

Every app is marked as AI-generated in several layers: a visible label in the app and on every
gallery card, `ai-generated` meta tags and a JSON-LD provenance record in the HTML, IPTC
`trainedAlgorithmicMedia` XMP in the screenshots, and `gallery/<ID>/provenance.json` with the
model, maker, API provider, build time, tokens, cost and SHA-256 of each file. The site publishes
`registry.json` (all hashes), `verify.html` (check a file in your browser) and `transparency.html`
(rendered from [TRANSPARENCY.md](TRANSPARENCY.md)). The upload page explains the AI and the data
flow before people consent. `check.mjs` fails a build whose label or marking is missing.

## Try it locally

```bash
npm install
npx playwright install chromium
npm run dev:fake       # API + site on http://localhost:8787 with a stub model; prints sheet links
OPENROUTER_API_KEY=… npm run dev    # same with the real model from config.json
npm test && npm run e2e
```

Python is only needed for `plan.html` (`pip install markdown`) and the OpenCV tools in `scripts/*.py`.

## Deploy

One-time setup, about 20 minutes. Nothing here needs a server.

**1. GitHub Pages.** Settings → Pages → Source: **GitHub Actions**. Every push to `main`
deploys the site (`pages.yml`).

**2. API (Cloudflare, free plan, no card needed).** With a Cloudflare account and `npx wrangler login`:

```bash
cd api
npx wrangler secret put SHEET_SECRET    # the secret the QR codes were printed with
npx wrangler secret put ADMIN_KEY       # random; for volunteers: <api>/admin?key=…
npx wrangler secret put GITHUB_TOKEN    # fine-grained PAT, this repo only:
                                        #   Contents read/write + Actions read/write
npx wrangler deploy
```

Commits from the Worker appear under the token owner's name. A bot account or a GitHub App
token keeps them out of a person's profile.

Put the Worker's URL in `config.json` → `api` (or set the repo variable `API_URL`), and check
`SITE_ORIGIN` / `SHEETS_ISSUED` in `api/wrangler.toml`. For deploys from Actions instead, add the
secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; `deploy-api.yml` then deploys on every
change under `api/`.

**3. Builds.** Repo secret `OPENROUTER_API_KEY`. Optional repo variable `API_URL`. Test it:
Actions → build-app → Run workflow with a sheet ID that has a `gallery/<ID>/drawing.png`.

**4. Print.** Set `config.json` → `site` to the final URL first: it is baked into the QR codes.

```bash
SHEET_SECRET=… node scripts/print-batch.mjs 1 400 sheet/print-SAT-0001-0400.pdf
```

**5. Let the bot commit.** `build-app` pushes to `main` with the workflow's own token. If `main`
is branch-protected, allow GitHub Actions to bypass the rule (or point the publish job at another
branch). If the org restricts workflow permissions, allow read/write for this repo.

Volunteers: `<api>/admin?key=…` lists every sheet; `POST <api>/admin/SAT-0042/hide?key=…`
commits `hidden: true` to its `state.json`, which takes it off the phone page and, after the next
Pages deploy, out of the gallery. `…/retry` rebuilds it. The files stay in the repo; delete the
folder (and rewrite history) only if something must truly go.

Inspired by [HUMAN.md](https://www.human-md.ai/) by Briana May. A Development Seed booth.
License: code MIT, drawings, generated apps and transcripts CC BY 4.0.
