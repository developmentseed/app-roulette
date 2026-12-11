// App Roulette's coding harness: one drawing in, one index.html out.
//
//   OPENROUTER_API_KEY=... node harness/agent.mjs <workdir> [--model qwen/qwen4-max]
//
// <workdir> must contain drawing.png. The agent gets AGENT.md (verbatim, same for everyone) plus
// the drawing, and four tools: read_file, write_file, edit_file, finish. It can only touch
// <workdir>/index.html. It never runs code, so the build needs no sandbox: the generated app
// only ever runs later, in a sandboxed iframe in someone's browser.
//
// Writes <workdir>/index.html and <workdir>/transcript.json (messages, tool calls, usage, cost).
// Any OpenAI-compatible endpoint works (config.model.baseUrl); OpenRouter is the default.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));

// The harness's own framing. Kept tiny and neutral, and published: it is part of the experiment.
export const HARNESS_SYSTEM = `You are a coding agent running in a minimal harness.
You have one folder. It contains drawing.png, which you can already see.
Use the tools to create index.html. Call finish when you are done.`;

export const TOOLS = [
  { type: 'function', function: { name: 'write_file', description: 'Create or overwrite a file. Only index.html is allowed.', parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } } },
  { type: 'function', function: { name: 'read_file', description: 'Read a text file you wrote.', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } } },
  { type: 'function', function: { name: 'edit_file', description: 'Replace one exact, unique occurrence of old_text with new_text in a file.', parameters: { type: 'object', properties: { path: { type: 'string' }, old_text: { type: 'string' }, new_text: { type: 'string' } }, required: ['path', 'old_text', 'new_text'] } } },
  { type: 'function', function: { name: 'finish', description: 'Stop. Give a one-paragraph summary of what you built.', parameters: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] } } },
];

const MAX_FILE = 600_000; // a one-shot app has no business being bigger

function runTool(workdir, name, args) {
  const target = (p) => {
    if (String(p || '').replace(/^\.\//, '') !== 'index.html') throw new Error('Only index.html can be written or read. Put everything in that one file.');
    return path.join(workdir, 'index.html');
  };
  switch (name) {
    case 'write_file': {
      const f = target(args.path);
      if (typeof args.content !== 'string' || !args.content.trim()) throw new Error('content is empty');
      if (args.content.length > MAX_FILE) throw new Error(`File too large (${args.content.length} chars). Keep it under ${MAX_FILE}.`);
      fs.writeFileSync(f, args.content);
      return `Wrote index.html (${args.content.length} chars).`;
    }
    case 'read_file': {
      const f = target(args.path);
      if (!fs.existsSync(f)) throw new Error('index.html does not exist yet.');
      return fs.readFileSync(f, 'utf8');
    }
    case 'edit_file': {
      const f = target(args.path);
      if (!fs.existsSync(f)) throw new Error('index.html does not exist yet.');
      const s = fs.readFileSync(f, 'utf8');
      const n = s.split(args.old_text).length - 1;
      if (!args.old_text || n !== 1) throw new Error(`old_text must occur exactly once (found ${n}).`);
      fs.writeFileSync(f, s.replace(args.old_text, () => args.new_text));
      return 'Edited index.html.';
    }
    case 'finish':
      return 'ok';
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

async function chat(body, { baseUrl, apiKey, timeoutMs }) {
  for (let attempt = 1; ; attempt++) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        signal: ctl.signal,
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': config.site, 'X-Title': config.name },
        body: JSON.stringify(body),
      });
      const text = await r.text();
      if (r.ok) return JSON.parse(text);
      if (attempt >= 4 || ![408, 429, 500, 502, 503, 504].includes(r.status)) throw new Error(`model API ${r.status}: ${text.slice(0, 300)}`);
    } catch (e) {
      if (attempt >= 4 || e.message?.startsWith('model API')) throw e;
    } finally {
      clearTimeout(t);
    }
    await new Promise((res) => setTimeout(res, 2000 * 2 ** attempt));
  }
}

// models without reliable tool calling sometimes just answer with the page: accept that
const htmlFromText = (s) => (String(s || '').match(/```html\s*([\s\S]*?)```/i) || String(s || '').match(/(<!DOCTYPE html[\s\S]*<\/html>)/i) || [])[1];

export async function runAgent(workdir, opts = {}) {
  const { transcriptFile, apiKey: _k, baseUrl: _b, ...over } = opts;
  const m = { ...config.model, ...over };
  const apiKey = opts.apiKey ?? process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not set');
  const agentMd = fs.readFileSync(path.join(root, 'prompt/AGENT.md'), 'utf8');
  const png = fs.readFileSync(path.join(workdir, 'drawing.png')).toString('base64');
  const messages = [
    { role: 'system', content: HARNESS_SYSTEM },
    { role: 'user', content: [{ type: 'text', text: agentMd }, { type: 'image_url', image_url: { url: `data:image/png;base64,${png}` } }] },
  ];
  const log = { model: m.id, harness: 'app-roulette/harness@1', started: new Date().toISOString(), turns: 0, usage: { prompt_tokens: 0, completion_tokens: 0, cost: 0 }, events: [], result: null, is_error: false };
  const t0 = Date.now();
  try {
    for (let turn = 1; turn <= m.maxTurns; turn++) {
      log.turns = turn;
      const res = await chat({ model: m.id, messages, tools: TOOLS, tool_choice: 'auto', temperature: m.temperature, max_tokens: m.maxTokensPerTurn, usage: { include: true },
        // OpenRouter: only route to providers that don't keep or train on the prompts (the drawings)
        ...(m.dataCollection ? { provider: { data_collection: m.dataCollection } } : {}) },
        { baseUrl: (opts.baseUrl ?? process.env.OPENROUTER_BASE_URL ?? m.baseUrl).replace(/\/$/, ''), apiKey, timeoutMs: m.requestTimeoutSeconds * 1000 });
      const u = res.usage || {};
      log.usage.prompt_tokens += u.prompt_tokens || 0;
      log.usage.completion_tokens += u.completion_tokens || 0;
      log.usage.cost += u.cost || 0;
      if (res.model) log.served_model = res.model;
      const msg = res.choices?.[0]?.message || {};
      messages.push({ role: 'assistant', content: msg.content ?? '', ...(msg.tool_calls?.length ? { tool_calls: msg.tool_calls } : {}) });
      log.events.push({ turn, text: msg.content || '', tool_calls: (msg.tool_calls || []).map((c) => ({ name: c.function?.name, args_chars: (c.function?.arguments || '').length })) });

      if (!msg.tool_calls?.length) {
        const html = htmlFromText(msg.content);
        if (html && !fs.existsSync(path.join(workdir, 'index.html'))) fs.writeFileSync(path.join(workdir, 'index.html'), html);
        log.result = msg.content || '';
        break;
      }
      let finished = false;
      for (const call of msg.tool_calls) {
        let out;
        try {
          const args = JSON.parse(call.function?.arguments || '{}');
          out = runTool(workdir, call.function?.name, args);
          if (call.function?.name === 'finish') { finished = true; log.result = args.summary || ''; }
        } catch (e) {
          out = `Error: ${e.message}`;
        }
        messages.push({ role: 'tool', tool_call_id: call.id, content: out });
      }
      if (finished) break;
    }
  } catch (e) {
    log.is_error = true;
    log.error = e.message;
  }
  log.seconds = Math.round((Date.now() - t0) / 1000);
  log.built = fs.existsSync(path.join(workdir, 'index.html'));
  if (!log.built && !log.error) { log.is_error = true; log.error = 'the agent did not write index.html'; }
  fs.writeFileSync(opts.transcriptFile ?? path.join(workdir, 'transcript.json'), JSON.stringify(log, null, 2));
  return log;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const a = process.argv.slice(2);
  const workdir = path.resolve(a[0] || '.');
  const model = a.includes('--model') ? a[a.indexOf('--model') + 1] : undefined;
  const log = await runAgent(workdir, model ? { id: model } : {});
  console.log(`${log.built ? 'built' : 'FAILED'} · ${log.model} · ${log.turns} turns · ${log.seconds}s · $${log.usage.cost.toFixed(4)}${log.error ? ' · ' + log.error : ''}`);
  process.exit(log.built ? 0 : 1);
}
