// Print run: one A4 PDF with N unique sheets, each with its own QR + token.
//   SHEET_SECRET=... node scripts/print-batch.mjs 1 400 sheet/print-SAT-0001-0400.pdf
// Then start the server with the same SHEET_SECRET and SHEETS_ISSUED=1-400.
// Codes are never stored anywhere: the server recomputes them from the secret, so lose the
// secret and every printed sheet stops working. Keep it in a password manager.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';

const [from = 1, to = 10, out = 'sheet/print-batch.pdf'] = process.argv.slice(2);
if (!process.env.SHEET_SECRET) console.warn('WARNING: SHEET_SECRET not set: these sheets use the dev secret and are NOT safe to print.');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-'));
const merged = await PDFDocument.create();
for (let n = +from; n <= +to; n++) {
  const id = `SAT-${String(n).padStart(4, '0')}`;
  const f = path.join(tmp, `${id}.pdf`);
  execFileSync('node', [path.join(path.dirname(new URL(import.meta.url).pathname), 'make-sheet.mjs'), '--id', id, '--pdf', f]);
  const doc = await PDFDocument.load(fs.readFileSync(f));
  for (const p of await merged.copyPages(doc, doc.getPageIndices())) merged.addPage(p);
  process.stdout.write(`\r${id}`);
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, await merged.save());
console.log(`\nwrote ${out} (${+to - +from + 1} sheets)`);
