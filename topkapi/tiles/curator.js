
const createIndexButton = document.querySelector("#create-vector-index");
const createIndexResult = document.querySelector("#vector-index-result");

createIndexButton?.addEventListener("click", async () => {
  const tokenField = document.querySelector("#vectorize-api-token");
  const accountId = document.querySelector("#account-id").value.trim();
  const token = tokenField.value.trim();
  if (!accountId || !/^[a-f0-9]{32}$/i.test(accountId) || !token) {
    createIndexResult.hidden = false;
    createIndexResult.textContent = "Enter a valid 32-character Cloudflare Account ID and the temporary Vectorize Write API token.";
    return;
  }

  createIndexButton.disabled = true;
  createIndexButton.textContent = "Creating index…";
  createIndexResult.hidden = false;
  createIndexResult.textContent = "Sending the one-time creation request to your Topkapı Worker.";
  try {
    const response = await fetch(API_BASE + "/api/admin/create-index", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token,
        "X-Cloudflare-Account-ID": accountId
      },
      body: JSON.stringify({})
    });
    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      const detail = payload.messages?.join("\\n") || payload.detail || payload.message || payload.error || ("HTTP " + response.status);
      throw new Error(detail);
    }
    createIndexResult.textContent = [
      "Vectorize index created successfully.",
      "Name: " + payload.indexName,
      "Dimensions: " + payload.dimensions,
      "Metric: " + payload.metric,
      "Next: return to Worker Settings → Bindings and add a Vectorize binding named VECTORIZE."
    ].join("\\n");
  } catch (error) {
    createIndexResult.textContent = "Index creation failed: " + error.message;
  } finally {
    tokenField.value = "";
    createIndexButton.disabled = false;
    createIndexButton.textContent = "Create Vectorize index";
  }
});

const API_BASE = "https://topkapi-tile-api.muhsin-ulusoy.workers.dev";
const button = document.querySelector("#index-reference");
const result = document.querySelector("#result");

button?.addEventListener("click", async () => {
  const token = document.querySelector("#admin-token").value.trim();
  const assetId = document.querySelector("#asset-id").value.trim();
  if (!token || !assetId) {
    result.hidden = false;
    result.textContent = "Enter both the curator token and a reference asset ID.";
    return;
  }
  button.disabled = true;
  button.textContent = "Indexing reference…";
  result.hidden = false;
  result.textContent = "Reading the private R2 object and generating its visual embedding.";
  try {
    const response = await fetch(API_BASE + "/api/admin/index-reference", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token
      },
      body: JSON.stringify({ assetId })
    });
    const payload = await response.json();
    if (!response.ok || !payload.ok) throw new Error(payload.detail || payload.message || payload.error || ("HTTP " + response.status));
    result.textContent = [
      "Reference indexed successfully.",
      "Asset: " + payload.assetId,
      "Catalogue record: " + payload.recordId,
      "Vector ID: " + payload.vectorId,
      "Dimensions: " + payload.dimensions,
      "Model: " + payload.model,
      payload.mutationId ? "Vectorize mutation: " + payload.mutationId : ""
    ].filter(Boolean).join("\n");
    document.querySelector("#admin-token").value = "";
  } catch (error) {
    result.textContent = "Indexing failed: " + error.message;
  } finally {
    button.disabled = false;
    button.textContent = "Create private visual index";
  }
});

// Bulk import: ZIPs are deliberately generated with ZIP_STORED so the browser
// can unpack them without a third-party library or an extra service.
async function unpackStoredReferenceZip(file) {
  const MAX_MASTER_ZIP_BYTES = 180 * 1024 * 1024;
  if (!file || file.size > MAX_MASTER_ZIP_BYTES) {
    throw new Error("Choose a ZIP file smaller than 180 MB.");
  }

  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder("utf-8");
  const entries = new Map();
  let offset = 0;

  // This project creates ZIP_STORED packages. Keep byte ranges instead of
  // copying every image into memory; only the current small batch is materialized.
  while (offset + 30 <= view.byteLength) {
    const signature = view.getUint32(offset, true);
    if (signature === 0x02014b50 || signature === 0x06054b50) break;
    if (signature !== 0x04034b50) {
      throw new Error("Unsupported ZIP structure. Use the Topkapı archive ZIP prepared for this importer.");
    }
    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const uncompressedSize = view.getUint32(offset + 22, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    if ((flags & 0x08) !== 0 || method !== 0) {
      throw new Error("The archive must use the uncompressed ZIP_STORED format.");
    }
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > view.byteLength || compressedSize !== uncompressedSize) {
      throw new Error("The ZIP contains an incomplete or invalid entry.");
    }
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    if (!name.endsWith("/")) entries.set(name, { start: dataStart, end: dataEnd });
    offset = dataEnd;
  }

  const manifestEntry = entries.get("manifest.json");
  if (!manifestEntry) throw new Error("The ZIP must contain manifest.json at its root.");
  const manifestBlob = new Blob([bytes.subarray(manifestEntry.start, manifestEntry.end)]);
  const manifest = JSON.parse(await manifestBlob.text());
  if (!Array.isArray(manifest.records) || manifest.records.length === 0) {
    throw new Error("The manifest does not contain any catalogue records.");
  }
  if (manifest.index_vectors !== false) {
    throw new Error("This source archive must have index_vectors=false to avoid paid inference during ingestion.");
  }

  const tasks = [];
  for (const entry of manifest.records) {
    if (!entry.record || !Array.isArray(entry.assets) || !entry.assets.length) {
      throw new Error("A catalogue record is missing its image asset.");
    }
    for (const asset of entry.assets) {
      const zipEntry = entries.get("images/" + asset.filename);
      if (!zipEntry) throw new Error("Image not found in ZIP: " + asset.filename);
      const fileSize = zipEntry.end - zipEntry.start;
      if (fileSize <= 0 || fileSize > 4 * 1024 * 1024) {
        throw new Error(asset.filename + " exceeds the 4 MB per-image import limit.");
      }
      tasks.push({ entry: { ...entry, assets: [asset] }, asset, zipEntry });
    }
  }
  if (!tasks.length) throw new Error("The archive contains no image assets.");
  return { manifest, tasks, bytes };
}

const bulkButton = document.querySelector("#bulk-import");
if (bulkButton) {
  bulkButton.addEventListener("click", async () => {
    const zipField = document.querySelector("#bulk-zip");
    const tokenField = document.querySelector("#bulk-admin-token");
    const output = document.querySelector("#bulk-result");
    const token = tokenField.value.trim();
    const zip = zipField.files?.[0];
    output.hidden = false;
    if (!zip || !token) {
      output.textContent = "ZIP arşivini seç ve ADMIN_TOKEN değerini gir.";
      return;
    }

    bulkButton.disabled = true;
    bulkButton.textContent = "Arşiv hazırlanıyor…";
    output.textContent = "ZIP açılıyor; kayıtlar ve görseller kontrol ediliyor.";
    try {
      const unpacked = await unpackStoredReferenceZip(zip);
      const BATCH_SIZE = 3;
      const total = unpacked.tasks.length;
      const batchCount = Math.ceil(total / BATCH_SIZE);
      let storedCount = 0;
      let importedRecordCount = 0;
      const failures = [];

      for (let batchIndex = 0; batchIndex < batchCount; batchIndex++) {
        const tasks = unpacked.tasks.slice(batchIndex * BATCH_SIZE, (batchIndex + 1) * BATCH_SIZE);
        const body = new FormData();
        const batchManifest = {
          ...unpacked.manifest,
          records: tasks.map((task) => task.entry),
          index_vectors: false
        };
        body.append("manifest", JSON.stringify(batchManifest));
        for (const task of tasks) {
          const blob = new Blob(
            [unpacked.bytes.subarray(task.zipEntry.start, task.zipEntry.end)],
            { type: "image/jpeg" }
          );
          body.append("files", blob, task.asset.filename);
        }

        output.textContent = "Cloudflare aktarımı: grup " + (batchIndex + 1) + " / " + batchCount +
          "\nArşivlenen görsel: " + storedCount + " / " + total +
          "\nAI embedding: kapalı · ücretli çıkarım çağrısı yok.";

        let payload = null;
        let lastError = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const response = await fetch(API_BASE + "/api/admin/bulk-import", {
              method: "POST",
              headers: { "Authorization": "Bearer " + token },
              body
            });
            payload = await response.json();
            if (!response.ok || !payload.ok) {
              throw new Error(payload.detail || payload.message || payload.error || ("HTTP " + response.status));
            }
            lastError = null;
            break;
          } catch (error) {
            lastError = error;
          }
        }

        if (lastError) {
          failures.push("Grup " + (batchIndex + 1) + ": " + lastError.message);
        } else {
          storedCount += Number(payload.storedAssets || 0);
          importedRecordCount += Number(payload.importedRecords || 0);
          for (const error of (payload.errors || [])) {
            failures.push((error.assetId || error.file || "Görsel") + ": " + error.error);
          }
        }
      }

      let manifestKey = null;
      if (!failures.length && storedCount === total) {
        const manifestResponse = await fetch(API_BASE + "/api/admin/save-archive-manifest", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token
          },
          body: JSON.stringify(unpacked.manifest)
        });
        const manifestPayload = await manifestResponse.json();
        if (!manifestResponse.ok || !manifestPayload.ok) {
          failures.push("Ana manifest R2'ye kaydedilemedi: " + (manifestPayload.detail || manifestPayload.message || manifestPayload.error || ("HTTP " + manifestResponse.status)));
        } else {
          manifestKey = manifestPayload.key;
        }
      }

      const summary = [
        "Toplu arşiv aktarımı tamamlandı.",
        "D1'e alınan kayıt: " + importedRecordCount,
        "Özel R2'ye yüklenen görsel/kaynak levhası: " + storedCount + " / " + total,
        "Vectorize / Workers AI çağrısı: 0",
        manifestKey ? ("Ana manifest: " + manifestKey) : "Ana manifest ayrıca doğrulanmalı.",
        "Tüm kaynak varlıkları private R2 içinde tutulur.",
        failures.length ? ("Hatalı grup/görsel: " + failures.length) : "Hata: yok"
      ];
      if (failures.length) summary.push(...failures.slice(0, 20));
      output.textContent = summary.join("\n");
      if (!failures.length && storedCount === total && manifestKey) tokenField.value = "";
    } catch (error) {
      output.textContent = "Toplu aktarım hatası: " + error.message;
    } finally {
      bulkButton.disabled = false;
      bulkButton.textContent = "Tüm arşivi Cloudflare'e aktar";
    }
  });
}
