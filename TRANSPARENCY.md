# AI transparency statement

> **Every app in App Roulette is AI-generated.** An AI coding agent builds it in one shot from a
> person's hand drawing and one fixed prompt. Nobody edits the code. Model: **{{model}}** by
> {{modelMaker}}, reached through {{apiProvider}}. Your drawing and the app are published openly.

This page explains what the AI does, which models and services are involved, how we mark what
the AI made, what happens to your data, and how we read our obligations under the EU AI Act
(Regulation (EU) 2024/1689). It is kept in the repo ([TRANSPARENCY.md](https://github.com/{{repo}}/blob/main/TRANSPARENCY.md)),
so every change to it is public. Operator: **{{operator}}**. Questions or requests: {{contact}}.

*This is our own good-faith reading, not legal advice.*

## 1. What the AI does, and what it doesn't

| | |
|---|---|
| **Input** | A photo of your drawing, cropped on your phone to the drawing frame, and `AGENT.md`, the same prompt for everyone. |
| **Output** | One web page (`index.html`): a small app. |
| **AI part** | An AI model writes the app's code, in one attempt, through a minimal tool harness. |
| **Not AI** | The upload page, the crop, the QR codes, the gallery, the safety checks. |
| **Human edits** | None to the code. After generation we add a fixed credit label and a security policy (same for every app). |
| **Decisions about people** | None. The AI doesn't rank, score or judge anyone or any drawing. |

## 2. The AI system

| | |
|---|---|
| Harness | `harness/agent.mjs` (`{{harness}}`), open source in this repo. Four tools: write, read and edit `index.html`, and finish. It never runs code. |
| Model | `{{model}}` |
| Model maker | {{modelMaker}} |
| Access | {{apiProvider}}, configured to route only to model hosts that don't store or train on prompts (`data_collection: deny`) |
| Settings | temperature {{temperature}}, at most {{maxTurns}} turns, in `config.json` |
| Prompt | [`AGENT.md`](AGENT.md), SHA-256 `{{promptSha}}`, printed on every sheet |
| Harness system prompt | {{harnessSystem}} |
| Fine-tuning | None. We use the model as offered. |

The apps in the "test runs" section and on the model shoot-out page were made before the event,
with the Claude Code CLI and Anthropic's Claude models (Haiku, Sonnet, Opus). Each one says so.

## 3. How we mark AI-generated content

Every generated app, and every screenshot of one, is marked in several independent ways:

1. **Visible label in the app.** Bottom-right corner, always on top: *"AI-generated · drawn by @handle · SAT-0042"*.
   Tap it for the model, maker, provider, build time and cost. An automated check confirms the
   label is on screen and not covered, on phone and desktop. Apps that fail it are flagged.
2. **Visible label around the app.** Every gallery card says *AI-generated* with model, time and
   cost; the full-screen view says *AI-generated app*.
3. **Machine-readable, in the app.** `<meta name="ai-generated" content="true">`, a `generator`
   tag, the IPTC digital source type `trainedAlgorithmicMedia`, and a JSON-LD provenance record
   (`<script type="application/ld+json" id="ai-provenance">`) with model, maker, provider,
   harness, prompt hash, build date, duration, tokens and cost.
4. **Machine-readable, in the screenshot.** XMP metadata with `Iptc4xmpExt:DigitalSourceType`
   = `trainedAlgorithmicMedia`, plus PNG text fields.
5. **Provenance file.** `gallery/<ID>/provenance.json` holds the same record plus the SHA-256 of
   every published file. The full agent transcript (`transcript.json`) is published too.
6. **Detection.** [Check a file](verify.html) tells you whether a file came from App Roulette:
   it reads the embedded markings and looks up the file's SHA-256 in our public registry. It runs
   entirely in your browser; the file is never uploaded.

**Limits.** Metadata in code can be removed by anyone who copies the code, and there is no reliable
watermark for source code yet. The hash registry still recognises unmodified files. We don't use
C2PA signatures yet (they need a signing certificate). The Commission's Code of Practice on marking
and labelling (June 2026) defines an EU icon for AI-generated content; we use a text label for now
and plan to add the icon.

## 4. Your data

**What we collect.** The cropped photo of your drawing; your GitHub handle, if you give one; the
sheet number; build times. No accounts, no cookies, no analytics, no tracking. The crop happens on
your phone, so the rest of the sheet and its QR code are never uploaded.

**Where it goes.**

| Step | Service | Where |
|---|---|---|
| Upload, QR code check | Cloudflare Workers | Cloudflare's global network |
| Storage, publishing | GitHub (this public repo, GitHub Pages) | United States |
| Building | GitHub Actions | United States |
| The model call (drawing + prompt) | {{apiProvider}}, then a model host chosen by OpenRouter | United States and the host's region |

**Legal basis: your consent** (GDPR Art. 6(1)(a)), given with the checkbox before you upload.
Everything is published immediately under CC BY 4.0, credited to your handle or "a human".

**Changing your mind.** Open an issue ({{contact}}) or tell us at the booth, and we take your
drawing and app out of the gallery and the repo. We can rewrite the repo history on request.
Copies other people made before that (forks, downloads) are outside our control, so please don't
draw anything personal: no faces, names, phone numbers or addresses.

**The generated apps can't collect data.** They run in a sandbox with no network access, no
cookies and no storage (Content-Security-Policy `default-src 'none'`, sandboxed iframe), so an app
can't send anything anywhere, even if the model wrote code that tries.

## 5. Human oversight and limitations

- No human reviews apps before they go live; that is part of the experiment. Volunteers watch the
  gallery during the event and can hide any app at once.
- Automated checks run on every app: no network requests, no errors, label visible, credit present.
- The AI often misreads drawings, ignores parts of them or invents things. The apps are toys for a
  minute on a phone, not tools to rely on.
- The same prompt and model are used for everyone during the event; changes are visible in git.

## 6. The EU AI Act: our reading

| Provision | Applies? | What we do |
|---|---|---|
| Art. 5, prohibited practices | No | Nothing in this system comes close. |
| Art. 6 + Annex III, high-risk | No | No biometrics, employment, education access, essential services or similar. |
| Art. 50(1), people interacting with AI | Not strictly (nobody chats with the AI) | We say up front, on the sheet and the upload page, that an AI builds the app. |
| **Art. 50(2), marking synthetic content** | **Yes**: we provide a system that generates content (code, and the screenshots of it) | Machine-readable marking and detection, §3. The grace period in the AI Omnibus covers only systems on the market before 2 August 2026, so it doesn't apply to us. |
| Art. 50(4), deepfakes and public-interest text | No | We label everything anyway. |
| Art. 4, AI literacy | Yes, for the booth team | Volunteers get a briefing: what the system does, its limits, how to hide an app, how to answer data questions. |
| Ch. V, general-purpose AI models | Not on us | Those obligations sit with the model maker ({{modelMaker}}). We use the model through an API. |

Being free, open source and a one-off booth doesn't exempt Art. 50, so we treat it as fully
applicable.

## 7. Contact and changes

Operator: {{operator}}. Questions, removal requests, mistakes in this statement: {{contact}}.
History of this page: [git log](https://github.com/{{repo}}/commits/main/TRANSPARENCY.md).
