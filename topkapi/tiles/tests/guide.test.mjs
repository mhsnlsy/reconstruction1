import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = fs.readFileSync(dir + "/app.js", "utf8");
const block = src.slice(src.indexOf("// ---- Room-level guide"), src.indexOf("function renderMatchResults"));
const data = JSON.parse(fs.readFileSync(dir + "/data/room-guides.json", "utf8"));
const state = { language: "tr", roomGuides: data.rooms.map(r => ({...r, patterns: r.match.map(s => new RegExp(s, "i"))})) };
const fn = new Function("state", block + "; return { guideForCandidate, pickRoomGuide, normalizeForMatch };");
const { guideForCandidate, pickRoomGuide } = fn(state);
const c = (tr, s, type = "source-photo") => ({ title: { tr, en: tr }, objectType: type, similarity: s });
const expect = [
  ["I. Ahmed Has Odası çini panosu", "ahmed-i-has-odasi"], ["1. Ahmed Has Odası Duvar 2", "ahmed-i-has-odasi"],
  ["3. Murad Has Odası Duvar 1", "murad-iii-has-odasi"], ["Saltanat Kapısı (Cümle Kapısı) Duvar 3", "saltanat-kapisi"],
  ["Şadırvanlı Sofa Duvar 1", "sadirvanli-sofa"], ["Kadın Efendiler Taşlığı Duvar 4", "kadin-efendiler"],
  ["Valide Sultan Dairesi Duvar 2", "valide-sultan-dairesi"], ["Valide Taşlığı Duvar 1", "valide-tasligi"],
  ["Çeşmeli Sofa Duvar 5", "cesmeli-sofa"], ["Veliaht Dairesi Duvar 1", "veliaht-dairesi"], ["Bilinmeyen kaynak fotoğrafı", undefined]];
for (const [t, id] of expect) assert.equal(guideForCandidate(c(t, .8))?.id, id, t);
assert.equal(guideForCandidate(c("Karaağalar Mescidi pano", .8, "tile-panel")), null, "catalogued panels get no room guide");
const clear = pickRoomGuide([c("I. Ahmed Has Odası çini panosu", .9), c("I. Ahmed Has Odası Duvar 1", .88), c("3. Murad Has Odası Duvar 1", .80)]);
assert.equal(clear.guide.id, "ahmed-i-has-odasi");
assert.equal(pickRoomGuide([c("Bilinmeyen", .8)]), null);
console.log("room guide logic: all assertions passed");
