import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const T = path.resolve(HERE, "..");
const db = new Database(":memory:");
db.pragma("foreign_keys = ON");
db.exec(fs.readFileSync(T + "/worker/schema.sql", "utf8")); db.exec(fs.readFileSync(T + "/worker/seed.sql", "utf8"));
for (const f of fs.readdirSync(T + "/worker/migrations")) db.exec(fs.readFileSync(T + "/worker/migrations/" + f, "utf8"));
// D1 shim
const D1 = { prepare(sql) { const st = db.prepare(sql); let args = [];
  const o = { bind(...a) { args = a.map(v => v === undefined ? null : v); return o; },
    async run() { st.run(...args); return { success: true }; },
    async first() { return st.get(...args) ?? null; },
    async all() { return { results: st.all(...args) }; } }; return o; } };
// R2 shim
const store = new Map(); let n = 0;
const R2 = {
  async put(k, v) { const body = typeof v === "string" ? v : Buffer.from(v); store.set(k, { body, etag: "e" + (++n) }); return { etag: "e" + n }; },
  async get(k) { const o = store.get(k); if (!o) return null; return { etag: o.etag, async json() { return JSON.parse(o.body.toString()); } }; },
  async head(k) { const o = store.get(k); return o ? { etag: o.etag, size: o.body.length, customMetadata: {} } : null; }
};
const unit = (seed) => { const v = Array.from({ length: 512 }, (_, i) => Math.sin(seed * 31 + i)); const s = Math.hypot(...v); return v.map(x => x / s); };
await R2.put("derived/visual-embeddings/mobileclip-s0-v1.json", JSON.stringify({ model_id: "Xenova/mobileclip_s0", dimensions: 512, count: 1, vectors: [{ asset_id: "OLD", record_id: "OLDREC", source_id: "DUM-2015", vector: unit(99) }] }));
const env = { DB: D1, PRIVATE_LIBRARY: R2, ADMIN_TOKEN: "secret", ALLOWED_ORIGIN: "https://mhsnlsy.github.io" };
const worker = (await import(path.join(T, "worker/src/index.js"))).default;

// Build the same request curator-batch.js sends, from the real ZIP.
const zip = fs.readFileSync(path.join(HERE, "fixtures/sample-batch.zip"));
const entries = new Map(); let off = 0;
while (zip.readUInt32LE(off) === 0x04034b50) { const size = zip.readUInt32LE(off + 18), nl = zip.readUInt16LE(off + 26), el = zip.readUInt16LE(off + 28);
  const name = zip.slice(off + 30, off + 30 + nl).toString(); const ds = off + 30 + nl + el; entries.set(name, zip.slice(ds, ds + size)); off = ds + size; }
const manifest = JSON.parse(entries.get("manifest.json"));
const items = manifest.records.flatMap((e, ri) => e.assets.map((a, ai) => ({ e, a, vec: unit(ri * 10 + ai) })));
async function send(chunk, token = "secret") {
  const recs = new Map();
  for (const it of chunk) { if (!recs.has(it.e.record.id)) recs.set(it.e.record.id, { record: it.e.record, citations: it.e.citations, assets: [] }); recs.get(it.e.record.id).assets.push({ ...it.a, vector: it.vec }); }
  const fd = new FormData();
  fd.append("batch", JSON.stringify({ format: manifest.format, sources: manifest.sources, rooms: manifest.rooms, records: [...recs.values()] }));
  for (const it of chunk) fd.append("files", new Blob([entries.get("images/" + it.a.filename)], { type: "image/jpeg" }), it.a.filename);
  const res = await worker.fetch(new Request("https://w/api/admin/add-tile-batch", { method: "POST", headers: { Authorization: "Bearer " + token, Origin: "https://mhsnlsy.github.io" }, body: fd }), env);
  return [res.status, await res.json()];
}
assert.equal((await send(items.slice(0, 1), "nope"))[0], 401, "bad token must be rejected");
{ const [st, j] = await send(items.slice(0, 2)); assert.equal(st, 200, JSON.stringify(j)); }
{ const [st, j] = await send(items.slice(2)); assert.equal(st, 200, JSON.stringify(j)); }
{ const before = JSON.parse(store.get("derived/visual-embeddings/mobileclip-s0-v1.json").body.toString()).vectors.length; const [st] = await send(items.slice(2)); assert.equal(st, 200); const after = JSON.parse(store.get("derived/visual-embeddings/mobileclip-s0-v1.json").body.toString()).vectors.length; assert.equal(after, before, "re-upload must not duplicate vectors"); }
// Each uploaded vector must find its own record first.
for (const it of items) {
  const res = await worker.fetch(new Request("https://w/api/match", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://mhsnlsy.github.io" }, body: JSON.stringify({ embedding: it.vec }) }), env);
  const j = await res.json(); const top = j.candidates?.[0];
  assert.equal(top?.recordId, it.e.record.id, `${it.a.filename} should match ${it.e.record.id}, got ${top?.recordId}`);
  assert.equal(top?.objectType, "tile-panel");
}
assert.ok(db.prepare("select count(*) n from tile_assets").get().n >= items.length, "assets stored in D1");
assert.ok([...store.keys()].some((k) => k.startsWith("reference-images/")), "images stored in R2");
const hj = await (await worker.fetch(new Request("https://w/api/health"), env)).json();
assert.equal(hj.tileBatchImportReady, true);
assert.equal(hj.tileBatchFormat, "topkapi-tile-batch/1");
console.log("worker batch import: all assertions passed (" + items.length + " vectors)");
