// Per-sheet secret token: the QR on sheet SAT-0042 points to /s/SAT-0042-<token>.
// token = first 8 chars of base64url(HMAC-SHA256(SHEET_SECRET, id)). Keep SHEET_SECRET out of the repo.
import crypto from 'node:crypto';

const secret = () => process.env.SHEET_SECRET || 'dev-only-secret';
export const tokenFor = (id) => crypto.createHmac('sha256', secret()).update(id).digest('base64url').slice(0, 8);
export const codeFor = (id) => `${id}-${tokenFor(id)}`;
// Only sheets that were actually printed are valid: SHEETS_ISSUED="1-400" (default 1-9999).
const issued = () => (process.env.SHEETS_ISSUED || '1-9999').split(',').map((r) => r.split('-').map(Number));
const isIssued = (id) => { const n = +id.slice(4); return issued().some(([a, b = a]) => n >= a && n <= b); };
// returns the sheet ID if the code is genuine (right token, printed range), otherwise null
export function parseCode(code) {
  const m = /^(SAT-\d{4})-([\w-]{8})$/.exec(code || '');
  if (!m || !isIssued(m[1])) return null;
  const a = Buffer.from(m[2]), b = Buffer.from(tokenFor(m[1]));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? m[1] : null;
}
