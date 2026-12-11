// Provenance for every generated app: what made it, from what, how long it took, what it cost.
// One record, written three ways (EU AI Act Art. 50(2): outputs marked as AI-generated in a
// machine-readable, detectable way; see TRANSPARENCY.md):
//   - inside the app: <meta> tags + a JSON-LD block + the visible "AI-generated" badge (stamp.mjs)
//   - inside the screenshot: XMP with the IPTC digital source type (lib/png-meta.mjs)
//   - next to it: provenance.json with SHA-256 hashes, collected into the site's registry,
//     which the in-browser checker (verify.html) looks files up in
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const config = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
// IPTC NewsCodes: "Created using a model derived from sampled content" (the usual AI-generated term)
export const DIGITAL_SOURCE_TYPE = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia';
export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
export const transparencyUrl = () => `${config.site.replace(/\/$/, '')}/transparency.html`;

// meta: {id, handle}; log: the harness transcript (or a test-round summary)
export function provenance(meta = {}, log = {}, extra = {}) {
  const m = config.model;
  const handle = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(meta.handle || '') ? '@' + meta.handle : null;
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareSourceCode',
    name: extra.title || undefined,
    identifier: meta.id || undefined,
    aiGenerated: true,
    digitalSourceType: DIGITAL_SOURCE_TYPE,
    description: `Web app generated in one shot by an AI coding agent from a hand drawing${handle ? ' by ' + handle : ''}, at the ${config.event} App Roulette booth.`,
    humanInput: { kind: 'hand drawing on paper (photo, cropped)', author: handle, sheet: meta.id || null },
    prompt: { file: 'prompt/AGENT.md', sha256: extra.promptSha256 || promptHash(), sameForEveryone: true },
    generator: {
      harness: log.harness || 'app-roulette/harness@1',
      model: log.model || m.id,
      servedModel: log.served_model || null,
      modelMaker: extra.modelMaker || m.modelMaker,
      apiProvider: extra.apiProvider || m.providerName,
    },
    build: {
      date: extra.date || new Date().toISOString(),
      seconds: log.seconds ?? null,
      turns: log.turns ?? null,
      promptTokens: log.usage?.prompt_tokens ?? null,
      completionTokens: log.usage?.completion_tokens ?? null,
      costUsd: log.usage?.cost != null ? +log.usage.cost.toFixed(5) : null,
      humanEdits: 'none (a fixed credit badge and security policy are added after generation)',
    },
    publisher: { name: config.operator.name, url: `https://github.com/${config.repo}` },
    license: 'https://creativecommons.org/licenses/by/4.0/',
    transparency: transparencyUrl(),
  };
}

export function promptHash() {
  return sha256(fs.readFileSync(path.join(root, 'prompt/AGENT.md')));
}

// short human line: "qwen/qwen4-max (Alibaba Cloud (Qwen)) via OpenRouter · 142 s · $0.081"
export function summaryLine(p) {
  const g = p.generator, b = p.build;
  const api = String(g.apiProvider || '').split(' (')[0];
  return [`${g.servedModel || g.model}${g.modelMaker ? ` by ${g.modelMaker}` : ''}${api ? ` via ${api}` : ''}`, b.seconds != null ? `${b.seconds} s` : null, b.costUsd != null ? `$${b.costUsd.toFixed(3)}` : null].filter(Boolean).join(' · ');
}

// Apps from the planning test rounds (tests/runs, tests/models) were built with the Claude Code CLI
// before this marking existed. They get the same marking when the site is built.
export function testRoundProvenance({ id, handle, title, family, seconds, turns, cost, date }) {
  return provenance({ id, handle: (handle || '').replace(/^@/, '') }, { harness: 'Claude Code CLI (planning test round)', model: family ? `Claude ${family[0].toUpperCase()}${family.slice(1)}` : 'Claude', seconds, turns, usage: cost != null ? { cost } : undefined },
    { title, modelMaker: 'Anthropic', apiProvider: 'Anthropic API', date });
}
