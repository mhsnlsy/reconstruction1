
const createIndexButton = document.querySelector("#create-vector-index");
const createIndexResult = document.querySelector("#vector-index-result");

createIndexButton.addEventListener("click", async () => {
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

button.addEventListener("click", async () => {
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
  if (!file || file.size > 40 * 1024 * 1024) {
    throw new Error("Choose a ZIP file smaller than 40 MB.");
  }
  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder("utf-8");
  const entries = new Map();
  let offset = 0;

  while (offset + 30 <= view.byteLength) {
    const signature = view.getUint32(offset, true);
    if (signature === 0x02014b50 || signature === 0x06054b50) break;
    if (signature !== 0x04034b50) {
      throw new Error("This is not a supported reference-pack ZIP. Use the ZIP pack created for this curator tool.");
    }
    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const uncompressedSize = view.getUint32(offset + 22, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    if ((flags & 0x08) !== 0 || method !== 0) {
      throw new Error("The ZIP must use the uncompressed ZIP_STORED format.");
    }
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > view.byteLength || compressedSize !== uncompressedSize) {
      throw new Error("The ZIP contains an incomplete or invalid entry.");
    }
    const name = decoder.decode(bytes.slice(nameStart, nameStart + nameLength));
    if (!name.endsWith("/")) {
      entries.set(name, new Blob([bytes.slice(dataStart, dataEnd)]));
    }
    offset = dataEnd;
  }

  const manifestBlob = entries.get("manifest.json");
  if (!manifestBlob) throw new Error("The ZIP must contain manifest.json at its root.");
  const manifest = JSON.parse(await manifestBlob.text());
  if (!Array.isArray(manifest.records)) throw new Error("manifest.json has no records list.");
  const assets = manifest.records.flatMap((entry) => (entry.assets || []).map((asset) => ({ ...asset, record: entry.record })));
  if (!assets.length || assets.length > 10) throw new Error("A pack must contain between 1 and 10 reference images.");
  const files = [];
  for (const asset of assets) {
    const matched = [...entries.entries()].find(([name]) => name.split("/").pop() === asset.filename);
    if (!matched) throw new Error("Image not found in ZIP: " + asset.filename);
    const ext = asset.filename.split(".").pop().toLowerCase();
    const type = ext === "png" ? "image/png" : (ext === "webp" ? "image/webp" : "image/jpeg");
    files.push(new File([matched[1]], asset.filename, { type }));
  }
  return { manifest, files };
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
      output.textContent = "Choose the ZIP pack and enter the ADMIN_TOKEN.";
      return;
    }
    bulkButton.disabled = true;
    bulkButton.textContent = "Importing pack…";
    output.textContent = "Opening the pack and checking its manifest.";
    try {
      const unpacked = await unpackStoredReferenceZip(zip);
      const body = new FormData();
      body.append("manifest", JSON.stringify(unpacked.manifest));
      for (const imageFile of unpacked.files) body.append("files", imageFile, imageFile.name);
      output.textContent = "Sending " + unpacked.files.length + " image(s) to the private archive and visual index.";
      const response = await fetch(API_BASE + "/api/admin/bulk-import", {
        method: "POST",
        headers: { "Authorization": "Bearer " + token },
        body
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        throw new Error(payload.detail || payload.message || payload.error || ("HTTP " + response.status));
      }
      const lines = [
        "Bulk import completed.",
        "Catalogue records: " + payload.importedRecords,
        "Images indexed: " + payload.indexedAssets,
        ...((payload.results || []).map((item) => "✓ " + item.recordId + " · " + item.assetId)),
        ...((payload.errors || []).map((item) => "✕ " + (item.assetId || item.file || "asset") + ": " + item.error))
      ];
      output.textContent = lines.join("\n");
      tokenField.value = "";
    } catch (error) {
      output.textContent = "Bulk import failed: " + error.message;
    } finally {
      bulkButton.disabled = false;
      bulkButton.textContent = "Import entire pack";
    }
  });
}
