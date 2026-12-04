// Curator: upload an approved tile batch (topkapi-tile-batch/1).
//
// ZIP layout (uncompressed ZIP_STORED, as produced by tools/make_tile_batch.py):
//   manifest.json   { format, sources[], rooms[], records[{ record, citations[], assets[] }] }
//   images/<file>   one image per asset
//
// The photographs never leave the curator's browser except to the private R2
// bucket. MobileCLIP vectors are computed here, on-device, and only the new
// vectors are appended to the private visual index by the Worker.

import { embedTileImage } from "./local-ai.js";

const API_BASE = "https://topkapi-tile-api.muhsin-ulusoy.workers.dev";
const FORMAT = "topkapi-tile-batch/1";
const REQUEST_SIZE = 4; // images per Worker request

const $ = (selector) => document.querySelector(selector);
const state = { batch: null };

function show(text) {
  const output = $("#tile-batch-result");
  output.hidden = false;
  output.textContent = text;
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

function readStoredZip(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder("utf-8");
  const entries = new Map();
  let offset = 0;
  while (offset + 30 <= view.byteLength) {
    const signature = view.getUint32(offset, true);
    if (signature === 0x02014b50 || signature === 0x06054b50) break;
    if (signature !== 0x04034b50) throw new Error("ZIP yapısı tanınmadı. Claude'un hazırladığı paketi seçin.");
    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    if ((flags & 0x08) !== 0 || method !== 0) throw new Error("Paket sıkıştırılmamış (ZIP_STORED) olmalı.");
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const dataEnd = dataStart + size;
    if (dataEnd > view.byteLength) throw new Error("ZIP içinde eksik bir dosya var.");
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    if (!name.endsWith("/")) entries.set(name, bytes.subarray(dataStart, dataEnd));
    offset = dataEnd;
  }
  return entries;
}

function mimeFor(filename) {
  if (/\.png$/i.test(filename)) return "image/png";
  if (/\.webp$/i.test(filename)) return "image/webp";
  return "image/jpeg";
}

async function loadBatch(file) {
  if (!file) throw new Error("Önce bir paket seçin.");
  if (file.size > 150 * 1024 * 1024) throw new Error("Paket 150 MB'tan küçük olmalı.");
  const entries = readStoredZip(await file.arrayBuffer());
  const manifestBytes = entries.get("manifest.json");
  if (!manifestBytes) throw new Error("Pakette manifest.json yok.");
  const manifest = JSON.parse(new TextDecoder("utf-8").decode(manifestBytes));
  if (manifest.format !== FORMAT) throw new Error("Paket biçimi beklenen " + FORMAT + " değil.");
  if (!Array.isArray(manifest.records) || !manifest.records.length) throw new Error("Pakette çini kaydı yok.");

  const items = [];
  for (const entry of manifest.records) {
    if (!entry.record?.id || !Array.isArray(entry.assets) || !entry.assets.length) {
      throw new Error("Bir kayıtta kimlik veya fotoğraf eksik.");
    }
    for (const asset of entry.assets) {
      const data = entries.get("images/" + asset.filename);
      if (!data) throw new Error("Fotoğraf pakette bulunamadı: " + asset.filename);
      if (data.byteLength > 4 * 1024 * 1024) throw new Error(asset.filename + " 4 MB sınırını aşıyor.");
      items.push({ entry, asset, blob: new Blob([data], { type: mimeFor(asset.filename) }) });
    }
  }
  return { manifest, items };
}

function renderPreview(batch) {
  const host = $("#tile-batch-preview");
  host.innerHTML = "";
  host.hidden = false;
  const summary = document.createElement("p");
  summary.className = "tile-batch-summary";
  summary.textContent = batch.manifest.records.length + " çini kaydı · " + batch.items.length + " fotoğraf" +
    (batch.manifest.prepared_at ? " · hazırlanma: " + batch.manifest.prepared_at : "");
  host.append(summary);
  for (const item of batch.items) {
    const row = document.createElement("div");
    row.className = "tile-batch-item";
    const img = document.createElement("img");
    img.alt = "";
    img.src = URL.createObjectURL(item.blob);
    const text = document.createElement("div");
    const title = document.createElement("b");
    title.textContent = item.entry.record.title_tr + " · " + item.entry.record.title_en;
    const meta = document.createElement("small");
    meta.textContent = [item.entry.record.id, item.entry.record.period_label, item.entry.record.technique_tr]
      .filter(Boolean).join(" · ");
    text.append(title, meta);
    row.append(img, text);
    host.append(row);
  }
}

async function checkWorkerReady() {
  try {
    const response = await fetch(API_BASE + "/api/health", { cache: "no-store" });
    const health = await response.json();
    return Boolean(health.tileBatchImportReady);
  } catch (error) {
    return false;
  }
}

async function postBatch(token, manifest, chunk) {
  const recordsById = new Map();
  for (const item of chunk) {
    const id = item.entry.record.id;
    if (!recordsById.has(id)) {
      recordsById.set(id, { record: item.entry.record, citations: item.entry.citations || [], assets: [] });
    }
    recordsById.get(id).assets.push({ ...item.asset, vector: item.vector });
  }
  const body = new FormData();
  body.append("batch", JSON.stringify({
    format: FORMAT,
    sources: manifest.sources || [],
    rooms: manifest.rooms || [],
    records: [...recordsById.values()]
  }));
  for (const item of chunk) body.append("files", item.blob, item.asset.filename);
  const response = await fetch(API_BASE + "/api/admin/add-tile-batch", {
    method: "POST",
    headers: { "Authorization": "Bearer " + token },
    body
  });
  let payload;
  try { payload = await response.json(); } catch (error) { payload = { ok: false, error: "HTTP " + response.status }; }
  if (!response.ok || !payload.ok) {
    if (payload.error === "unauthorized") throw new Error("Anahtar kabul edilmedi. ADMIN_TOKEN'ı kontrol edin.");
    throw new Error((payload.error || "yükleme hatası") + (payload.detail ? " · " + payload.detail : "") +
      (payload.asset ? " · " + payload.asset : ""));
  }
  return payload;
}

async function selfTest(item) {
  const response = await fetch(API_BASE + "/api/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ embedding: item.vector })
  });
  const payload = await response.json();
  const top = payload.candidates?.[0];
  return { ok: top?.recordId === item.entry.record.id, top: top?.recordId || "—" };
}

async function upload() {
  const button = $("#tile-batch-upload");
  const token = $("#tile-batch-token").value.trim();
  const batch = state.batch;
  if (!batch) return show("Önce bir paket seçin.");
  if (!token) return show("Curator token (ADMIN_TOKEN) gerekli.");

  button.disabled = true;
  const log = [];
  const say = async (line) => { log.push(line); show(log.join("\n")); await nextFrame(); };
  try {
    if (!(await checkWorkerReady())) {
      throw new Error("Worker henüz bu özelliği içermiyor. GitHub'daki worker/src/index.js kodunu Cloudflare'de deploy edin, sonra tekrar deneyin.");
    }

    await say("1/3 · Fotoğrafların görsel izi bu cihazda çıkarılıyor (ilk kullanımda model indirilir)…");
    for (let i = 0; i < batch.items.length; i++) {
      const item = batch.items[i];
      const url = URL.createObjectURL(item.blob);
      try {
        item.vector = await embedTileImage(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      await say("   " + (i + 1) + "/" + batch.items.length + " · " + item.asset.filename);
    }

    await say("2/3 · Private arşive ve veritabanına yükleniyor…");
    let indexCount = null;
    for (let i = 0; i < batch.items.length; i += REQUEST_SIZE) {
      const chunk = batch.items.slice(i, i + REQUEST_SIZE);
      const result = await postBatch(token, batch.manifest, chunk);
      indexCount = result.indexCount;
      await say("   " + Math.min(i + REQUEST_SIZE, batch.items.length) + "/" + batch.items.length + " fotoğraf yüklendi");
    }

    await say("3/3 · Tarama testi: her çini kendi fotoğrafıyla aranıyor…");
    let passed = 0;
    for (const item of batch.items) {
      // Other Worker instances refresh their cached index within ~30 s.
      let test = await selfTest(item);
      for (let attempt = 0; !test.ok && attempt < 3; attempt++) {
        await say("   … dizin güncelleniyor, 15 sn sonra tekrar deneniyor");
        await new Promise((resolve) => setTimeout(resolve, 15000));
        test = await selfTest(item);
      }
      if (test.ok) passed += 1;
      await say("   " + (test.ok ? "✓ " : "✗ ") + item.entry.record.title_tr +
        (test.ok ? "" : " · ilk sıradaki: " + test.top));
    }

    await say("\nTAMAMLANDI · " + batch.manifest.records.length + " çini eklendi · tarama dizininde " +
      indexCount + " referans · test: " + passed + "/" + batch.items.length);
  } catch (error) {
    await say("\nDURDU: " + error.message + "\nAynı paketi tekrar yüklemek güvenlidir; mevcut kayıtlar güncellenir, çift kayıt oluşmaz.");
  } finally {
    button.disabled = !state.batch;
  }
}

$("#tile-batch-zip")?.addEventListener("change", async (event) => {
  state.batch = null;
  $("#tile-batch-upload").disabled = true;
  $("#tile-batch-preview").hidden = true;
  try {
    state.batch = await loadBatch(event.target.files?.[0]);
    renderPreview(state.batch);
    $("#tile-batch-upload").disabled = false;
    show("Paket okundu. İçeriği kontrol edin, sonra anahtarı girip yükleyin.");
  } catch (error) {
    show("Paket okunamadı: " + error.message);
  }
});

$("#tile-batch-upload")?.addEventListener("click", upload);
