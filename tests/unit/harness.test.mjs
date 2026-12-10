// The harness against a stub OpenAI-compatible server (no real model calls).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { runAgent } from '../../harness/agent.mjs';

async function stub(script) {
  const seen = [];
  const srv = http.createServer(async (req, res) => {
    const c = []; for await (const d of req) c.push(d);
    const body = JSON.parse(Buffer.concat(c).toString());
    seen.push({ body, headers: req.headers });
    const [status, msg] = script(seen.length, body);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(status === 200 ? { model: 'stub/model', choices: [{ message: msg }], usage: { prompt_tokens: 100, completion_tokens: 10, cost: 0.001 } } : { error: 'busy' }));
  });
  await new Promise((ok) => srv.listen(0, ok));
  return { url: `http://localhost:${srv.address().port}`, seen, close: () => srv.close() };
}
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const workdir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ar-')); fs.copyFileSync(new URL('../cases/pet/drawing.png', import.meta.url), path.join(d, 'drawing.png')); return d; };

test('sends AGENT.md + the drawing, follows tool calls, logs usage', async () => {
  const s = await stub((n) => n === 1
    ? [200, { role: 'assistant', content: '', tool_calls: [call('a', 'write_file', { path: 'index.html', content: '<h1>v1</h1>' }), call('b', 'write_file', { path: '../escape.html', content: 'x' })] }]
    : n === 2 ? [200, { role: 'assistant', content: '', tool_calls: [call('c', 'edit_file', { path: 'index.html', old_text: 'v1', new_text: 'v2' })] }]
      : [200, { role: 'assistant', content: '', tool_calls: [call('d', 'finish', { summary: 'done' })] }]);
  const d = workdir();
  const log = await runAgent(d, { apiKey: 'k', baseUrl: s.url, id: 'some/model' });
  s.close();
  assert.equal(fs.readFileSync(path.join(d, 'index.html'), 'utf8'), '<h1>v2</h1>');
  assert.equal(fs.existsSync(path.join(d, '..', 'escape.html')), false);
  assert.equal(log.built, true);
  assert.equal(log.turns, 3);
  assert.equal(log.result, 'done');
  assert.equal(log.served_model, 'stub/model');
  assert.ok(Math.abs(log.usage.cost - 0.003) < 1e-9);
  const first = s.seen[0].body;
  assert.equal(first.model, 'some/model');
  assert.match(first.messages[1].content[0].text, /^# AGENT\.md/);
  assert.match(first.messages[1].content[1].image_url.url, /^data:image\/png;base64,/);
  assert.equal(s.seen[0].headers.authorization, 'Bearer k');
  // the rejected path came back to the model as a tool error
  assert.match(s.seen[1].body.messages.find((m) => m.tool_call_id === 'b').content, /^Error: Only index.html/);
});

test('accepts a page sent as plain text, retries 429s', async () => {
  const s = await stub((n) => n === 1 ? [429] : [200, { role: 'assistant', content: 'Here:\n```html\n<!doctype html><p>hi</p>\n```' }]);
  const d = workdir();
  const log = await runAgent(d, { apiKey: 'k', baseUrl: s.url });
  s.close();
  assert.equal(log.built, true);
  assert.match(fs.readFileSync(path.join(d, 'index.html'), 'utf8'), /<p>hi<\/p>/);
});

test('reports a failure when no index.html is written', async () => {
  const s = await stub(() => [200, { role: 'assistant', content: 'I cannot.' }]);
  const d = workdir();
  const log = await runAgent(d, { apiKey: 'k', baseUrl: s.url });
  s.close();
  assert.equal(log.built, false);
  assert.equal(log.is_error, true);
});
