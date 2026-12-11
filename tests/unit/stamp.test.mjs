import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stamp, readProvenance } from '../../scripts/stamp.mjs';
import { provenance, summaryLine, DIGITAL_SOURCE_TYPE } from '../../scripts/lib/provenance.mjs';

test('stamp adds CSP first in <head>, AI markers, and the visible AI label before </body>', () => {
  const out = stamp('<html><head><title>x</title></head><body><p>app</p></body></html>', { id: 'SAT-0042', handle: 'orbit-ola' });
  assert.match(out, /<head><!--ar:head--><meta http-equiv="Content-Security-Policy" content="default-src 'none'/);
  assert.match(out, /<meta name="ai-generated" content="true">/);
  assert.match(out, /AI-generated · drawn by @orbit-ola · SAT-0042<\/summary>/);
  assert.match(out, /<!--\/ar:badge--><\/body>/);
  const p = readProvenance(out);
  assert.equal(p.aiGenerated, true);
  assert.equal(p.identifier, 'SAT-0042');
  assert.equal(p.digitalSourceType, DIGITAL_SOURCE_TYPE);
});
test('stamp is idempotent and drops handles that are not GitHub handles', () => {
  const once = stamp('<body></body>', { id: 'SAT-0001', handle: '<script>' });
  assert.match(once, /drawn by a human/);
  assert.doesNotMatch(once, /<script>[^<]*<\/summary>/);
  const twice = stamp(once, { id: 'SAT-0001', handle: 'ok' });
  for (const re of [/id="ar-credit"/g, /Content-Security-Policy/g, /id="ai-provenance"/g, /name="ai-generated"/g]) assert.equal(twice.match(re).length, 1, String(re));
  assert.match(twice, /drawn by @ok/);
});
test('JSON-LD cannot break out of its script tag', () => {
  const out = stamp('<body></body>', { id: 'SAT-0002' }, provenance({ id: 'SAT-0002' }, {}, { title: '</script><img src=x onerror=alert(1)>' }));
  assert.equal(out.match(/<\/script>/g).length, 1);
  assert.equal(readProvenance(out).name, '</script><img src=x onerror=alert(1)>');
});
test('provenance carries model, provider, time and cost', () => {
  const p = provenance({ id: 'SAT-0003', handle: 'yellowcap' }, { model: 'm/x', seconds: 142, turns: 3, usage: { prompt_tokens: 10, completion_tokens: 20, cost: 0.08123 } });
  assert.equal(p.generator.model, 'm/x');
  assert.ok(p.generator.apiProvider && p.generator.modelMaker);
  assert.equal(p.build.seconds, 142);
  assert.equal(p.build.costUsd, 0.08123);
  assert.match(p.prompt.sha256, /^[0-9a-f]{64}$/);
  assert.match(summaryLine(p), /^m\/x by .+ via OpenRouter · 142 s · \$0\.081$/);
});
