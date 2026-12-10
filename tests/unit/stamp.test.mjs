import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stamp } from '../../scripts/stamp.mjs';

test('stamp adds CSP first in <head> and the credit badge before </body>', () => {
  const out = stamp('<html><head><title>x</title></head><body><p>app</p></body></html>', { id: 'SAT-0042', handle: 'orbit-ola' });
  assert.match(out, /<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'/);
  assert.match(out, /drawn by @orbit-ola · built by an agent · SAT-0042<\/div><\/body>/);
});
test('stamp is idempotent and drops handles that are not GitHub handles', () => {
  const once = stamp('<body></body>', { id: 'SAT-0001', handle: '<script>' });
  assert.match(once, /drawn by a human · built by an agent/);
  const twice = stamp(once, { id: 'SAT-0001', handle: 'ok' });
  assert.equal(twice.match(/ar-credit/g).length, 1);
  assert.equal(twice.match(/Content-Security-Policy/g).length, 1);
});
