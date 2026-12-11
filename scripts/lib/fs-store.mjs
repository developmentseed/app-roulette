// The Worker's storage interface backed by a local folder instead of the GitHub repo.
// Used by scripts/dev.mjs and the tests; api/src/worker.js has the GitHub version.
import fs from 'node:fs';
import path from 'node:path';

export function fsStore(root, { dispatch = () => {} } = {}) {
  const at = (p) => {
    const f = path.resolve(root, p);
    if (!f.startsWith(path.resolve(root) + path.sep)) throw new Error('path escapes the store');
    return f;
  };
  const commits = [];
  return {
    commits,
    async read(p) { try { return new Uint8Array(fs.readFileSync(at(p))); } catch { return null; } },
    async list(p) { try { return fs.readdirSync(at(p), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } },
    async commit(files, message) {
      for (const [p, content] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(at(p)), { recursive: true });
        fs.writeFileSync(at(p), content);
      }
      commits.push({ message, files: Object.keys(files) });
    },
    async dispatch(id) { return dispatch(id); },
  };
}
