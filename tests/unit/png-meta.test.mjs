import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { addPngMetadata, pngTextChunks } from '../../scripts/lib/png-meta.mjs';
import { provenance } from '../../scripts/lib/provenance.mjs';

function tinyPng() {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = ~0; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (~c) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.from([0, 0]))), chunk('IEND', Buffer.alloc(0))]);
}

test('PNG gets CRC-valid XMP with the IPTC AI source type, before IEND', () => {
  const out = addPngMetadata(tinyPng(), provenance({ id: 'SAT-0042' }, { model: 'm/x' }));
  const chunks = pngTextChunks(out); // throws on a bad CRC
  const x = chunks.find((c) => c.key === 'XML:com.adobe.xmp');
  assert.ok(x, 'xmp chunk');
  assert.match(x.text, /trainedAlgorithmicMedia/);
  assert.match(x.text, /m\/x/);
  assert.ok(chunks.some((c) => c.key === 'Software'));
  assert.equal(out.toString('latin1', out.length - 8, out.length - 4), 'IEND');
});
