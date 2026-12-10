// Just enough of the R2 bucket API for scripts/dev.mjs and the tests.
export class MemoryBucket {
  constructor() { this.m = new Map(); }
  async put(key, value) {
    const buf = typeof value === 'string' ? new TextEncoder().encode(value) : new Uint8Array(value instanceof ArrayBuffer ? value : value.buffer ? value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) : value);
    this.m.set(key, buf);
  }
  async get(key) {
    const b = this.m.get(key);
    if (!b) return null;
    return { body: b, size: b.length, text: async () => new TextDecoder().decode(b), json: async () => JSON.parse(new TextDecoder().decode(b)), arrayBuffer: async () => b.slice().buffer };
  }
  async delete(key) { this.m.delete(key); }
  async list({ prefix = '', delimiter } = {}) {
    const keys = [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
    if (!delimiter) return { objects: keys.map((key) => ({ key })), delimitedPrefixes: [], truncated: false };
    const pre = new Set(), objects = [];
    for (const k of keys) { const i = k.indexOf(delimiter, prefix.length); i >= 0 ? pre.add(k.slice(0, i + 1)) : objects.push({ key: k }); }
    return { objects, delimitedPrefixes: [...pre], truncated: false };
  }
}
