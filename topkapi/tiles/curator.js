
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


// Private archive verification and curator-only source browser.
(() => {
  const verifyButton = document.querySelector("#archive-verify");
  if (!verifyButton) return;

  const tokenField = document.querySelector("#bulk-admin-token");
  const statusOutput = document.querySelector("#archive-status-result");
  const recordsHost = document.querySelector("#archive-records");
  const pageLabel = document.querySelector("#archive-page-label");
  const prevButton = document.querySelector("#archive-prev");
  const nextButton = document.querySelector("#archive-next");
  const searchButton = document.querySelector("#archive-search");
  const queryField = document.querySelector("#archive-query");
  const sourceField = document.querySelector("#archive-source");
  const pageSize = 30;
  let offset = 0;
  let total = 0;

  const getToken = () => tokenField.value.trim();
  const showError = (node, message) => {
    node.hidden = false;
    node.textContent = message;
  };

  verifyButton.addEventListener("click", async () => {
    const token = getToken();
    if (!token) {
      showError(statusOutput, "Önce yukarıdaki ADMIN_TOKEN alanına mevcut curator token değerini gir.");
      return;
    }
    verifyButton.disabled = true;
    verifyButton.textContent = "Denetleniyor…";
    showError(statusOutput, "D1, R2 nesne listesi ve özel ana manifest karşılaştırılıyor.");
    try {
      const response = await fetch(API_BASE + "/api/admin/archive-status", {
        headers: { "Authorization": "Bearer " + token },
        cache: "no-store"
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.detail || data.message || data.error || ("HTTP " + response.status));
      const lines = [
        data.integrityOk ? "ARŞİV BÜTÜNLÜĞÜ DOĞRULANDI" : "ARŞİVDE EKSİK / EŞLEŞMEYEN ÖĞE VAR",
        "D1 toplam kayıt: " + data.database.totalRecords,
        "Ana manifestteki kayıt: " + data.archive.expectedRecords + " · D1'de eşleşen: " + data.archive.matchedRecords,
        "Ana manifestteki görsel: " + data.archive.expectedAssets + " · D1'de eşleşen: " + data.archive.matchedAssets,
        "R2 private görsel nesnesi: " + data.r2.referenceObjects + " · " + (data.r2.referenceBytes / 1048576).toFixed(1) + " MB",
        "D1 kaynak atfı: " + data.database.totalCitations,
        "R2'de eksik görsel: " + data.r2.missingAssetObjects,
        "R2 nesnesi bulunmayan D1 kaydı: " + data.r2.databaseAssetsWithoutObject,
        "Vectorize embedding: " + data.database.indexedAssets,
        "Öğe türleri: " + Object.entries(data.database.objectTypes).map(([key, value]) => key + " " + value).join(" · "),
        data.archive.manifestPresent ? "Ana manifest: bulundu · private" : "Ana manifest: bulunamadı",
        "Hak durumu: inceleme gerekli · yayın kapalı"
      ];
      for (const source of data.sources || []) {
        lines.push(source.id + ": " + source.record_count + " kayıt · " + source.asset_count + " görsel");
      }
      showError(statusOutput, lines.join("\n"));
      statusOutput.dataset.integrity = data.integrityOk ? "ok" : "warning";
      await loadRecords();
    } catch (error) {
      showError(statusOutput, "Doğrulama başarısız: " + error.message);
      statusOutput.dataset.integrity = "error";
    } finally {
      verifyButton.disabled = false;
      verifyButton.textContent = "Arşiv bütünlüğünü doğrula";
    }
  });

  async function loadRecords() {
    const token = getToken();
    if (!token) {
      showError(recordsHost, "Kaynak dizinini açmak için ADMIN_TOKEN gir.");
      return;
    }
    recordsHost.textContent = "Kaynak kayıtları yükleniyor…";
    const params = new URLSearchParams({
      limit: String(pageSize),
      offset: String(offset)
    });
    const q = queryField.value.trim();
    const source = sourceField.value;
    if (q) params.set("q", q);
    if (source) params.set("source", source);
    try {
      const response = await fetch(API_BASE + "/api/admin/archive-records?" + params.toString(), {
        headers: { "Authorization": "Bearer " + token },
        cache: "no-store"
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.detail || data.message || data.error || ("HTTP " + response.status));
      total = data.total;
      recordsHost.innerHTML = "";
      if (!data.records.length) {
        recordsHost.textContent = "Bu aramayla eşleşen özel kaynak kaydı yok.";
      } else {
        for (const record of data.records) {
          const item = document.createElement("article");
          item.className = "archive-record";
          const head = document.createElement("div");
          head.className = "archive-record-head";
          const id = document.createElement("span");
          id.className = "record-number";
          id.textContent = record.id;
          const type = document.createElement("span");
          type.className = "archive-type";
          type.textContent = record.object_type === "tile-panel" ? "ÇİNİ PANO" :
            record.object_type === "source-page-plate" ? "KAYNAK LEVHASI" : "KAYNAK FOTOĞRAFI";
          head.append(id, type);
          const title = document.createElement("h4");
          title.textContent = record.title_tr || record.title_en || "Başlıksız kaynak";
          const meta = document.createElement("p");
          const sourceNames = (record.source_ids || "").split(",").filter(Boolean);
          const pageRefs = (record.pdf_page_refs || "").replace(/\[/g, "").replace(/\]/g, "").replace(/,/g, " · ");
          const printedRefs = (record.printed_page_refs || "").replace(/\[/g, "").replace(/\]/g, "").replace(/,/g, " · ");
          meta.textContent = [
            sourceNames.join(" · "),
            record.photo_numbers ? "Fotoğraf " + record.photo_numbers : "",
            pageRefs ? "PDF s. " + pageRefs : "",
            printedRefs ? "Basılı s. " + printedRefs : "",
            (record.asset_count || 0) + " özel görsel"
          ].filter(Boolean).join("  |  ");
          const note = document.createElement("small");
          note.textContent = "Taslak · hak incelemesi bekliyor · kamuya açık değil";
          item.append(head, title, meta, note);
          recordsHost.append(item);
        }
      }
      pageLabel.textContent = total ? (offset + 1) + "–" + Math.min(offset + data.records.length, total) + " / " + total : "0 kayıt";
      prevButton.disabled = offset === 0;
      nextButton.disabled = offset + pageSize >= total;
    } catch (error) {
      showError(recordsHost, "Kaynak dizini yüklenemedi: " + error.message);
      pageLabel.textContent = "Yükleme hatası";
      prevButton.disabled = true;
      nextButton.disabled = true;
    }
  }

  searchButton.addEventListener("click", () => {
    offset = 0;
    loadRecords();
  });
  queryField.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      offset = 0;
      loadRecords();
    }
  });
  sourceField.addEventListener("change", () => {
    offset = 0;
    loadRecords();
  });
  prevButton.addEventListener("click", () => {
    offset = Math.max(0, offset - pageSize);
    loadRecords();
  });
  nextButton.addEventListener("click", () => {
    offset += pageSize;
    loadRecords();
  });
})();


// Original thesis/book PDFs: three ZIP_STORED parts, streamed one document at a time.
async function unpackStoredOriginalPdfZip(file) {
  const MAX_BUNDLE_BYTES = 110 * 1024 * 1024;
  const MAX_PDF_BYTES = 99_000_000;
  if (!file || file.size <= 0 || file.size > MAX_BUNDLE_BYTES) {
    throw new Error("Her ZIP paketi 110 MB altında olmalı.");
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder("utf-8");
  const entries = new Map();
  let offset = 0;

  while (offset + 30 <= view.byteLength) {
    const signature = view.getUint32(offset, true);
    if (signature === 0x02014b50 || signature === 0x06054b50) break;
    if (signature !== 0x04034b50) {
      throw new Error(file.name + ": desteklenmeyen ZIP yapısı.");
    }
    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const uncompressedSize = view.getUint32(offset + 22, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    if ((flags & 0x08) !== 0 || method !== 0) {
      throw new Error(file.name + ": ZIP_STORED biçiminde olmalı.");
    }
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > view.byteLength || compressedSize !== uncompressedSize) {
      throw new Error(file.name + ": ZIP girdisi eksik veya bozuk.");
    }
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    if (!name.endsWith("/")) entries.set(name, { start: dataStart, end: dataEnd });
    offset = dataEnd;
  }

  const manifestEntry = entries.get("manifest.json");
  if (!manifestEntry) throw new Error(file.name + ": manifest.json bulunamadı.");
  const manifest = JSON.parse(await new Blob([bytes.subarray(manifestEntry.start, manifestEntry.end)]).text());
  if (manifest.archive_id !== "TOPKAPI-ORIGINAL-PDFS-2026-12-04" ||
      manifest.visibility !== "private" || manifest.total_documents !== 7 ||
      manifest.total_parts !== 3 || ![1, 2, 3].includes(manifest.bundle_part) ||
      !Array.isArray(manifest.documents) || !manifest.documents.length) {
    throw new Error(file.name + ": geçerli Topkapı orijinal PDF paketi değil.");
  }

  const documents = [];
  for (const doc of manifest.documents) {
    const entry = entries.get("pdfs/" + doc.filename);
    if (!entry) throw new Error(file.name + ": PDF bulunamadı: " + doc.filename);
    const size = entry.end - entry.start;
    if (size <= 0 || size > MAX_PDF_BYTES || size !== Number(doc.size_bytes)) {
      throw new Error(doc.source_id + ": PDF boyutu manifest ile eşleşmiyor veya 99 MB sınırını aşıyor.");
    }
    if (decoder.decode(bytes.subarray(entry.start, Math.min(entry.start + 5, entry.end))) !== "%PDF-") {
      throw new Error(doc.source_id + ": PDF imzası doğrulanamadı.");
    }
    documents.push({ metadata: doc, range: entry });
  }
  return { manifest, documents, bytes };
}

(() => {
  const uploadButton = document.querySelector("#upload-original-pdfs");
  const verifyButton = document.querySelector("#verify-original-pdfs");
  if (!uploadButton || !verifyButton) return;

  const zipInput = document.querySelector("#original-pdf-zip");
  const tokenField = document.querySelector("#bulk-admin-token");
  const uploadOutput = document.querySelector("#original-pdf-upload-result");
  const statusOutput = document.querySelector("#original-pdf-status-result");
  const expectedIds = new Set(["DUM-2015", "TOR-2019", "URK-2022", "TOK-2022", "ULU-2023", "ORT-2008", "FRE-2016"]);

  const show = (node, message) => {
    node.hidden = false;
    node.textContent = message;
  };
  const token = () => tokenField.value.trim();

  uploadButton.addEventListener("click", async () => {
    const selected = Array.from(zipInput.files || []);
    const curatorToken = token();
    if (selected.length !== 3 || !curatorToken) {
      show(uploadOutput, "Üç ZIP parçasının tamamını seç ve yukarıdaki ADMIN_TOKEN alanını doldur.");
      return;
    }

    uploadButton.disabled = true;
    verifyButton.disabled = true;
    uploadButton.textContent = "Orijinal belgeler aktarılıyor…";
    uploadOutput.dataset.integrity = "";
    show(uploadOutput, "Üç ZIP paketi sırayla açılacak; PDF'ler tek tek private R2'ye aktarılacak.");
    const seenParts = new Set();
    const seenSources = new Set();
    const allDocuments = [];
    const failures = [];
    let uploaded = 0;
    let totalBytes = 0;
    let archiveMeta = null;

    try {
      for (let zipIndex = 0; zipIndex < selected.length; zipIndex++) {
        const bundle = await unpackStoredOriginalPdfZip(selected[zipIndex]);
        const part = Number(bundle.manifest.bundle_part);
        if (seenParts.has(part)) throw new Error("Aynı ZIP paketi birden fazla seçilmiş: parça " + part);
        seenParts.add(part);
        archiveMeta = bundle.manifest;

        for (const task of bundle.documents) {
          const doc = task.metadata;
          if (!expectedIds.has(doc.source_id) || seenSources.has(doc.source_id)) {
            throw new Error("Kaynak kimliği beklenmeyen veya tekrarlı: " + doc.source_id);
          }
          seenSources.add(doc.source_id);
          allDocuments.push(doc);
          totalBytes += Number(doc.size_bytes);

          const params = new URLSearchParams({
            source_id: doc.source_id,
            filename: doc.filename,
            original_filename: doc.original_filename,
            author: doc.author,
            title: doc.title,
            year: String(doc.year),
            document_type: doc.document_type
          });
          if (doc.institution) params.set("institution", doc.institution);

          const blob = new Blob(
            [bundle.bytes.subarray(task.range.start, task.range.end)],
            { type: "application/pdf" }
          );

          show(uploadOutput,
            "Paket " + part + " / 3 · " + doc.source_id + " aktarılıyor\n" +
            "Tamamlanan PDF: " + uploaded + " / 7\n" +
            "Dosya: " + doc.original_filename + "\n" +
            "Boyut: " + (doc.size_bytes / 1048576).toFixed(1) + " MB\n" +
            "Hedef: private R2 · " + doc.r2_key);

          let lastError = null;
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const response = await fetch(API_BASE + "/api/admin/upload-original-pdf?" + params.toString(), {
                method: "POST",
                headers: {
                  "Authorization": "Bearer " + curatorToken,
                  "Content-Type": "application/pdf",
                  "X-Upload-Size": String(doc.size_bytes),
                  "X-Content-SHA256": doc.sha256
                },
                body: blob
              });
              const payload = await response.json();
              if (!response.ok || !payload.ok) {
                throw new Error(payload.detail || payload.message || payload.error || ("HTTP " + response.status));
              }
              lastError = null;
              uploaded++;
              break;
            } catch (error) {
              lastError = error;
            }
          }
          if (lastError) failures.push(doc.source_id + ": " + lastError.message);
        }
      }

      if (seenParts.size !== 3 || [1, 2, 3].some((part) => !seenParts.has(part))) {
        failures.push("Üç farklı ZIP parçasının tamamı seçilmedi.");
      }
      if (seenSources.size !== 7 || expectedIds.size !== allDocuments.length) {
        failures.push("Yedi kaynak PDF'nin tamamı pakette bulunamadı.");
      }

      let manifestKey = null;
      if (!failures.length && uploaded === 7) {
        const masterManifest = {
          schema_version: archiveMeta.schema_version,
          archive_id: archiveMeta.archive_id,
          visibility: "private",
          rights_status: "review-required",
          total_documents: 7,
          total_bytes: totalBytes,
          documents: allDocuments
        };
        const response = await fetch(API_BASE + "/api/admin/save-original-pdf-manifest", {
          method: "POST",
          headers: {
            "Authorization": "Bearer " + curatorToken,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(masterManifest)
        });
        const payload = await response.json();
        if (!response.ok || !payload.ok) {
          failures.push("Ana PDF manifesti kaydedilemedi: " + (payload.detail || payload.error || ("HTTP " + response.status)));
        } else {
          manifestKey = payload.key;
        }
      }

      const lines = [
        failures.length ? "ORİJİNAL PDF AKTARIMINDA EKSİK VAR" : "ORİJİNAL PDF AKTARIMI TAMAMLANDI",
        "Aktarılan PDF: " + uploaded + " / 7",
        "Toplam kaynak boyutu: " + (totalBytes / 1048576).toFixed(1) + " MB",
        manifestKey ? "Ana manifest: " + manifestKey : "Ana manifest: tamamlanmadı",
        "Görünürlük: private R2",
        "Hak durumu: review-required · herkese açık değil"
      ];
      if (failures.length) lines.push(...failures);
      show(uploadOutput, lines.join("\n"));
      uploadOutput.dataset.integrity = failures.length ? "warning" : "ok";

      if (!failures.length && manifestKey) await verifyOriginalPdfs();
    } catch (error) {
      show(uploadOutput, "PDF aktarımı başarısız: " + error.message);
      uploadOutput.dataset.integrity = "error";
    } finally {
      uploadButton.disabled = false;
      verifyButton.disabled = false;
      uploadButton.textContent = "7 orijinal PDF'yi private R2'ye aktar";
    }
  });

  async function verifyOriginalPdfs() {
    const curatorToken = token();
    if (!curatorToken) {
      show(statusOutput, "Önce ADMIN_TOKEN gir.");
      return;
    }
    verifyButton.disabled = true;
    verifyButton.textContent = "Doğrulanıyor…";
    show(statusOutput, "D1 kaynak belgesi kayıtları ile R2 PDF nesneleri karşılaştırılıyor.");
    try {
      const response = await fetch(API_BASE + "/api/admin/original-pdf-status", {
        headers: { "Authorization": "Bearer " + curatorToken },
        cache: "no-store"
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.detail || data.error || ("HTTP " + response.status));
      const lines = [
        data.allVerified ? "ORİJİNAL PDF ARŞİVİ DOĞRULANDI" : "ORİJİNAL PDF ARŞİVİ EKSİK",
        "D1 kayıt: " + data.totalDocuments + " / 7",
        "R2 private PDF: " + data.documents.filter((doc) => doc.r2Present && doc.sizeMatches).length + " / 7",
        "Toplam: " + (data.totalBytes / 1048576).toFixed(1) + " MB",
        "Ana manifest: " + (data.manifestMatches ? "bulundu ve eşleşiyor" : "eksik / eşleşmiyor"),
        "Hak durumu: inceleme gerekli · yayın kapalı"
      ];
      for (const doc of data.documents) {
        lines.push((doc.r2Present && doc.sizeMatches ? "✓ " : "✕ ") +
          doc.sourceId + " · " + doc.year + " · " + doc.bytes + " bayt · " + doc.originalFilename);
      }
      show(statusOutput, lines.join("\n"));
      statusOutput.dataset.integrity = data.allVerified ? "ok" : "warning";
    } catch (error) {
      show(statusOutput, "Doğrulama başarısız: " + error.message);
      statusOutput.dataset.integrity = "error";
    } finally {
      verifyButton.disabled = false;
      verifyButton.textContent = "Orijinal PDF arşivini doğrula";
    }
  }

  verifyButton.addEventListener("click", verifyOriginalPdfs);
})();


// Private PDF page-text archive: R2 text snapshot + D1 FTS5 page index.
async function unpackStoredSourceTextZip(file) {
  const MAX_BYTES = 20 * 1024 * 1024;
  if (!file || file.size <= 0 || file.size > MAX_BYTES) {
    throw new Error("Metin indeksi ZIP dosyası 20 MB altında olmalı.");
  }
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder("utf-8");
  const entries = new Map();
  let offset = 0;

  while (offset + 30 <= view.byteLength) {
    const signature = view.getUint32(offset, true);
    if (signature === 0x02014b50 || signature === 0x06054b50) break;
    if (signature !== 0x04034b50) throw new Error("Metin indeksi ZIP yapısı desteklenmiyor.");
    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const uncompressedSize = view.getUint32(offset + 22, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    if ((flags & 0x08) !== 0 || method !== 0) throw new Error("ZIP_STORED biçimindeki paket gerekli.");
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > view.byteLength || compressedSize !== uncompressedSize) {
      throw new Error("Metin indeksi ZIP girdisi eksik veya bozuk.");
    }
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    if (!name.endsWith("/")) entries.set(name, { start: dataStart, end: dataEnd });
    offset = dataEnd;
  }

  const manifestEntry = entries.get("manifest.json");
  if (!manifestEntry) throw new Error("manifest.json bulunamadı.");
  const manifestText = await new Blob([bytes.subarray(manifestEntry.start, manifestEntry.end)]).text();
  const manifest = JSON.parse(manifestText);
  if (manifest.archive_id !== "TOPKAPI-SOURCE-TEXT-INDEX-2026-12-04" ||
      manifest.visibility !== "private" || manifest.total_documents !== 7 ||
      !Array.isArray(manifest.documents) || manifest.documents.length !== 7) {
    throw new Error("Bu ZIP, doğrulanmış Topkapı PDF metin indeksi değil.");
  }
  const expectedPages = Number(manifest.total_pages);
  const actualPages = manifest.documents.reduce((sum, doc) => sum + Number(doc.pdf_pages || 0), 0);
  if (!Number.isInteger(expectedPages) || expectedPages !== actualPages) {
    throw new Error("Manifest sayfa toplamı tutarsız.");
  }
  return { manifest, entries, bytes };
}

async function sha256Hex(data) {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest)).map((v) => v.toString(16).padStart(2, "0")).join("");
}

(() => {
  const importButton = document.querySelector("#import-source-text");
  const verifyButton = document.querySelector("#verify-source-text");
  const searchButton = document.querySelector("#source-text-search");
  if (!importButton || !verifyButton || !searchButton) return;

  const fileInput = document.querySelector("#source-text-zip");
  const tokenField = document.querySelector("#bulk-admin-token");
  const importOutput = document.querySelector("#source-text-import-result");
  const statusOutput = document.querySelector("#source-text-status-result");
  const queryInput = document.querySelector("#source-text-query");
  const sourceSelect = document.querySelector("#source-text-source");
  const resultsHost = document.querySelector("#source-text-results");
  const BATCH_SIZE = 25;

  const token = () => tokenField.value.trim();
  const show = (node, message) => {
    node.hidden = false;
    node.textContent = message;
  };

  importButton.addEventListener("click", async () => {
    const curatorToken = token();
    const file = fileInput.files?.[0];
    if (!curatorToken || !file) {
      show(importOutput, "Metin indeksi ZIP dosyasını seç ve mevcut ADMIN_TOKEN değerini gir.");
      return;
    }

    importButton.disabled = true;
    verifyButton.disabled = true;
    searchButton.disabled = true;
    importButton.textContent = "Metin indeksi aktarılıyor…";
    show(importOutput, "ZIP ve kaynak hash'leri denetleniyor.");
    let uploadedDocuments = 0;
    let indexedPages = 0;

    try {
      const archive = await unpackStoredSourceTextZip(file);
      const decoder = new TextDecoder("utf-8", { fatal: true });

      for (let docIndex = 0; docIndex < archive.manifest.documents.length; docIndex++) {
        const doc = archive.manifest.documents[docIndex];
        const entry = archive.entries.get(doc.text_file);
        if (!entry) throw new Error(doc.source_id + ": metin dosyası ZIP içinde bulunamadı.");
        const raw = archive.bytes.subarray(entry.start, entry.end);
        if (raw.byteLength !== Number(doc.text_bytes)) {
          throw new Error(doc.source_id + ": metin dosyası boyutu manifest ile eşleşmiyor.");
        }
        if (await sha256Hex(raw) !== doc.text_sha256) {
          throw new Error(doc.source_id + ": metin dosyası SHA-256 doğrulaması başarısız.");
        }

        const rawBlob = new Blob([raw], { type: "application/x-ndjson" });
        show(importOutput,
          "Kaynak metni R2'ye kaydediliyor\nBelge " + (docIndex + 1) + " / 7 · " + doc.source_id +
          "\nPDF sayfası: " + doc.pdf_pages +
          "\nMetin katmanı: " + doc.text_available_pages + " sayfa · düşük metin: " + doc.low_text_pages);

        const params = {
          "X-Source-ID": doc.source_id,
          "X-PDF-SHA256": doc.pdf_sha256,
          "X-Text-SHA256": doc.text_sha256,
          "X-Upload-Size": String(raw.byteLength),
          "X-Page-Count": String(doc.pdf_pages),
          "X-Text-Pages": String(doc.text_available_pages),
          "X-Low-Text-Pages": String(doc.low_text_pages),
          "X-Text-Chars": String(doc.total_text_chars)
        };

        let storeError = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const response = await fetch(API_BASE + "/api/admin/store-source-text", {
              method: "POST",
              headers: { ...params, "Authorization": "Bearer " + curatorToken, "Content-Type": "application/x-ndjson" },
              body: rawBlob
            });
            const payload = await response.json();
            if (!response.ok || !payload.ok) {
              throw new Error(payload.detail || payload.message || payload.error || ("HTTP " + response.status));
            }
            storeError = null;
            break;
          } catch (error) {
            storeError = error;
          }
        }
        if (storeError) throw new Error(doc.source_id + " metni R2'ye yazılamadı: " + storeError.message);

        const lines = decoder.decode(raw).split("\n").filter(Boolean);
        const pages = lines.map((line) => JSON.parse(line));
        if (pages.length !== Number(doc.pdf_pages)) {
          throw new Error(doc.source_id + ": sayfa sayısı doğrulanamadı.");
        }

        const batchCount = Math.ceil(pages.length / BATCH_SIZE);
        for (let batch = 0; batch < batchCount; batch++) {
          const part = pages.slice(batch * BATCH_SIZE, (batch + 1) * BATCH_SIZE);
          const response = await fetch(API_BASE + "/api/admin/index-source-text", {
            method: "POST",
            headers: {
              "Authorization": "Bearer " + curatorToken,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ source_id: doc.source_id, pages: part })
          });
          const payload = await response.json();
          if (!response.ok || !payload.ok) {
            throw new Error(doc.source_id + " · sayfa grubu " + (batch + 1) + "/" + batchCount +
              ": " + (payload.detail || payload.message || payload.error || ("HTTP " + response.status)));
          }
          indexedPages += Number(payload.receivedPages || 0);
          show(importOutput,
            "PDF METİN İNDEKSİ OLUŞTURULUYOR\n" +
            "Belge: " + doc.source_id + " · " + (docIndex + 1) + " / 7\n" +
            "Bu PDF: " + payload.indexedPages + " / " + payload.expectedPages + " sayfa\n" +
            "Toplam indekslenen sayfa: " + indexedPages + " / " + archive.manifest.total_pages +
            "\nMetin arşivi: private R2 · arama indeksi: D1 / FTS5");
        }
        uploadedDocuments++;
      }

      const response = await fetch(API_BASE + "/api/admin/save-source-text-manifest", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + curatorToken,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(archive.manifest)
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        throw new Error(payload.detail || payload.message || payload.error || "Ana metin manifesti kaydedilemedi.");
      }

      show(importOutput, [
        "PDF METİN İNDEKSİ AKTARILDI",
        "Kaynak belge: " + uploadedDocuments + " / 7",
        "Sayfa indeksi: " + indexedPages + " / " + archive.manifest.total_pages,
        "Metin bulunan sayfa: " + archive.manifest.text_available_pages,
        "Düşük metin / görsel inceleme bekleyen: " + archive.manifest.low_text_pages,
        "Metin karakteri: " + Number(archive.manifest.total_text_chars).toLocaleString("tr-TR"),
        "R2 metin yedeği: private",
        "D1 sayfa arama: FTS5",
        "Ana manifest: " + payload.key,
        "OCR: çalıştırılmadı · düşük metinli sayfalar ayrıca incelenecek"
      ].join("\n"));
      importOutput.dataset.integrity = "ok";
      await verifySourceText();
    } catch (error) {
      show(importOutput, "Metin indeksi aktarım hatası: " + error.message +
        "\nAynı ZIP ile yeniden çalıştırabilirsin; sayfa grupları tekrar aktarılabilir.");
      importOutput.dataset.integrity = "error";
    } finally {
      importButton.disabled = false;
      verifyButton.disabled = false;
      searchButton.disabled = false;
      importButton.textContent = "Sayfa metin indeksini private R2 ve D1'e aktar";
    }
  });

  async function verifySourceText() {
    const curatorToken = token();
    if (!curatorToken) {
      show(statusOutput, "Önce ADMIN_TOKEN gir.");
      return;
    }
    verifyButton.disabled = true;
    verifyButton.textContent = "Doğrulanıyor…";
    show(statusOutput, "D1 sayfa indeksleri ile R2 metin yedekleri karşılaştırılıyor.");
    try {
      const response = await fetch(API_BASE + "/api/admin/source-text-status", {
        headers: { "Authorization": "Bearer " + curatorToken },
        cache: "no-store"
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.detail || data.error || ("HTTP " + response.status));
      const lines = [
        data.allVerified ? "PDF METİN İNDEKSİ DOĞRULANDI" : "METİN İNDEKSİ TAMAMLANMADI",
        "Kaynak PDF: " + data.totalDocuments + " / 7",
        "Sayfa indeksi: " + data.indexedPages + " / " + data.totalPages,
        "Metin bulunan sayfa: " + data.textAvailablePages,
        "Düşük metinli sayfa: " + data.lowTextPages + " · OCR/görsel inceleme kuyruğu",
        "Toplam metin: " + Number(data.totalTextChars).toLocaleString("tr-TR") + " karakter",
        "Ana manifest: " + (data.manifestMatches ? "eşleşiyor" : "eksik / eşleşmiyor")
      ];
      for (const doc of data.documents || []) {
        lines.push((doc.indexed ? "✓ " : "✕ ") + doc.sourceId + " · " +
          doc.indexedPages + " / " + doc.pages + " sayfa · düşük metin " + doc.lowTextPages);
      }
      show(statusOutput, lines.join("\n"));
      statusOutput.dataset.integrity = data.allVerified ? "ok" : "warning";
    } catch (error) {
      show(statusOutput, "Metin indeksi doğrulanamadı: " + error.message);
      statusOutput.dataset.integrity = "error";
    } finally {
      verifyButton.disabled = false;
      verifyButton.textContent = "Metin indeksini doğrula";
    }
  }

  verifyButton.addEventListener("click", verifySourceText);

  async function searchSourceText() {
    const curatorToken = token();
    const q = queryInput.value.trim();
    if (!curatorToken || !q) {
      show(resultsHost, "Arama için ADMIN_TOKEN ve en az bir kelime gerekli.");
      return;
    }
    searchButton.disabled = true;
    searchButton.textContent = "Aranıyor…";
    show(resultsHost, "Yedi kaynakta sayfa bazlı arama yapılıyor.");
    try {
      const params = new URLSearchParams({ q: q, limit: "16" });
      if (sourceSelect.value) params.set("source", sourceSelect.value);
      const response = await fetch(API_BASE + "/api/admin/source-text-search?" + params.toString(), {
        headers: { "Authorization": "Bearer " + curatorToken },
        cache: "no-store"
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.detail || data.error || ("HTTP " + response.status));
      resultsHost.innerHTML = "";
      if (!data.results.length) {
        show(resultsHost, "Eşleşme bulunamadı. Farklı bir kelime veya daha kısa arama dene.");
        return;
      }
      for (const result of data.results) {
        const card = document.createElement("article");
        card.className = "archive-record source-text-hit";
        const header = document.createElement("div");
        header.className = "archive-record-head";
        const source = document.createElement("span");
        source.className = "record-number";
        source.textContent = result.source_id + " · " + result.year;
        const page = document.createElement("span");
        page.className = "archive-type";
        page.textContent = "PDF s. " + result.pdf_page;
        const title = document.createElement("h4");
        title.textContent = result.source_title + " · " + result.author;
        const excerpt = document.createElement("p");
        excerpt.className = "source-text-excerpt";
        excerpt.textContent = result.excerpt || "Metin eşleşti; alıntı üretilemedi.";
        const note = document.createElement("small");
        note.textContent = result.text_status === "low-text-review-needed"
          ? "Düşük metinli sayfa · görsel doğrulama gerekli"
          : "Metin katmanından alındı · sayfa atfı mevcut";
        header.append(source, page);
        card.append(header, title, excerpt, note);
        resultsHost.append(card);
      }
    } catch (error) {
      show(resultsHost, "Kaynak araması başarısız: " + error.message);
    } finally {
      searchButton.disabled = false;
      searchButton.textContent = "Ara";
    }
  }

  searchButton.addEventListener("click", searchSourceText);
  queryInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") searchSourceText();
  });
})();
