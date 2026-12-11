// Embeds provenance into a PNG (the gallery screenshot of each app): an XMP packet with the IPTC
// digital source type "trainedAlgorithmicMedia" (what tools that check images for AI-generated
// content read), plus plain tEXt fields. No dependencies; chunks are inserted before IEND.
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return (buf) => { let c = 0xffffffff; for (const b of buf) c = t[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
})();

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(CRC(td));
  return Buffer.concat([len, td, crc]);
}
const tEXt = (k, v) => chunk('tEXt', Buffer.from(`${k}\0${String(v).replace(/[^\x20-\x7e]/g, '?')}`, 'latin1'));
// iTXt: keyword \0 compression-flag compression-method language \0 translated-keyword \0 text (UTF-8)
const iTXt = (k, v) => chunk('iTXt', Buffer.concat([Buffer.from(`${k}\0\0\0\0\0`, 'latin1'), Buffer.from(v, 'utf8')]));
const x = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

export function xmp(prov, what = 'Screenshot of') {
  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/">
<Iptc4xmpExt:DigitalSourceType>${x(prov.digitalSourceType)}</Iptc4xmpExt:DigitalSourceType>
<xmp:CreatorTool>${x(`App Roulette (${prov.generator.harness}) · ${prov.generator.servedModel || prov.generator.model}`)}</xmp:CreatorTool>
<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${x(`${what} an AI-generated app. ${prov.description}`)}</rdf:li></rdf:Alt></dc:description>
<xmpRights:WebStatement>${x(prov.transparency)}</xmpRights:WebStatement>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="r"?>`;
}

export function addPngMetadata(png, prov) {
  const buf = Buffer.from(png);
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  const iend = buf.lastIndexOf(Buffer.from('IEND', 'latin1')) - 4;
  const extra = Buffer.concat([
    iTXt('XML:com.adobe.xmp', xmp(prov)),
    tEXt('Software', `App Roulette (${prov.generator.harness})`),
    tEXt('Comment', `AI-generated content: screenshot of an app built by ${prov.generator.servedModel || prov.generator.model}. ${prov.transparency}`),
  ]);
  return Buffer.concat([buf.subarray(0, iend), extra, buf.subarray(iend)]);
}

// list chunks {type, text} (tests, verify)
export function pngTextChunks(png) {
  const buf = Buffer.from(png), out = [];
  for (let i = 8; i < buf.length;) {
    const len = buf.readUInt32BE(i), type = buf.toString('latin1', i + 4, i + 8), data = buf.subarray(i + 8, i + 8 + len);
    if (CRC(buf.subarray(i + 4, i + 8 + len)) !== buf.readUInt32BE(i + 8 + len)) throw new Error(`bad CRC in ${type}`);
    if (type === 'tEXt' || type === 'iTXt') out.push({ type, key: data.toString('latin1', 0, data.indexOf(0)), text: data.toString('utf8') });
    i += 12 + len;
  }
  return out;
}
