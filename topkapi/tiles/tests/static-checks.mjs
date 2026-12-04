// Fast, dependency-free checks: every data file parses, every referenced asset exists,
// every script has valid syntax, and the data files agree with each other.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;
const ok = (m) => console.log("  ok  " + m);
const bad = (m) => { failures++; console.error("  FAIL " + m); };
const check = (cond, okMsg, badMsg) => (cond ? ok(okMsg) : bad(badMsg || okMsg));
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));

console.log("JSON data files");
const dataDir = path.join(ROOT, "data");
const data = {};
for (const f of [...fs.readdirSync(dataDir).filter((n) => n.endsWith(".json")).map((n) => "data/" + n),
                 ...fs.readdirSync(path.join(ROOT, "manifests")).filter((n) => n.endsWith(".json")).map((n) => "manifests/" + n)]) {
  try { data[f] = readJson(f); ok(f + " parses"); } catch (e) { bad(f + " is not valid JSON: " + e.message); }
}

console.log("Script syntax");
const scripts = fs.readdirSync(ROOT).filter((n) => n.endsWith(".js")).map((n) => path.join(ROOT, n));
scripts.push(path.join(ROOT, "worker/src/index.js"));
for (const file of scripts) {
  const tmp = file.replace(/\.js$/, ".__check.mjs");
  try {
    fs.copyFileSync(file, tmp);
    execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" });
    ok(path.relative(ROOT, file));
  } catch (e) { bad(path.relative(ROOT, file) + ": " + String(e.stderr || e.message).split("\n").slice(0, 3).join(" | ")); }
  finally { fs.rmSync(tmp, { force: true }); }
}

console.log("HTML references");
for (const page of ["index.html", "curator.html"]) {
  const html = fs.readFileSync(path.join(ROOT, page), "utf8");
  const refs = [...html.matchAll(/(?:src|href)="\.\/([^"?#]+)/g)].map((m) => m[1]);
  for (const ref of refs) check(fs.existsSync(path.join(ROOT, ref)), `${page} -> ${ref}`, `${page} references missing file ${ref}`);
}

console.log("Cross-file consistency");
const ref = data["data/reference-index.json"];
if (ref) {
  check(ref.records.length === ref.reference_count, `reference_count (${ref.reference_count}) matches records`,
    `reference_count ${ref.reference_count} != records ${ref.records.length}`);
  const ids = ref.records.map((r) => r[0]);
  check(new Set(ids).size === ids.length, "reference ids are unique", "duplicate reference ids");
}
const cat = data["data/catalog.json"];
if (cat) {
  check(cat.records.length === cat.record_count, `catalog record_count matches (${cat.record_count})`, "catalog record_count mismatch");
  check(new Set(cat.records.map((r) => r.id)).size === cat.records.length, "catalog ids unique", "duplicate catalog ids");
}
const guides = data["data/room-guides.json"];
const rooms = data["data/rooms.json"];
if (guides) {
  for (const g of guides.rooms) {
    let compiled = true;
    for (const pat of g.match) { try { new RegExp(pat, "i"); } catch { compiled = false; } }
    check(compiled && g.match.length > 0, `guide ${g.id}: match patterns compile`, `guide ${g.id}: bad/empty match patterns`);
    const bilingual = ["name", "summary", "period", "technique"].every((k) => g[k] && g[k].en && g[k].tr);
    check(bilingual, `guide ${g.id}: EN+TR text present`, `guide ${g.id}: missing EN or TR text`);
  }
  check(new Set(guides.rooms.map((g) => g.id)).size === guides.rooms.length, "guide ids unique", "duplicate guide ids");
}
if (guides && rooms) {
  const roomIds = new Set(rooms.rooms.map((r) => r.id));
  const missing = guides.rooms.filter((g) => !roomIds.has(g.id)).map((g) => g.id);
  check(!missing.length, "every guide matches a room in rooms.json", "guides without a room: " + missing.join(", "));
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nAll static checks passed");
