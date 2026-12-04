const DEFAULT_ORIGIN = "https://mhsnlsy.github.io";
const MODEL_ID = "@cf/google/embeddinggemma-2";
const VECTOR_DIMENSIONS = 768;
const MAX_REFERENCE_BYTES = 4 * 1024 * 1024;
const MAX_SCAN_DATA_URL_CHARS = 6 * 1024 * 1024;

function json(request, payload, status, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = env.ALLOWED_ORIGIN || DEFAULT_ORIGIN;
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  };
  if (origin === allowed) {
    headers["Access-Control-Allow-Origin"] = allowed;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-Cloudflare-Account-ID, X-Upload-Size, X-Content-SHA256, X-Source-ID, X-PDF-SHA256, X-Text-SHA256, X-Page-Count, X-Text-Pages, X-Low-Text-Pages, X-Text-Chars";
  }
  return new Response(JSON.stringify(payload), { status: status || 200, headers: headers });
}

function errorMessage(error) {
  return error && error.message ? error.message : String(error || "Unknown error");
}

function base64FromBytes(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

function mimeFromKey(key, fallback) {
  if (fallback && /^image\/(jpeg|png|webp)$/.test(fallback)) return fallback;
  if (/\.png$/i.test(key)) return "image/png";
  if (/\.webp$/i.test(key)) return "image/webp";
  return "image/jpeg";
}

async function embedImage(env, dataUrl) {
  const output = await env.AI.run(MODEL_ID, {
    messages: [[{
      role: "user",
      content: [{ type: "image_url", image_url: { url: dataUrl } }]
    }]],
    dimensions: VECTOR_DIMENSIONS
  });
  const vector = output && output.data && output.data[0] && output.data[0].embedding;
  if (!Array.isArray(vector) || vector.length !== VECTOR_DIMENSIONS) {
    throw new Error("The multimodal embedding model did not return a 768-dimensional vector.");
  }
  return vector;
}

function parseImageDataUrl(value) {
  if (typeof value !== "string" || value.length > MAX_SCAN_DATA_URL_CHARS) {
    throw new Error("Image is missing or larger than the 6 MB request limit.");
  }
  const match = value.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error("Send a JPEG, PNG or WebP image as a base64 data URL.");
  return { mimeType: match[1], dataUrl: value };
}

async function handleHealth(request, env) {
  const result = {
    ok: true,
    service: "topkapi-tile-api",
    databaseBindingPresent: Boolean(env.DB),
    privateLibraryBindingPresent: Boolean(env.PRIVATE_LIBRARY),
    aiBindingPresent: Boolean(env.AI),
    tileRateLimitBindingPresent: Boolean(env.TILE_SCAN_LIMITER),
    tileAnalysisReady: Boolean(env.AI && env.TILE_SCAN_LIMITER),
    tileAnalysisModel: TILE_ANALYSIS_MODEL,
    vectorIndexBindingPresent: Boolean(env.VECTORIZE),
    databaseConnected: false,
    tileRecordCount: null,
    referenceVectorsIndexed: 0,
    firstReferenceAssetPresent: false,
    privateVisualIndexPresent: false,
    privateVisualReferenceCount: 0,
    mobileClipMatchingReady: false,
    candidateSearchReady: false,
    automaticRecognitionReady: false,
    note: "Candidate search is not the same as verified identification. Recognition remains uncalibrated."
  };

  if (env.DB) {
    try {
      const recordCount = await env.DB.prepare("SELECT COUNT(*) AS count FROM tile_records").first();
      const vectorCount = await env.DB.prepare("SELECT COUNT(*) AS count FROM tile_assets WHERE embedding_key IS NOT NULL").first();
      result.databaseConnected = true;
      result.tileRecordCount = Number(recordCount && recordCount.count || 0);
      result.referenceVectorsIndexed = Number(vectorCount && vectorCount.count || 0);
    } catch (error) {
      result.databaseError = errorMessage(error);
    }
  }

  if (env.PRIVATE_LIBRARY) {
    try {
      const asset = await env.PRIVATE_LIBRARY.head("reference-images/DUM-2015/TPH-KAM-066/DUM-2015-PDF107-photo66.jpg");
      result.firstReferenceAssetPresent = Boolean(asset);
      if (asset) result.referenceAssetBytes = asset.size;
    } catch (error) {
      result.referenceAssetError = errorMessage(error);
    }
  }

  if (env.PRIVATE_LIBRARY) {
    try {
      const visualIndex = await env.PRIVATE_LIBRARY.head(MOBILECLIP_INDEX_KEY);
      result.privateVisualIndexPresent = Boolean(visualIndex);
      if (visualIndex && visualIndex.customMetadata) {
        result.privateVisualReferenceCount = Number(visualIndex.customMetadata.count || 0);
      }
    } catch (error) {
      result.privateVisualIndexError = errorMessage(error);
    }
  }

  result.mobileClipMatchingReady =
    result.databaseConnected &&
    result.privateLibraryBindingPresent &&
    result.privateVisualIndexPresent &&
    result.privateVisualReferenceCount > 0;

  result.candidateSearchReady = result.mobileClipMatchingReady;
  result.tileBatchImportReady = true;
  result.tileBatchFormat = TILE_BATCH_FORMAT;

  return json(request, result, 200, env);
}

async function handleIndexReference(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized", message: "A valid curator token is required." }, 401, env);
  }
  if (!env.DB || !env.PRIVATE_LIBRARY || !env.AI || !env.VECTORIZE) {
    return json(request, { ok: false, error: "bindings_missing", message: "D1, R2, Workers AI and Vectorize bindings are all required." }, 503, env);
  }

  try {
    const body = await request.json();
    const assetId = body && body.assetId ? String(body.assetId) : "ASSET-TPH-KAM-066-REF-01";
    const asset = await env.DB.prepare(
      "SELECT id, record_id, source_id, r2_key, rights_status, visibility FROM tile_assets WHERE id = ?"
    ).bind(assetId).first();

    if (!asset) return json(request, { ok: false, error: "asset_not_found" }, 404, env);
    if (asset.visibility !== "private") {
      return json(request, { ok: false, error: "asset_not_private", message: "Only private reference assets may be indexed through this curator route." }, 403, env);
    }

    const object = await env.PRIVATE_LIBRARY.get(asset.r2_key);
    if (!object) return json(request, { ok: false, error: "r2_object_not_found" }, 404, env);
    if (object.size > MAX_REFERENCE_BYTES) {
      return json(request, { ok: false, error: "reference_too_large", maxBytes: MAX_REFERENCE_BYTES }, 413, env);
    }

    const bytes = new Uint8Array(await object.arrayBuffer());
    const mimeType = mimeFromKey(asset.r2_key, object.httpMetadata && object.httpMetadata.contentType);
    const dataUrl = "data:" + mimeType + ";base64," + base64FromBytes(bytes);
    const embedding = await embedImage(env, dataUrl);
    const vectorId = asset.id;
    const mutation = await env.VECTORIZE.upsert([{
      id: vectorId,
      values: embedding,
      metadata: {
        asset_id: asset.id,
        record_id: asset.record_id,
        source_id: asset.source_id,
        room_id: "karaagalar-mescidi",
        reference_type: "private-thesis-photo"
      }
    }]);

    await env.DB.prepare(
      "UPDATE tile_assets SET embedding_key = ?, indexed_at = CURRENT_TIMESTAMP WHERE id = ?"
    ).bind(vectorId, asset.id).run();

    return json(request, {
      ok: true,
      indexed: true,
      assetId: asset.id,
      recordId: asset.record_id,
      vectorId: vectorId,
      dimensions: VECTOR_DIMENSIONS,
      model: MODEL_ID,
      mutationId: mutation && mutation.mutationId || null,
      photoStoredFromVisitor: false,
      note: "The private R2 reference image was embedded and added to Vectorize."
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "indexing_failed", detail: errorMessage(error) }, 500, env);
  }
}


const TILE_ANALYSIS_MODEL = "@cf/qwen/qwen3.8-27b";

async function collectTileAnalysisContext(env, candidateRecordIds) {
  const context = { candidates: [], evidence: [] };
  if (!env.DB) return context;

  const ids = [...new Set((Array.isArray(candidateRecordIds) ? candidateRecordIds : [])
    .filter((id) => typeof id === "string" && /^[A-Za-z0-9_-]{3,80}$/.test(id))
    .slice(0, 4))];

  if (ids.length) {
    try {
      const rows = await env.DB.prepare(
        "SELECT r.id, r.title_tr, r.title_en, r.period_label, r.period_status, r.manufacture_date, " +
        "r.technique_tr, r.technique_en, r.production_place_status, r.production_place_tr, r.production_place_en, " +
        "r.subjects_json, r.motifs_json, r.palette_json, rm.name_tr AS room_name_tr " +
        "FROM tile_records r LEFT JOIN rooms rm ON rm.id = r.room_id " +
        "WHERE r.id IN (" + ids.map(() => "?").join(", ") + ")"
      ).bind(...ids).all();
      context.candidates = (rows.results || []).map((row) => {
        const parse = (value) => { try { return value ? JSON.parse(value) : []; } catch (error) { return []; } };
        return {
          id: row.id,
          title: row.title_tr,
          room: row.room_name_tr,
          period: row.period_label,
          periodStatus: row.period_status,
          manufactureDate: row.manufacture_date,
          technique: row.technique_tr,
          productionPlaceStatus: row.production_place_status,
          productionPlace: row.production_place_tr,
          subjects: parse(row.subjects_json),
          motifs: parse(row.motifs_json),
          palette: parse(row.palette_json)
        };
      });
    } catch (error) {
      // Candidate metadata is optional. The image analysis can continue without it.
    }
  }

  try {
    await ensureSourceTextTables(env);
    const query = '"bitkisel" OR "hatayi" OR "hatayî" OR "rumi" OR "rumî" OR ' +
      '"ulama" OR "stilize" OR "sıraltı" OR "sır altı" OR "kuvars" OR "hamur" OR ' +
      '"renklendirme" OR "vazo" OR "kap" OR "çiçek"';
    const rows = await env.DB.prepare(
      "SELECT f.source_id, CAST(f.pdf_page AS INTEGER) AS pdf_page, " +
      "snippet(source_text_fts, 3, '', '', ' … ', 28) AS excerpt " +
      "FROM source_text_fts f WHERE source_text_fts MATCH ? " +
      "AND f.source_id IN ('DUM-2015', 'TOR-2019') " +
      "ORDER BY bm25(source_text_fts) LIMIT 9"
    ).bind(query).all();
    context.evidence = (rows.results || []).map((row) => ({
      source: row.source_id,
      page: row.pdf_page,
      excerpt: String(row.excerpt || "").slice(0, 620)
    }));
  } catch (error) {
    // Missing text index must not block a visual reading.
  }

  return context;
}

function parseTileAnalysisResult(output) {
  let raw = output?.response || output?.output_text ||
    output?.choices?.[0]?.message?.content ||
    output?.result?.response || "";
  if (Array.isArray(raw)) raw = raw.map((part) => part?.text || "").join("\n");
  if (typeof raw !== "string") throw new Error("The vision model returned an unexpected response.");

  const fencePattern = new RegExp(String.fromCharCode(96).repeat(3) + "(?:json)?", "gi");
  const cleaned = raw.replace(fencePattern, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The vision model did not return a valid analysis object.");
  const parsed = JSON.parse(cleaned.slice(start, end + 1));

  const safeText = (value, fallback, max = 240) =>
    typeof value === "string" && value.trim() ? value.trim().slice(0, max) : fallback;
  const safeList = (value, fallback) =>
    Array.isArray(value)
      ? value.filter((item) => typeof item === "string" && item.trim()).slice(0, 5).map((item) => item.trim().slice(0, 90))
      : fallback;

  return {
    period: {
      tr: safeText(parsed.period?.tr, "Kesin dönem belirlenemedi."),
      en: safeText(parsed.period?.en, "The exact period could not be determined.")
    },
    motifs: {
      tr: safeList(parsed.motifs?.tr, ["Belirgin motif seçilemedi."]),
      en: safeList(parsed.motifs?.en, ["No distinct motif could be identified."])
    },
    material: {
      tr: safeText(parsed.material?.tr, "Sırlı seramik çini; hamur bileşimi fotoğraftan belirlenemez."),
      en: safeText(parsed.material?.en, "Glazed ceramic tile; the body composition cannot be determined from the photograph.")
    }
  };
}

async function handleTileAnalysis(request, env) {
  if (!env.AI || !env.TILE_SCAN_LIMITER) {
    return json(request, { ok: false, error: "analysis_service_not_configured" }, 503, env);
  }

  try {
    const clientKey = request.headers.get("CF-Connecting-IP") || "unknown";
    const rate = await env.TILE_SCAN_LIMITER.limit({ key: clientKey });
    if (!rate.success) {
      return json(request, { ok: false, error: "scan_rate_limited", message: "Too many scans. Please try again in a minute." }, 429, env);
    }
    const body = await request.json();
    const image = parseImageDataUrl(body && body.imageDataUrl);
    const context = await collectTileAnalysisContext(env, body?.candidateRecordIds);

    const systemPrompt = [
      "You are a careful specialist in Ottoman ceramic and Iznik tile art.",
      "Examine the supplied photograph itself. Use the private candidate records and page-level research extracts only as supporting evidence; a visual-similarity candidate is not proof that the photographed object is the same object.",
      "Return valid JSON only, with exactly these keys: period, motifs, material.",
      "The period value must be an object with tr and en strings. The motifs value must be an object with tr and en arrays of up to five short strings. The material value must be an object with tr and en strings.",
      "PERIOD: Give an exact century only when the photograph can be matched convincingly to a source-dated individual panel. Otherwise give a clearly qualified stylistic estimate, or say the exact period cannot be determined. Never date an object merely because it resembles a general Harem style, and never confuse installation/repair date with manufacture date.",
      "MOTIFS: Name only forms actually visible. Use specific flower names such as tulip, carnation or hyacinth only when their shapes are distinctive; otherwise use cautious terms such as stylised floral branches, vase composition, hatayi, rumi or cloud motif. Do not mistake every flower for a tulip.",
      "MATERIAL: You may identify the visible object as glazed ceramic tile. State underglaze technique only if supported by a convincing visual or source match. Do not infer a quartz/frit body, clay recipe, pigment chemistry, workshop or production city from colour or appearance alone. If the exact ceramic body composition is not documented for this specific object, say it cannot be determined from the photograph.",
      "Keep every field short and visitor-friendly. Do not include citations, source titles, page numbers, confidence scores, explanations, extra keys, Markdown or a bibliography."
    ].join(" ");

    const userText = "Internal comparison notes (not to be shown to the visitor):\n" +
      JSON.stringify(context) +
      "\nAnalyse this tile photograph and return only the requested compact JSON.";

    const modelOutput = await env.AI.run(TILE_ANALYSIS_MODEL, {
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: [
            { type: "text", text: userText },
            { type: "image_url", image_url: { url: image.dataUrl } }
          ]
        }
      ],
      temperature: 0.1,
      max_completion_tokens: 440,
      reasoning_effort: "low"
    });

    const analysis = parseTileAnalysisResult(modelOutput);
    return json(request, {
      ok: true,
      analysis,
      imageStored: false,
      model: TILE_ANALYSIS_MODEL
    }, 200, env);
  } catch (error) {
    return json(request, {
      ok: false,
      error: "tile_analysis_failed",
      detail: errorMessage(error)
    }, 500, env);
  }
}

async function handleScan(request, env) {
  if (!env.AI || !env.VECTORIZE || !env.DB) {
    return json(request, {
      ok: false,
      error: "matching_bindings_missing",
      message: "Workers AI, Vectorize and D1 bindings must be configured before image matching."
    }, 503, env);
  }

  try {
    const body = await request.json();
    const image = parseImageDataUrl(body && body.imageDataUrl);
    const embedding = await embedImage(env, image.dataUrl);
    const search = await env.VECTORIZE.query(embedding, {
      topK: 5,
      returnMetadata: "all"
    });
    const matches = search && Array.isArray(search.matches) ? search.matches : [];

    if (!matches.length) {
      return json(request, {
        ok: true,
        matchStatus: "no_indexed_references",
        candidateCount: 0,
        candidates: [],
        automaticIdentification: false,
        note: "No reference-image vectors are available yet."
      }, 200, env);
    }

    const candidates = [];
    for (const match of matches) {
      const metadata = match.metadata || {};
      const recordId = metadata.record_id;
      if (!recordId) continue;
      const record = await env.DB.prepare(
        "SELECT id, title_tr, title_en, room_id, location_detail_tr, location_detail_en, period_label, period_status, technique_tr, technique_en, production_place_status, production_place_tr, production_place_en FROM tile_records WHERE id = ?"
      ).bind(recordId).first();
      if (!record) continue;
      candidates.push({
        recordId: record.id,
        title: { tr: record.title_tr, en: record.title_en },
        location: { roomId: record.room_id, detail: { tr: record.location_detail_tr, en: record.location_detail_en } },
        period: { label: record.period_label, status: record.period_status },
        technique: { tr: record.technique_tr, en: record.technique_en },
        productionPlace: {
          status: record.production_place_status,
          tr: record.production_place_tr,
          en: record.production_place_en
        },
        similarityScore: match.score,
        referenceAssetId: metadata.asset_id || match.id
      });
    }

    return json(request, {
      ok: true,
      matchStatus: candidates.length ? "candidate_only" : "no_catalogue_candidate",
      candidateCount: candidates.length,
      candidates: candidates,
      automaticIdentification: false,
      calibrationStatus: "not-calibrated",
      note: "Results are ranked visual-similarity candidates, not verified object identifications. Scores must be calibrated against multiple test photographs."
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "scan_failed", detail: errorMessage(error) }, 400, env);
  }
}


async function handleBulkImport(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized", message: "A valid curator token is required." }, 401, env);
  }
  if (!env.DB || !env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bindings_missing", message: "D1 and the private R2 bucket must be configured." }, 503, env);
  }

  try {
    const form = await request.formData();
    const manifestText = form.get("manifest");
    if (typeof manifestText !== "string" || !manifestText) {
      return json(request, { ok: false, error: "manifest_missing", message: "The ZIP import manifest is missing." }, 400, env);
    }
    const manifest = JSON.parse(manifestText);
    const indexVectors = manifest.index_vectors !== false;
    if (indexVectors && (!env.AI || !env.VECTORIZE)) {
      return json(request, { ok: false, error: "vector_bindings_missing", message: "Workers AI and Vectorize are required only when vector indexing is enabled." }, 503, env);
    }

    const records = Array.isArray(manifest.records) ? manifest.records : [];
    const assets = records.flatMap((entry) => Array.isArray(entry.assets)
      ? entry.assets.map((asset) => ({ ...asset, record: entry.record, citations: entry.citations || [] }))
      : []);
    const uploadedFiles = form.getAll("files").filter((item) => item && typeof item.arrayBuffer === "function");
    if (!records.length || !assets.length || assets.length > 10) {
      return json(request, { ok: false, error: "invalid_manifest", message: "Each automatic transfer batch must contain 1–10 images." }, 400, env);
    }
    if (uploadedFiles.length !== assets.length) {
      return json(request, { ok: false, error: "file_count_mismatch", message: "The number of images does not match the manifest." }, 400, env);
    }

    const filesByName = new Map();
    let totalBytes = 0;
    for (const file of uploadedFiles) {
      if (filesByName.has(file.name)) {
        return json(request, { ok: false, error: "duplicate_filename", message: "The batch contains a repeated image filename: " + file.name }, 400, env);
      }
      if (!/^[A-Za-z0-9._-]+\.(?:jpe?g|png|webp)$/i.test(file.name)) {
        return json(request, { ok: false, error: "invalid_filename", message: "Only simple JPEG, PNG and WebP filenames are accepted." }, 400, env);
      }
      if (file.size <= 0 || file.size > MAX_REFERENCE_BYTES) {
        return json(request, { ok: false, error: "invalid_image_size", message: file.name + " exceeds the 4 MB per-image limit." }, 413, env);
      }
      totalBytes += file.size;
      filesByName.set(file.name, file);
    }
    if (totalBytes > 30 * 1024 * 1024) {
      return json(request, { ok: false, error: "batch_too_large", message: "The automatic transfer batch exceeds 30 MB." }, 413, env);
    }

    const recordColumns = [
      "id", "title_tr", "title_en", "object_type", "room_id",
      "location_detail_tr", "location_detail_en", "period_label", "period_status",
      "manufacture_date", "inspection_date", "installation_date", "restoration_date",
      "technique_tr", "technique_en", "production_place_status", "production_place_tr",
      "production_place_en", "production_candidates_json", "dimensions_width_cm",
      "dimensions_height_cm", "subjects_json", "motifs_json", "palette_json",
      "condition_tr", "condition_en", "recognition_status", "publication_status"
    ];
    const placeholders = recordColumns.map(() => "?").join(", ");
    const updateClause = recordColumns.slice(1).map((column) => column + " = excluded." + column).join(", ");
    const upsertRecord = env.DB.prepare(
      "INSERT INTO tile_records (" + recordColumns.join(", ") + ") VALUES (" + placeholders + ") " +
      "ON CONFLICT(id) DO UPDATE SET " + updateClause + ", updated_at = CURRENT_TIMESTAMP"
    );

    for (const entry of records) {
      const record = entry.record || {};
      if (!/^[A-Za-z0-9_-]{3,80}$/.test(record.id || "") || !record.title_tr || !record.title_en) {
        return json(request, { ok: false, error: "invalid_record", message: "Each catalogue record needs an ASCII ID and Turkish/English title." }, 400, env);
      }
      const values = recordColumns.map((column) => record[column] === undefined ? null : record[column]);
      await upsertRecord.bind(...values).run();

      for (const citation of (Array.isArray(entry.citations) ? entry.citations : [])) {
        const source = await env.DB.prepare("SELECT id FROM sources WHERE id = ?").bind(citation.source_id).first();
        if (!source) throw new Error("Unknown source ID for " + record.id + ": " + citation.source_id);
        const existing = await env.DB.prepare(
          "SELECT id FROM tile_citations WHERE record_id = ? AND source_id = ? AND pdf_pages_json = ? AND COALESCE(photo_number, '') = COALESCE(?, '') LIMIT 1"
        ).bind(record.id, citation.source_id, citation.pdf_pages_json, citation.photo_number || "").first();
        if (!existing) {
          await env.DB.prepare(
            "INSERT INTO tile_citations (record_id, source_id, pdf_pages_json, printed_pages_json, photo_number, note) VALUES (?, ?, ?, ?, ?, ?)"
          ).bind(
            record.id,
            citation.source_id,
            citation.pdf_pages_json,
            citation.printed_pages_json || null,
            citation.photo_number || null,
            citation.note || null
          ).run();
        }
      }
    }

    const stored = [];
    const indexed = [];
    const errors = [];
    for (const asset of assets) {
      try {
        if (!/^[A-Za-z0-9_-]{3,100}$/.test(asset.id || "") || !/^[A-Za-z0-9_-]{3,80}$/.test(asset.record.id || "")) {
          throw new Error("Invalid asset or record ID.");
        }
        if (asset.visibility !== "private") throw new Error("Only private reference assets are accepted.");
        if (typeof asset.r2_key !== "string" || !asset.r2_key.startsWith("reference-images/") || asset.r2_key.includes("..")) {
          throw new Error("R2 keys must stay inside reference-images/.");
        }
        const file = filesByName.get(asset.filename);
        if (!file) throw new Error("Image file not found in ZIP: " + asset.filename);
        const source = await env.DB.prepare("SELECT id FROM sources WHERE id = ?").bind(asset.source_id).first();
        if (!source) throw new Error("Unknown source ID: " + asset.source_id);

        const contentType = file.type && /^image\/(jpeg|png|webp)$/.test(file.type)
          ? file.type
          : (/\.png$/i.test(file.name) ? "image/png" : (/\.webp$/i.test(file.name) ? "image/webp" : "image/jpeg"));
        const bytes = new Uint8Array(await file.arrayBuffer());
        await env.PRIVATE_LIBRARY.put(asset.r2_key, bytes, {
          httpMetadata: { contentType: contentType }
        });

        await env.DB.prepare(
          "INSERT INTO tile_assets (id, record_id, source_id, r2_key, asset_role, source_pdf_page, source_printed_page, rights_status, visibility) " +
          "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) " +
          "ON CONFLICT(id) DO UPDATE SET record_id=excluded.record_id, source_id=excluded.source_id, r2_key=excluded.r2_key, asset_role=excluded.asset_role, source_pdf_page=excluded.source_pdf_page, source_printed_page=excluded.source_printed_page, rights_status=excluded.rights_status, visibility='private'"
        ).bind(
          asset.id, asset.record.id, asset.source_id, asset.r2_key, asset.asset_role || "source-photograph",
          asset.source_pdf_page || null, asset.source_printed_page || null,
          asset.rights_status || "review-required", "private"
        ).run();

        stored.push({ assetId: asset.id, recordId: asset.record.id, r2Key: asset.r2_key, bytes: file.size });

        // For the source archive, vectors are intentionally disabled. This keeps
        // the ingestion step free of Workers AI inference and Vectorize mutations.
        if (indexVectors) {
          const dataUrl = "data:" + contentType + ";base64," + base64FromBytes(bytes);
          const embedding = await embedImage(env, dataUrl);
          const mutation = await env.VECTORIZE.upsert([{
            id: asset.id,
            values: embedding,
            metadata: {
              asset_id: asset.id,
              record_id: asset.record.id,
              source_id: asset.source_id,
              room_id: asset.record.room_id || null,
              reference_type: "private-thesis-photo"
            }
          }]);
          await env.DB.prepare(
            "UPDATE tile_assets SET embedding_key = ?, indexed_at = CURRENT_TIMESTAMP WHERE id = ?"
          ).bind(asset.id, asset.id).run();
          indexed.push({
            assetId: asset.id,
            recordId: asset.record.id,
            dimensions: VECTOR_DIMENSIONS,
            mutationId: mutation && mutation.mutationId || null
          });
        }
      } catch (error) {
        errors.push({ assetId: asset.id || null, file: asset.filename || null, error: errorMessage(error) });
      }
    }

    return json(request, {
      ok: stored.length > 0,
      importedRecords: records.length,
      storedAssets: stored.length,
      indexedAssets: indexed.length,
      indexVectors: indexVectors,
      stored: stored,
      indexed: indexed,
      errors: errors,
      note: indexVectors
        ? "Reference images were uploaded to private R2 and embedded into Vectorize."
        : "Source images and catalogue references were uploaded to private R2 and D1. No AI inference or paid vector indexing was performed."
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "bulk_import_failed", detail: errorMessage(error) }, 400, env);
  }
}

async function handleSaveArchiveManifest(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized", message: "A valid curator token is required." }, 401, env);
  }
  if (!env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bucket_missing", message: "The private R2 bucket is not configured." }, 503, env);
  }
  try {
    const manifestText = await request.text();
    if (!manifestText || new TextEncoder().encode(manifestText).byteLength > 10 * 1024 * 1024) {
      return json(request, { ok: false, error: "invalid_manifest_size", message: "The archive manifest is empty or exceeds 10 MB." }, 413, env);
    }
    const manifest = JSON.parse(manifestText);
    if (manifest.visibility !== "private" || !Array.isArray(manifest.records) || !manifest.total_assets) {
      return json(request, { ok: false, error: "invalid_manifest", message: "This is not a complete private source archive manifest." }, 400, env);
    }
    const key = "manifests/topkapi-harem-source-photo-archive-2026-12-04.json";
    await env.PRIVATE_LIBRARY.put(key, manifestText, {
      httpMetadata: { contentType: "application/json" }
    });
    return json(request, {
      ok: true,
      key: key,
      records: manifest.total_records,
      assets: manifest.total_assets
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "manifest_save_failed", detail: errorMessage(error) }, 400, env);
  }
}



async function handleArchiveStatus(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized", message: "A valid curator token is required." }, 401, env);
  }
  if (!env.DB || !env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bindings_missing", message: "D1 and private R2 bindings are required." }, 503, env);
  }

  try {
    const manifestKey = "manifests/topkapi-harem-source-photo-archive-2026-12-04.json";
    const [recordRows, assetRows, citationCount, sourceRows, manifestObject] = await Promise.all([
      env.DB.prepare("SELECT id, publication_status, object_type FROM tile_records").all(),
      env.DB.prepare("SELECT id, r2_key, source_id, embedding_key FROM tile_assets").all(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM tile_citations").first(),
      env.DB.prepare(
        "SELECT s.id, s.title, COUNT(DISTINCT r.id) AS record_count, COUNT(DISTINCT a.id) AS asset_count " +
        "FROM sources s LEFT JOIN tile_records r ON r.id IN (SELECT c.record_id FROM tile_citations c WHERE c.source_id = s.id) " +
        "LEFT JOIN tile_assets a ON a.source_id = s.id GROUP BY s.id, s.title ORDER BY s.id"
      ).all(),
      env.PRIVATE_LIBRARY.get(manifestKey)
    ]);

    let manifest = null;
    if (manifestObject) {
      try {
        manifest = JSON.parse(await manifestObject.text());
      } catch (error) {
        manifest = null;
      }
    }

    const r2Keys = new Set();
    let r2ObjectCount = 0;
    let r2Bytes = 0;
    let cursor;
    let r2ListComplete = true;
    for (let page = 0; page < 20; page++) {
      const listing = await env.PRIVATE_LIBRARY.list({
        prefix: "reference-images/",
        limit: 1000,
        cursor: cursor
      });
      for (const object of (listing.objects || [])) {
        r2Keys.add(object.key);
        r2ObjectCount++;
        r2Bytes += Number(object.size || 0);
      }
      if (!listing.truncated) break;
      if (!listing.cursor || listing.cursor === cursor) {
        r2ListComplete = false;
        break;
      }
      cursor = listing.cursor;
      if (page === 19) r2ListComplete = false;
    }

    const dbRecordIds = new Set((recordRows.results || []).map((row) => row.id));
    const dbAssetIds = new Set((assetRows.results || []).map((row) => row.id));
    const manifestRecords = Array.isArray(manifest && manifest.records) ? manifest.records : [];
    const manifestAssets = manifestRecords.flatMap((entry) => Array.isArray(entry.assets) ? entry.assets : []);
    const missingRecordIds = manifestRecords
      .map((entry) => entry.record && entry.record.id)
      .filter((id) => id && !dbRecordIds.has(id));
    const missingAssetIds = manifestAssets
      .map((asset) => asset.id)
      .filter((id) => id && !dbAssetIds.has(id));
    const missingR2Keys = manifestAssets
      .map((asset) => asset.r2_key)
      .filter((key) => key && !r2Keys.has(key));
    const assetsWithoutR2Object = (assetRows.results || [])
      .filter((asset) => !r2Keys.has(asset.r2_key)).length;

    const objectTypes = {};
    for (const row of (recordRows.results || [])) {
      const type = row.object_type || "unspecified";
      objectTypes[type] = (objectTypes[type] || 0) + 1;
    }
    const totalVectors = (assetRows.results || []).filter((asset) => asset.embedding_key).length;
    const integrityOk = Boolean(
      manifest &&
      manifest.visibility === "private" &&
      manifest.total_records === manifestRecords.length &&
      manifest.total_assets === manifestAssets.length &&
      missingRecordIds.length === 0 &&
      missingAssetIds.length === 0 &&
      missingR2Keys.length === 0 &&
      assetsWithoutR2Object === 0 &&
      r2ListComplete
    );

    return json(request, {
      ok: true,
      integrityOk: integrityOk,
      database: {
        connected: true,
        totalRecords: recordRows.results.length,
        totalAssets: assetRows.results.length,
        totalCitations: Number(citationCount && citationCount.count || 0),
        indexedAssets: totalVectors,
        objectTypes: objectTypes
      },
      archive: {
        manifestPresent: Boolean(manifestObject),
        manifestKey: manifestKey,
        expectedRecords: Number(manifest && manifest.total_records || 0),
        expectedAssets: Number(manifest && manifest.total_assets || 0),
        matchedRecords: manifestRecords.length - missingRecordIds.length,
        matchedAssets: manifestAssets.length - missingAssetIds.length,
        missingRecords: missingRecordIds.length,
        missingAssets: missingAssetIds.length,
        private: Boolean(manifest && manifest.visibility === "private")
      },
      r2: {
        listingComplete: r2ListComplete,
        referenceObjects: r2ObjectCount,
        referenceBytes: r2Bytes,
        missingAssetObjects: missingR2Keys.length,
        databaseAssetsWithoutObject: assetsWithoutR2Object
      },
      sources: sourceRows.results || [],
      note: "Source assets remain private and rights status remains review-required. Archive photographs and page plates are not automatically verified tile-panel records."
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "archive_status_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handleArchiveRecords(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized", message: "A valid curator token is required." }, 401, env);
  }
  if (!env.DB) return json(request, { ok: false, error: "database_not_configured" }, 503, env);

  try {
    const url = new URL(request.url);
    const query = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const sourceId = (url.searchParams.get("source") || "").trim().slice(0, 40);
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 30));
    const offset = Math.max(0, Math.min(10000, Number(url.searchParams.get("offset")) || 0));
    const where = ["r.publication_status = 'draft'"];
    const bindings = [];

    if (query) {
      where.push("(r.id LIKE ? OR r.title_tr LIKE ? OR r.title_en LIKE ? OR r.location_detail_tr LIKE ?)");
      const pattern = "%" + query + "%";
      bindings.push(pattern, pattern, pattern, pattern);
    }
    if (sourceId) {
      where.push("EXISTS (SELECT 1 FROM tile_citations filter_c WHERE filter_c.record_id = r.id AND filter_c.source_id = ?)");
      bindings.push(sourceId);
    }
    const clause = where.join(" AND ");
    const total = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM tile_records r WHERE " + clause
    ).bind(...bindings).first();
    const rows = await env.DB.prepare(
      "SELECT r.id, r.title_tr, r.title_en, r.object_type, r.location_detail_tr, r.period_label, " +
      "r.period_status, r.recognition_status, r.publication_status, " +
      "(SELECT GROUP_CONCAT(DISTINCT c.source_id) FROM tile_citations c WHERE c.record_id = r.id) AS source_ids, " +
      "(SELECT GROUP_CONCAT(DISTINCT c.photo_number) FROM tile_citations c WHERE c.record_id = r.id AND c.photo_number IS NOT NULL) AS photo_numbers, " +
      "(SELECT GROUP_CONCAT(DISTINCT c.pdf_pages_json) FROM tile_citations c WHERE c.record_id = r.id) AS pdf_page_refs, " +
      "(SELECT GROUP_CONCAT(DISTINCT c.printed_pages_json) FROM tile_citations c WHERE c.record_id = r.id AND c.printed_pages_json IS NOT NULL) AS printed_page_refs, " +
      "(SELECT COUNT(*) FROM tile_assets a WHERE a.record_id = r.id) AS asset_count " +
      "FROM tile_records r WHERE " + clause + " ORDER BY r.id LIMIT ? OFFSET ?"
    ).bind(...bindings, limit, offset).all();

    return json(request, {
      ok: true,
      total: Number(total && total.count || 0),
      limit: limit,
      offset: offset,
      records: rows.results || [],
      note: "Curator-only draft archive metadata. No R2 image URLs are exposed."
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "archive_records_failed", detail: errorMessage(error) }, 500, env);
  }
}


const ORIGINAL_PDF_MAX_BYTES = 99_000_000;

async function ensureSourceDocumentTable(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS source_documents (" +
    "source_id TEXT PRIMARY KEY REFERENCES sources(id), " +
    "r2_key TEXT NOT NULL UNIQUE, " +
    "original_filename TEXT NOT NULL, " +
    "stored_filename TEXT NOT NULL, " +
    "size_bytes INTEGER NOT NULL, " +
    "sha256 TEXT, " +
    "rights_status TEXT NOT NULL DEFAULT 'review-required', " +
    "visibility TEXT NOT NULL DEFAULT 'private', " +
    "created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, " +
    "updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
  ).run();
}

async function handleOriginalPdfUpload(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized", message: "A valid curator token is required." }, 401, env);
  }
  if (!env.DB || !env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bindings_missing", message: "D1 and private R2 bindings are required." }, 503, env);
  }

  try {
    const url = new URL(request.url);
    const sourceId = (url.searchParams.get("source_id") || "").trim();
    const filename = (url.searchParams.get("filename") || "").trim();
    const originalFilename = (url.searchParams.get("original_filename") || "").trim();
    const author = (url.searchParams.get("author") || "").trim();
    const title = (url.searchParams.get("title") || "").trim();
    const year = Number(url.searchParams.get("year"));
    const documentType = (url.searchParams.get("document_type") || "").trim();
    const institution = (url.searchParams.get("institution") || "").trim() || null;
    const sizeBytes = Number(request.headers.get("X-Upload-Size") || request.headers.get("Content-Length"));
    const sha256 = (request.headers.get("X-Content-SHA256") || "").trim().toLowerCase();

    if (!/^[A-Z]{3}-\d{4}$/.test(sourceId) ||
        !/^[A-Z]{3}-\d{4}-original\.pdf$/.test(filename) ||
        !originalFilename.toLowerCase().endsWith(".pdf") ||
        !author || author.length > 240 ||
        !title || title.length > 500 ||
        !Number.isInteger(year) || year < 1800 || year > 2100 ||
        !["doctoral_thesis", "masters_thesis", "book"].includes(documentType)) {
      return json(request, { ok: false, error: "invalid_source_metadata", message: "The source PDF metadata is incomplete or invalid." }, 400, env);
    }
    if (request.headers.get("Content-Type") !== "application/pdf") {
      return json(request, { ok: false, error: "invalid_content_type", message: "Upload the original PDF as application/pdf." }, 415, env);
    }
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > ORIGINAL_PDF_MAX_BYTES || !request.body) {
      return json(request, { ok: false, error: "invalid_pdf_size", message: "Each PDF must be non-empty and smaller than 99 MB." }, 413, env);
    }
    if (sha256 && !/^[a-f0-9]{64}$/.test(sha256)) {
      return json(request, { ok: false, error: "invalid_sha256", message: "The supplied SHA-256 metadata is invalid." }, 400, env);
    }

    await ensureSourceDocumentTable(env);
    await env.DB.prepare(
      "INSERT INTO sources (id, author, title, year, document_type, institution, access_level, rights_status) " +
      "VALUES (?, ?, ?, ?, ?, ?, 'private', 'review-required') " +
      "ON CONFLICT(id) DO UPDATE SET author=excluded.author, title=excluded.title, year=excluded.year, " +
      "document_type=excluded.document_type, institution=excluded.institution, access_level='private', rights_status='review-required'"
    ).bind(sourceId, author, title, year, documentType, institution).run();

    const r2Key = "original-pdfs/" + sourceId + "/" + filename;
    const stored = await env.PRIVATE_LIBRARY.put(r2Key, request.body, {
      httpMetadata: {
        contentType: "application/pdf",
        contentDisposition: "attachment; filename=\"" + filename + "\""
      },
      customMetadata: {
        sourceId: sourceId,
        originalFilename: originalFilename.slice(0, 500),
        sha256: sha256,
        visibility: "private",
        rightsStatus: "review-required"
      }
    });

    if (!stored || Number(stored.size) !== sizeBytes) {
      throw new Error("R2 object size does not match the uploaded PDF size.");
    }

    await env.DB.prepare(
      "INSERT INTO source_documents (source_id, r2_key, original_filename, stored_filename, size_bytes, sha256, rights_status, visibility) " +
      "VALUES (?, ?, ?, ?, ?, ?, 'review-required', 'private') " +
      "ON CONFLICT(source_id) DO UPDATE SET r2_key=excluded.r2_key, original_filename=excluded.original_filename, " +
      "stored_filename=excluded.stored_filename, size_bytes=excluded.size_bytes, sha256=excluded.sha256, " +
      "rights_status='review-required', visibility='private', updated_at=CURRENT_TIMESTAMP"
    ).bind(sourceId, r2Key, originalFilename, filename, sizeBytes, sha256 || null).run();

    return json(request, {
      ok: true,
      stored: true,
      sourceId: sourceId,
      r2Key: r2Key,
      bytes: sizeBytes,
      visibility: "private",
      rightsStatus: "review-required"
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "original_pdf_upload_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handleSaveOriginalPdfManifest(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized", message: "A valid curator token is required." }, 401, env);
  }
  if (!env.DB || !env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bindings_missing" }, 503, env);
  }

  try {
    const manifestText = await request.text();
    if (!manifestText || new TextEncoder().encode(manifestText).byteLength > 2 * 1024 * 1024) {
      return json(request, { ok: false, error: "invalid_manifest_size" }, 413, env);
    }
    const manifest = JSON.parse(manifestText);
    if (manifest.visibility !== "private" ||
        manifest.archive_id !== "TOPKAPI-ORIGINAL-PDFS-2026-12-04" ||
        manifest.total_documents !== 7 ||
        !Array.isArray(manifest.documents) || manifest.documents.length !== 7) {
      return json(request, { ok: false, error: "invalid_manifest", message: "Expected the complete seven-document private source PDF archive." }, 400, env);
    }
    const ids = new Set(manifest.documents.map((doc) => doc.source_id));
    if (ids.size !== 7 || manifest.documents.some((doc) => doc.visibility !== "private" || !doc.r2_key || !doc.sha256)) {
      return json(request, { ok: false, error: "invalid_document_manifest" }, 400, env);
    }

    await ensureSourceDocumentTable(env);
    for (const doc of manifest.documents) {
      const row = await env.DB.prepare(
        "SELECT r2_key, size_bytes, sha256, visibility FROM source_documents WHERE source_id = ?"
      ).bind(doc.source_id).first();
      if (!row || row.r2_key !== doc.r2_key || Number(row.size_bytes) !== Number(doc.size_bytes) ||
          row.sha256 !== doc.sha256 || row.visibility !== "private") {
        return json(request, { ok: false, error: "document_not_registered", sourceId: doc.source_id }, 409, env);
      }
      const object = await env.PRIVATE_LIBRARY.head(doc.r2_key);
      if (!object || Number(object.size) !== Number(doc.size_bytes)) {
        return json(request, { ok: false, error: "document_object_not_verified", sourceId: doc.source_id }, 409, env);
      }
    }

    const key = "manifests/topkapi-original-source-pdf-archive-2026-12-04.json";
    await env.PRIVATE_LIBRARY.put(key, manifestText, {
      httpMetadata: { contentType: "application/json" }
    });
    return json(request, { ok: true, key: key, documents: 7, bytes: manifest.total_bytes }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "original_pdf_manifest_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handleOriginalPdfStatus(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized" }, 401, env);
  }
  if (!env.DB || !env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bindings_missing" }, 503, env);
  }
  try {
    await ensureSourceDocumentTable(env);
    const [rows, manifestObject] = await Promise.all([
      env.DB.prepare(
        "SELECT d.source_id, s.author, s.title, s.year, s.document_type, d.r2_key, d.original_filename, " +
        "d.stored_filename, d.size_bytes, d.sha256, d.visibility, d.rights_status " +
        "FROM source_documents d JOIN sources s ON s.id = d.source_id ORDER BY s.year, d.source_id"
      ).all(),
      env.PRIVATE_LIBRARY.get("manifests/topkapi-original-source-pdf-archive-2026-12-04.json")
    ]);
    const documents = [];
    let totalBytes = 0;
    for (const row of (rows.results || [])) {
      const object = await env.PRIVATE_LIBRARY.head(row.r2_key);
      const exists = Boolean(object);
      const sizeMatches = Boolean(object && Number(object.size) === Number(row.size_bytes));
      totalBytes += Number(row.size_bytes || 0);
      documents.push({
        sourceId: row.source_id,
        author: row.author,
        title: row.title,
        year: row.year,
        r2Key: row.r2_key,
        originalFilename: row.original_filename,
        bytes: Number(row.size_bytes || 0),
        private: row.visibility === "private",
        rightsStatus: row.rights_status,
        r2Present: exists,
        sizeMatches: sizeMatches
      });
    }
    let manifest = null;
    if (manifestObject) {
      try { manifest = JSON.parse(await manifestObject.text()); } catch (error) { manifest = null; }
    }
    const manifestMatches = Boolean(manifest && manifest.total_documents === documents.length &&
      manifest.documents.length === documents.length);
    const allVerified = documents.length === 7 &&
      documents.every((doc) => doc.r2Present && doc.sizeMatches && doc.private && doc.rightsStatus === "review-required") &&
      manifestMatches;
    return json(request, {
      ok: true,
      allVerified: allVerified,
      totalDocuments: documents.length,
      totalBytes: totalBytes,
      manifestPresent: Boolean(manifest),
      manifestMatches: manifestMatches,
      documents: documents,
      note: "Original PDFs are stored as private R2 objects. Rights status remains review-required."
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "original_pdf_status_failed", detail: errorMessage(error) }, 500, env);
  }
}


const SOURCE_TEXT_MAX_BYTES = 5 * 1024 * 1024;
const SOURCE_TEXT_MAX_PAGES_PER_BATCH = 30;

async function ensureSourceTextTables(env) {
  await env.DB.prepare(
    "CREATE VIRTUAL TABLE IF NOT EXISTS source_text_fts USING fts5(" +
    "source_id UNINDEXED, pdf_page UNINDEXED, text_status UNINDEXED, page_text, " +
    "tokenize='unicode61 remove_diacritics 2')"
  ).run();
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS source_text_documents (" +
    "source_id TEXT PRIMARY KEY REFERENCES source_documents(source_id), " +
    "text_r2_key TEXT NOT NULL UNIQUE, text_sha256 TEXT NOT NULL, " +
    "text_bytes INTEGER NOT NULL, expected_pages INTEGER NOT NULL, " +
    "text_available_pages INTEGER NOT NULL, low_text_pages INTEGER NOT NULL, " +
    "total_text_chars INTEGER NOT NULL, pdf_sha256 TEXT NOT NULL, " +
    "indexed_pages INTEGER NOT NULL DEFAULT 0, " +
    "created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, " +
    "updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
  ).run();
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer)).map((value) => value.toString(16).padStart(2, "0")).join("");
}

async function handleStoreSourceText(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized" }, 401, env);
  }
  if (!env.DB || !env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bindings_missing" }, 503, env);
  }

  try {
    const sourceId = (request.headers.get("X-Source-ID") || "").trim();
    const pdfSha256 = (request.headers.get("X-PDF-SHA256") || "").trim().toLowerCase();
    const textSha256 = (request.headers.get("X-Text-SHA256") || "").trim().toLowerCase();
    const expectedBytes = Number(request.headers.get("X-Upload-Size") || request.headers.get("Content-Length"));
    const expectedPages = Number(request.headers.get("X-Page-Count"));
    const textAvailablePages = Number(request.headers.get("X-Text-Pages"));
    const lowTextPages = Number(request.headers.get("X-Low-Text-Pages"));
    const totalTextChars = Number(request.headers.get("X-Text-Chars"));

    if (!/^[A-Z]{3}-\d{4}$/.test(sourceId) ||
        !/^[a-f0-9]{64}$/.test(pdfSha256) ||
        !/^[a-f0-9]{64}$/.test(textSha256) ||
        !Number.isSafeInteger(expectedBytes) || expectedBytes <= 0 || expectedBytes > SOURCE_TEXT_MAX_BYTES ||
        !Number.isInteger(expectedPages) || expectedPages < 1 || expectedPages > 2000 ||
        !Number.isInteger(textAvailablePages) || !Number.isInteger(lowTextPages) ||
        textAvailablePages + lowTextPages !== expectedPages ||
        !Number.isSafeInteger(totalTextChars) || totalTextChars < 0) {
      return json(request, { ok: false, error: "invalid_source_text_metadata" }, 400, env);
    }
    if (request.headers.get("Content-Type") !== "application/x-ndjson") {
      return json(request, { ok: false, error: "invalid_content_type", message: "Expected application/x-ndjson." }, 415, env);
    }

    const sourcePdf = await env.DB.prepare(
      "SELECT sha256 FROM source_documents WHERE source_id = ? AND visibility = 'private'"
    ).bind(sourceId).first();
    if (!sourcePdf || sourcePdf.sha256 !== pdfSha256) {
      return json(request, { ok: false, error: "source_pdf_mismatch", message: "The original PDF hash does not match the private source document." }, 409, env);
    }

    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== expectedBytes || bytes.byteLength > SOURCE_TEXT_MAX_BYTES) {
      return json(request, { ok: false, error: "text_archive_size_mismatch" }, 413, env);
    }
    const actualHash = toHex(await crypto.subtle.digest("SHA-256", bytes));
    if (actualHash !== textSha256) {
      return json(request, { ok: false, error: "text_archive_hash_mismatch" }, 422, env);
    }

    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const lines = text.split("\n").filter((line) => line.length > 0);
    if (lines.length !== expectedPages) {
      return json(request, { ok: false, error: "text_archive_page_count_mismatch", actualPages: lines.length, expectedPages: expectedPages }, 422, env);
    }
    for (const line of lines) {
      const page = JSON.parse(line);
      if (page.source_id !== sourceId || !Number.isInteger(page.pdf_page) ||
          typeof page.page_text !== "string" || !["text-available", "low-text-review-needed"].includes(page.text_status)) {
        return json(request, { ok: false, error: "invalid_text_archive_page" }, 422, env);
      }
    }

    await ensureSourceTextTables(env);
    const key = "derived/source-text/" + sourceId + ".jsonl";
    const object = await env.PRIVATE_LIBRARY.put(key, bytes, {
      httpMetadata: { contentType: "application/x-ndjson" },
      customMetadata: {
        sourceId: sourceId,
        pdfSha256: pdfSha256,
        textSha256: textSha256,
        visibility: "private",
        rightsStatus: "review-required"
      }
    });
    if (!object || Number(object.size) !== bytes.byteLength) {
      throw new Error("R2 stored text object size does not match.");
    }

    await env.DB.prepare("DELETE FROM source_text_fts WHERE source_id = ?").bind(sourceId).run();
    await env.DB.prepare(
      "INSERT INTO source_text_documents (source_id, text_r2_key, text_sha256, text_bytes, expected_pages, " +
      "text_available_pages, low_text_pages, total_text_chars, pdf_sha256, indexed_pages) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0) " +
      "ON CONFLICT(source_id) DO UPDATE SET text_r2_key=excluded.text_r2_key, text_sha256=excluded.text_sha256, " +
      "text_bytes=excluded.text_bytes, expected_pages=excluded.expected_pages, " +
      "text_available_pages=excluded.text_available_pages, low_text_pages=excluded.low_text_pages, " +
      "total_text_chars=excluded.total_text_chars, pdf_sha256=excluded.pdf_sha256, indexed_pages=0, " +
      "updated_at=CURRENT_TIMESTAMP"
    ).bind(
      sourceId, key, textSha256, bytes.byteLength, expectedPages,
      textAvailablePages, lowTextPages, totalTextChars, pdfSha256
    ).run();

    return json(request, {
      ok: true, sourceId: sourceId, r2Key: key, bytes: bytes.byteLength,
      pages: expectedPages, sha256: textSha256, visibility: "private"
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "source_text_store_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handleIndexSourceText(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized" }, 401, env);
  }
  if (!env.DB) return json(request, { ok: false, error: "database_not_configured" }, 503, env);

  try {
    const raw = await request.text();
    if (!raw || new TextEncoder().encode(raw).byteLength > 2 * 1024 * 1024) {
      return json(request, { ok: false, error: "invalid_batch_size" }, 413, env);
    }
    const body = JSON.parse(raw);
    const sourceId = String(body.source_id || "");
    const pages = Array.isArray(body.pages) ? body.pages : [];
    if (!/^[A-Z]{3}-\d{4}$/.test(sourceId) || !pages.length || pages.length > SOURCE_TEXT_MAX_PAGES_PER_BATCH) {
      return json(request, { ok: false, error: "invalid_text_batch", message: "A batch must contain 1–30 pages for one source." }, 400, env);
    }

    await ensureSourceTextTables(env);
    const document = await env.DB.prepare(
      "SELECT expected_pages, indexed_pages FROM source_text_documents WHERE source_id = ?"
    ).bind(sourceId).first();
    if (!document) {
      return json(request, { ok: false, error: "source_text_not_stored", message: "Store the verified private text archive before indexing it." }, 409, env);
    }

    const statements = [];
    const seen = new Set();
    for (const page of pages) {
      const pageNumber = Number(page.pdf_page);
      const pageText = typeof page.page_text === "string" ? page.page_text : null;
      const pageStatus = page.text_status;
      const textChars = Number(page.text_chars);
      if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > Number(document.expected_pages) ||
          pageText === null || pageText.length > 20000 ||
          !["text-available", "low-text-review-needed"].includes(pageStatus) ||
          !Number.isInteger(textChars) || textChars !== Array.from(pageText).length ||
          seen.has(pageNumber)) {
        return json(request, { ok: false, error: "invalid_text_page", sourceId: sourceId, pdfPage: pageNumber }, 400, env);
      }
      seen.add(pageNumber);
      statements.push(
        env.DB.prepare("DELETE FROM source_text_fts WHERE source_id = ? AND pdf_page = ?")
          .bind(sourceId, pageNumber),
        env.DB.prepare(
          "INSERT INTO source_text_fts (source_id, pdf_page, text_status, page_text) VALUES (?, ?, ?, ?)"
        ).bind(sourceId, pageNumber, pageStatus, pageText)
      );
    }

    await env.DB.batch(statements);
    const count = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM source_text_fts WHERE source_id = ?"
    ).bind(sourceId).first();
    const indexedPages = Number(count && count.count || 0);
    await env.DB.prepare(
      "UPDATE source_text_documents SET indexed_pages = ?, updated_at = CURRENT_TIMESTAMP WHERE source_id = ?"
    ).bind(indexedPages, sourceId).run();

    return json(request, {
      ok: true, sourceId: sourceId, receivedPages: pages.length, indexedPages: indexedPages,
      expectedPages: Number(document.expected_pages)
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "source_text_index_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handleSaveSourceTextManifest(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized" }, 401, env);
  }
  if (!env.DB || !env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bindings_missing" }, 503, env);
  }

  try {
    const manifestText = await request.text();
    if (!manifestText || new TextEncoder().encode(manifestText).byteLength > 2 * 1024 * 1024) {
      return json(request, { ok: false, error: "invalid_manifest_size" }, 413, env);
    }
    const manifest = JSON.parse(manifestText);
    if (manifest.visibility !== "private" ||
        manifest.archive_id !== "TOPKAPI-SOURCE-TEXT-INDEX-2026-12-04" ||
        manifest.total_documents !== 7 ||
        !Array.isArray(manifest.documents) || manifest.documents.length !== 7) {
      return json(request, { ok: false, error: "invalid_source_text_manifest" }, 400, env);
    }
    await ensureSourceTextTables(env);

    const ids = new Set();
    let verifiedPages = 0;
    for (const doc of manifest.documents) {
      if (ids.has(doc.source_id)) return json(request, { ok: false, error: "duplicate_source_id" }, 400, env);
      ids.add(doc.source_id);
      const [original, textDoc, count] = await Promise.all([
        env.DB.prepare("SELECT sha256 FROM source_documents WHERE source_id = ? AND visibility = 'private'").bind(doc.source_id).first(),
        env.DB.prepare("SELECT * FROM source_text_documents WHERE source_id = ?").bind(doc.source_id).first(),
        env.DB.prepare("SELECT COUNT(*) AS count FROM source_text_fts WHERE source_id = ?").bind(doc.source_id).first()
      ]);
      if (!original || original.sha256 !== doc.pdf_sha256 || !textDoc ||
          textDoc.pdf_sha256 !== doc.pdf_sha256 || textDoc.text_sha256 !== doc.text_sha256 ||
          Number(textDoc.expected_pages) !== Number(doc.pdf_pages) ||
          Number(count && count.count || 0) !== Number(doc.pdf_pages) ||
          Number(textDoc.indexed_pages) !== Number(doc.pdf_pages)) {
        return json(request, { ok: false, error: "source_text_index_incomplete", sourceId: doc.source_id }, 409, env);
      }
      const object = await env.PRIVATE_LIBRARY.head(textDoc.text_r2_key);
      if (!object || Number(object.size) !== Number(textDoc.text_bytes)) {
        return json(request, { ok: false, error: "source_text_r2_object_missing", sourceId: doc.source_id }, 409, env);
      }
      verifiedPages += Number(doc.pdf_pages);
    }
    if (ids.size !== 7 || verifiedPages !== Number(manifest.total_pages)) {
      return json(request, { ok: false, error: "source_text_total_mismatch" }, 409, env);
    }

    const key = "manifests/topkapi-source-text-index-2026-12-04.json";
    await env.PRIVATE_LIBRARY.put(key, manifestText, {
      httpMetadata: { contentType: "application/json" }
    });
    return json(request, { ok: true, key: key, documents: 7, pages: verifiedPages }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "source_text_manifest_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handleSourceTextStatus(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized" }, 401, env);
  }
  if (!env.DB || !env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bindings_missing" }, 503, env);
  }
  try {
    await ensureSourceTextTables(env);
    const [docRows, counts, manifestObject, ftsCount, lowCount] = await Promise.all([
      env.DB.prepare(
        "SELECT d.source_id, s.title, s.year, d.expected_pages, d.text_available_pages, d.low_text_pages, " +
        "d.total_text_chars, d.indexed_pages, d.text_r2_key, d.text_bytes, d.pdf_sha256, d.text_sha256 " +
        "FROM source_text_documents d JOIN sources s ON s.id = d.source_id ORDER BY s.year, d.source_id"
      ).all(),
      env.DB.prepare(
        "SELECT source_id, COUNT(*) AS page_count, SUM(CASE WHEN text_status = 'low-text-review-needed' THEN 1 ELSE 0 END) AS low_text_pages " +
        "FROM source_text_fts GROUP BY source_id ORDER BY source_id"
      ).all(),
      env.PRIVATE_LIBRARY.get("manifests/topkapi-source-text-index-2026-12-04.json"),
      env.DB.prepare("SELECT COUNT(*) AS count FROM source_text_fts").first(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM source_text_fts WHERE text_status = 'low-text-review-needed'").first()
    ]);

    let manifest = null;
    if (manifestObject) {
      try { manifest = JSON.parse(await manifestObject.text()); } catch (error) { manifest = null; }
    }
    const documents = [];
    let allVerified = docRows.results.length === 7;
    let totalPages = 0;
    let totalTextChars = 0;
    for (const row of (docRows.results || [])) {
      const object = await env.PRIVATE_LIBRARY.head(row.text_r2_key);
      const fts = (counts.results || []).find((item) => item.source_id === row.source_id);
      const pageCount = Number(fts && fts.page_count || 0);
      const verified = Boolean(object && Number(object.size) === Number(row.text_bytes) &&
        pageCount === Number(row.expected_pages) && Number(row.indexed_pages) === Number(row.expected_pages));
      allVerified = allVerified && verified;
      totalPages += pageCount;
      totalTextChars += Number(row.total_text_chars || 0);
      documents.push({
        sourceId: row.source_id,
        title: row.title,
        year: row.year,
        pages: Number(row.expected_pages),
        indexedPages: Number(row.indexed_pages),
        textAvailablePages: Number(row.text_available_pages),
        lowTextPages: Number(row.low_text_pages),
        textChars: Number(row.total_text_chars),
        indexed: verified
      });
    }
    const manifestMatches = Boolean(manifest && manifest.total_documents === 7 &&
      Number(manifest.total_pages) === totalPages && documents.length === 7);
    allVerified = allVerified && manifestMatches;
    return json(request, {
      ok: true,
      allVerified: allVerified,
      totalDocuments: documents.length,
      totalPages: totalPages,
      indexedPages: Number(ftsCount && ftsCount.count || 0),
      textAvailablePages: Number(ftsCount && ftsCount.count || 0) - Number(lowCount && lowCount.count || 0),
      lowTextPages: Number(lowCount && lowCount.count || 0),
      totalTextChars: totalTextChars,
      manifestPresent: Boolean(manifestObject),
      manifestMatches: manifestMatches,
      documents: documents,
      note: "Search results are excerpts from private source PDFs and must be cited by PDF page. Low-text pages need separate visual/OCR review."
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "source_text_status_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handleSourceTextSearch(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized" }, 401, env);
  }
  if (!env.DB) return json(request, { ok: false, error: "database_not_configured" }, 503, env);
  try {
    await ensureSourceTextTables(env);
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") || "").trim().slice(0, 240);
    const sourceId = (url.searchParams.get("source") || "").trim();
    const limit = Math.max(1, Math.min(30, Number(url.searchParams.get("limit")) || 12));
    const terms = q.normalize("NFC").match(/[\p{L}\p{N}]{2,}/gu) || [];
    if (!terms.length) {
      return json(request, { ok: true, query: q, total: 0, results: [], note: "Enter at least one searchable word." }, 200, env);
    }
    if (sourceId && !/^[A-Z]{3}-\d{4}$/.test(sourceId)) {
      return json(request, { ok: false, error: "invalid_source_filter" }, 400, env);
    }
    const match = terms.slice(0, 10).map((term) => '"' + term.replaceAll('"', '""') + '"').join(" OR ");
    const where = ["source_text_fts MATCH ?"];
    const bindings = [match];
    if (sourceId) {
      where.push("source_id = ?");
      bindings.push(sourceId);
    }
    const result = await env.DB.prepare(
      "SELECT source_text_fts.source_id AS source_id, CAST(source_text_fts.pdf_page AS INTEGER) AS pdf_page, " +
      "source_text_fts.text_status AS text_status, s.author AS author, s.title AS source_title, s.year AS year, " +
      "snippet(source_text_fts, 3, '⟦', '⟧', ' … ', 34) AS excerpt, bm25(source_text_fts) AS score " +
      "FROM source_text_fts JOIN sources s ON s.id = source_text_fts.source_id WHERE " + where.join(" AND ") +
      " ORDER BY score LIMIT ?"
    ).bind(...bindings, limit).all();
    return json(request, {
      ok: true,
      query: q,
      total: result.results.length,
      results: result.results || [],
      note: "Each result cites the original PDF page. Search matches do not by themselves establish a historical attribution."
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "source_text_search_failed", detail: errorMessage(error) }, 500, env);
  }
}


let mobileClipIndexCache = null;
let mobileClipIndexEtag = null;
let mobileClipIndexCheckedAt = 0;
const MOBILECLIP_MODEL_ID = "Xenova/mobileclip_s0";
const MOBILECLIP_DIMENSIONS = 512;
const MOBILECLIP_INDEX_KEY = "derived/visual-embeddings/mobileclip-s0-v1.json";

function corsHeaders(request, env, contentType) {
  const origin = request.headers.get("Origin") || "";
  const allowed = env.ALLOWED_ORIGIN || DEFAULT_ORIGIN;
  const headers = {
    "Content-Type": contentType || "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  };
  if (origin === allowed) {
    headers["Access-Control-Allow-Origin"] = allowed;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
  }
  return headers;
}


const PUBLIC_REFERENCE_IMAGE_RIGHTS = new Set([
  "public-domain",
  "permission-granted",
  "rights-cleared",
  "licensed",
  "open-license",
  "cc-by",
  "cc-by-sa"
]);

async function handlePublicReferenceIndex(request, env) {
  if (!env.DB) {
    return json(request, { ok: false, error: "database_not_configured" }, 503, env);
  }
  try {
    const rows = await env.DB.prepare(
      "SELECT a.id AS asset_id, a.record_id, a.source_id, a.asset_role, " +
      "a.source_pdf_page, a.source_printed_page, a.rights_status AS asset_rights_status, " +
      "a.visibility AS asset_visibility, " +
      "r.title_tr, r.title_en, r.object_type, r.room_id, r.location_detail_tr, r.location_detail_en, " +
      "rm.name_tr AS room_name_tr, rm.name_en AS room_name_en, " +
      "s.author AS source_author, s.title AS source_title, s.year AS source_year, " +
      "s.access_level AS source_access_level, s.rights_status AS source_rights_status " +
      "FROM tile_assets a " +
      "LEFT JOIN tile_records r ON r.id = a.record_id " +
      "LEFT JOIN rooms rm ON rm.id = r.room_id " +
      "LEFT JOIN sources s ON s.id = a.source_id " +
      "WHERE a.asset_role <> 'source-page-plate' " +
      "ORDER BY a.source_id, a.source_pdf_page, a.id"
    ).all();

    const assets = (rows.results || []).map((row) => ({
      asset_id: row.asset_id,
      record_id: row.record_id,
      source_id: row.source_id,
      asset_role: row.asset_role,
      source_pdf_page: row.source_pdf_page,
      source_printed_page: row.source_printed_page,
      title_tr: row.title_tr,
      title_en: row.title_en,
      object_type: row.object_type,
      room_id: row.room_id,
      room_name_tr: row.room_name_tr,
      room_name_en: row.room_name_en,
      location_detail_tr: row.location_detail_tr,
      location_detail_en: row.location_detail_en,
      source_author: row.source_author,
      source_title: row.source_title,
      source_year: row.source_year,
      thumbnail_public: Boolean(
        row.asset_visibility === "public" &&
        row.source_access_level === "public" &&
        PUBLIC_REFERENCE_IMAGE_RIGHTS.has(String(row.asset_rights_status || "").toLowerCase()) &&
        PUBLIC_REFERENCE_IMAGE_RIGHTS.has(String(row.source_rights_status || "").toLowerCase())
      )
    }));

    return json(request, {
      ok: true,
      count: assets.length,
      assets,
      note: "This public index exposes reference metadata only. Source images are returned separately only when both asset and source publication rights are explicitly cleared."
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "public_reference_index_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handlePublicReferenceThumbnail(request, env) {
  if (!env.DB || !env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bindings_missing" }, 503, env);
  }
  try {
    const url = new URL(request.url);
    const assetId = (url.searchParams.get("asset_id") || "").trim();
    if (!/^[A-Za-z0-9_-]{3,100}$/.test(assetId)) {
      return json(request, { ok: false, error: "invalid_asset_id" }, 400, env);
    }
    const asset = await env.DB.prepare(
      "SELECT a.r2_key, a.asset_role, a.visibility, a.rights_status AS asset_rights_status, " +
      "s.access_level AS source_access_level, s.rights_status AS source_rights_status " +
      "FROM tile_assets a JOIN sources s ON s.id = a.source_id " +
      "WHERE a.id = ?"
    ).bind(assetId).first();

    const allowed = asset &&
      asset.asset_role !== "source-page-plate" &&
      asset.visibility === "public" &&
      asset.source_access_level === "public" &&
      PUBLIC_REFERENCE_IMAGE_RIGHTS.has(String(asset.asset_rights_status || "").toLowerCase()) &&
      PUBLIC_REFERENCE_IMAGE_RIGHTS.has(String(asset.source_rights_status || "").toLowerCase());

    if (!allowed) {
      return json(request, { ok: false, error: "thumbnail_not_public", message: "Publication permission has not been cleared for this reference image." }, 404, env);
    }

    const object = await env.PRIVATE_LIBRARY.get(asset.r2_key);
    if (!object) return json(request, { ok: false, error: "reference_image_missing" }, 404, env);
    const headers = corsHeaders(
      request,
      env,
      object.httpMetadata && object.httpMetadata.contentType || mimeFromKey(asset.r2_key)
    );
    headers["Cache-Control"] = "public, max-age=86400";
    headers["Content-Disposition"] = "inline";
    return new Response(object.body, { status: 200, headers });
  } catch (error) {
    return json(request, { ok: false, error: "public_reference_thumbnail_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handleListPrivateReferenceAssets(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized" }, 401, env);
  }
  if (!env.DB) return json(request, { ok: false, error: "database_not_configured" }, 503, env);
  try {
    const rows = await env.DB.prepare(
      "SELECT a.id AS asset_id, a.record_id, a.source_id, a.r2_key, a.asset_role, " +
      "r.title_tr, r.title_en, r.object_type, r.room_id, r.location_detail_tr, r.location_detail_en " +
      "FROM tile_assets a LEFT JOIN tile_records r ON r.id = a.record_id " +
      "WHERE a.visibility = 'private' AND a.asset_role <> 'source-page-plate' " +
      "ORDER BY a.source_id, a.record_id, a.id"
    ).all();
    return json(request, {
      ok: true,
      model_id: MOBILECLIP_MODEL_ID,
      dimensions: MOBILECLIP_DIMENSIONS,
      count: (rows.results || []).length,
      assets: rows.results || [],
      note: "Only individual source photographs and record reference images are included. Full-page source plates are excluded."
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "reference_assets_query_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handlePrivateReferenceImage(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized" }, 401, env);
  }
  if (!env.DB || !env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bindings_missing" }, 503, env);
  }
  try {
    const url = new URL(request.url);
    const assetId = (url.searchParams.get("asset_id") || "").trim();
    if (!/^[A-Za-z0-9_-]{3,100}$/.test(assetId)) {
      return json(request, { ok: false, error: "invalid_asset_id" }, 400, env);
    }
    const asset = await env.DB.prepare(
      "SELECT r2_key, visibility, asset_role FROM tile_assets WHERE id = ?"
    ).bind(assetId).first();
    if (!asset || asset.visibility !== "private" || asset.asset_role === "source-page-plate") {
      return json(request, { ok: false, error: "reference_asset_not_available" }, 404, env);
    }
    const object = await env.PRIVATE_LIBRARY.get(asset.r2_key);
    if (!object) return json(request, { ok: false, error: "reference_image_missing" }, 404, env);

    const headers = corsHeaders(request, env, object.httpMetadata && object.httpMetadata.contentType || mimeFromKey(asset.r2_key));
    headers["Content-Disposition"] = "inline";
    return new Response(object.body, { status: 200, headers: headers });
  } catch (error) {
    return json(request, { ok: false, error: "reference_image_read_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handleSaveMobileClipIndex(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized" }, 401, env);
  }
  if (!env.DB || !env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bindings_missing" }, 503, env);
  }
  try {
    const raw = await request.text();
    if (!raw || new TextEncoder().encode(raw).byteLength > 12 * 1024 * 1024) {
      return json(request, { ok: false, error: "index_payload_too_large" }, 413, env);
    }
    const payload = JSON.parse(raw);
    const records = Array.isArray(payload.records) ? payload.records : [];
    if (payload.model_id !== MOBILECLIP_MODEL_ID ||
        Number(payload.dimensions) !== MOBILECLIP_DIMENSIONS ||
        records.length < 200 || records.length > 500) {
      return json(request, {
        ok: false, error: "invalid_visual_index",
        message: "Expected a complete MobileCLIP-S0 index with 200–500 reference vectors."
      }, 400, env);
    }

    const expectedRows = await env.DB.prepare(
      "SELECT id, record_id, source_id FROM tile_assets " +
      "WHERE visibility = 'private' AND asset_role <> 'source-page-plate'"
    ).all();
    const expected = new Map((expectedRows.results || []).map((row) => [row.id, row]));
    if (records.length !== expected.size) {
      return json(request, {
        ok: false, error: "reference_index_count_mismatch",
        expected: expected.size, received: records.length
      }, 409, env);
    }

    const seen = new Set();
    const cleanRecords = [];
    for (const entry of records) {
      const assetId = String(entry.asset_id || "");
      const reference = expected.get(assetId);
      const vector = entry.vector;
      if (!reference || seen.has(assetId) ||
          entry.record_id !== reference.record_id ||
          entry.source_id !== reference.source_id ||
          !Array.isArray(vector) || vector.length !== MOBILECLIP_DIMENSIONS ||
          vector.some((value) => !Number.isFinite(value) || Math.abs(value) > 1.01)) {
        return json(request, { ok: false, error: "invalid_reference_vector", assetId: assetId }, 400, env);
      }
      const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
      if (norm < 0.95 || norm > 1.05) {
        return json(request, { ok: false, error: "unnormalized_reference_vector", assetId: assetId }, 400, env);
      }
      seen.add(assetId);
      cleanRecords.push({
        asset_id: assetId,
        record_id: reference.record_id,
        source_id: reference.source_id,
        vector: vector
      });
    }

    const archive = {
      schema_version: "1.0.0",
      model_id: MOBILECLIP_MODEL_ID,
      dimensions: MOBILECLIP_DIMENSIONS,
      count: cleanRecords.length,
      created_at: payload.created_at || new Date().toISOString(),
      vectors: cleanRecords
    };
    const text = JSON.stringify(archive);
    if (new TextEncoder().encode(text).byteLength > 12 * 1024 * 1024) {
      return json(request, { ok: false, error: "normalized_index_too_large" }, 413, env);
    }
    const stored = await env.PRIVATE_LIBRARY.put(MOBILECLIP_INDEX_KEY, text, {
      httpMetadata: { contentType: "application/json" },
      customMetadata: {
        modelId: MOBILECLIP_MODEL_ID,
        dimensions: String(MOBILECLIP_DIMENSIONS),
        count: String(cleanRecords.length),
        visibility: "private"
      }
    });
    if (!stored) throw new Error("R2 did not confirm visual index storage.");
    mobileClipIndexCache = archive;
    return json(request, {
      ok: true,
      model_id: MOBILECLIP_MODEL_ID,
      dimensions: MOBILECLIP_DIMENSIONS,
      indexed_assets: cleanRecords.length,
      r2_key: MOBILECLIP_INDEX_KEY,
      bytes: new TextEncoder().encode(text).byteLength,
      visibility: "private",
      photo_upload_required_for_scans: false
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "save_visual_index_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handleMobileClipMatch(request, env) {
  if (!env.DB || !env.PRIVATE_LIBRARY) return json(request, { ok: false, error: "matching_bindings_missing" }, 503, env);
  try {
    const body = await request.json();
    const vector = body && body.embedding;
    if (!Array.isArray(vector) || vector.length !== MOBILECLIP_DIMENSIONS ||
        vector.some((value) => !Number.isFinite(value) || Math.abs(value) > 1.01)) {
      return json(request, { ok: false, error: "invalid_image_embedding" }, 400, env);
    }
    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
    if (norm < 0.95 || norm > 1.05) return json(request, { ok: false, error: "unnormalized_image_embedding" }, 400, env);

    if (mobileClipIndexCache && Date.now() - mobileClipIndexCheckedAt > 30000) {
      mobileClipIndexCheckedAt = Date.now();
      const head = await env.PRIVATE_LIBRARY.head(MOBILECLIP_INDEX_KEY);
      if (!head || head.etag !== mobileClipIndexEtag) mobileClipIndexCache = null;
    }
    if (!mobileClipIndexCache) {
      const object = await env.PRIVATE_LIBRARY.get(MOBILECLIP_INDEX_KEY);
      if (!object) return json(request, { ok: false, error: "visual_index_not_ready", message: "The private reference-image index has not been built yet." }, 503, env);
      mobileClipIndexCache = await object.json();
      mobileClipIndexEtag = object.etag;
      mobileClipIndexCheckedAt = Date.now();
    }
    const index = mobileClipIndexCache;
    if (!index || index.model_id !== MOBILECLIP_MODEL_ID || index.dimensions !== MOBILECLIP_DIMENSIONS || !Array.isArray(index.vectors)) {
      mobileClipIndexCache = null;
      return json(request, { ok: false, error: "invalid_private_visual_index" }, 500, env);
    }

    // One best image per catalogue record: multiple photos for the same record
    // must not fill the top-eight list or repeatedly vote for one room.
    const bestByRecord = new Map();
    for (const entry of index.vectors) {
      if (!entry || typeof entry.record_id !== "string" || !Array.isArray(entry.vector) ||
          entry.vector.length !== MOBILECLIP_DIMENSIONS) continue;
      const score = entry.vector.reduce((sum, value, i) => sum + value * vector[i], 0);
      if (!Number.isFinite(score)) continue;
      const existing = bestByRecord.get(entry.record_id);
      if (!existing || score > existing.score) {
        bestByRecord.set(entry.record_id, { assetId: entry.asset_id, recordId: entry.record_id, sourceId: entry.source_id, score });
      }
    }
    const matches = [...bestByRecord.values()].sort((a,b)=>b.score-a.score).slice(0,8);
    if (!matches.length) {
      return json(request, { ok: true, matchStatus: "no_catalogue_candidate", candidateCount: 0, candidates: [], automaticIdentification: false, calibrationStatus: "not-calibrated" }, 200, env);
    }

    const recordIds = matches.map((match) => match.recordId);
    const recordPlaceholders = recordIds.map(() => "?").join(", ");
    const rows = await env.DB.prepare(
      "SELECT r.id, r.title_tr, r.title_en, r.object_type, r.room_id, " +
      "r.location_detail_tr, r.location_detail_en, r.period_label, r.period_status, " +
      "r.manufacture_date, r.technique_tr, r.technique_en, r.production_place_status, " +
      "r.production_place_tr, r.production_place_en, r.dimensions_width_cm, r.dimensions_height_cm, " +
      "r.subjects_json, r.motifs_json, r.palette_json, r.condition_tr, " +
      "rm.name_tr AS room_name_tr, rm.name_en AS room_name_en " +
      "FROM tile_records r LEFT JOIN rooms rm ON rm.id = r.room_id " +
      "WHERE r.id IN (" + recordPlaceholders + ")"
    ).bind(...recordIds).all();

    const assetIds = matches.map((match) => match.assetId).filter(Boolean);
    const assetRows = assetIds.length ? await env.DB.prepare(
      "SELECT a.id, a.source_id, a.source_pdf_page, a.source_printed_page, a.asset_role, " +
      "s.title AS source_title, s.author AS source_author, s.year AS source_year " +
      "FROM tile_assets a LEFT JOIN sources s ON s.id = a.source_id " +
      "WHERE a.id IN (" + assetIds.map(() => "?").join(", ") + ")"
    ).bind(...assetIds).all() : { results: [] };

    const recordsById = new Map((rows.results || []).map((row) => [row.id, row]));
    const assetsById = new Map((assetRows.results || []).map((row) => [row.id, row]));
    const candidates = matches.map((match) => {
      const record = recordsById.get(match.recordId);
      if (!record) return null;
      const asset = assetsById.get(match.assetId) || {};
      const parseJson = (value) => {
        try { return value ? JSON.parse(value) : []; } catch (error) { return []; }
      };
      return {
        recordId: record.id,
        assetId: match.assetId,
        source: {
          id: asset.source_id || match.sourceId || null,
          title: asset.source_title || null,
          author: asset.source_author || null,
          year: asset.source_year || null,
          pdfPage: asset.source_pdf_page || null,
          printedPage: asset.source_printed_page || null,
          assetRole: asset.asset_role || null
        },
        title: { tr: record.title_tr, en: record.title_en },
        objectType: record.object_type,
        location: {
          room: { tr: record.room_name_tr, en: record.room_name_en },
          detail: { tr: record.location_detail_tr, en: record.location_detail_en }
        },
        period: { label: record.period_label, status: record.period_status, manufactureDate: record.manufacture_date },
        technique: { tr: record.technique_tr, en: record.technique_en },
        productionPlace: { status: record.production_place_status, tr: record.production_place_tr, en: record.production_place_en },
        dimensionsCm: record.dimensions_width_cm && record.dimensions_height_cm
          ? { width: record.dimensions_width_cm, height: record.dimensions_height_cm } : null,
        subjects: parseJson(record.subjects_json),
        motifs: parseJson(record.motifs_json),
        palette: parseJson(record.palette_json),
        condition: record.condition_tr,
        similarity: match.score
      };
    }).filter(Boolean);

    const bestSimilarity = candidates[0]?.similarity ?? null;
    const secondSimilarity = candidates[1]?.similarity ?? null;
    return json(request, {
      ok: true,
      matchStatus: candidates.length ? "candidate_only" : "no_catalogue_candidate",
      candidateCount: candidates.length,
      candidates,
      diagnostics: {
        bestCosineSimilarity: bestSimilarity,
        secondCosineSimilarity: secondSimilarity,
        topTwoGap: Number.isFinite(bestSimilarity) && Number.isFinite(secondSimilarity) ? bestSimilarity - secondSimilarity : null,
        uniqueCatalogueRecordsCompared: bestByRecord.size
      },
      imageUploaded: false,
      embeddingUploaded: true,
      embeddingModel: MOBILECLIP_MODEL_ID,
      calibrationStatus: "not-calibrated",
      note: "Candidates are unique catalogue records ranked by raw cosine similarity. Scores are not confidence percentages or verified identifications; room and object recognition remain uncalibrated."
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "visual_match_failed", detail: errorMessage(error) }, 500, env);
  }
}

async function handleCreateVectorIndex(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) {
    return json(request, {
      ok: false,
      error: "cloudflare_api_token_required",
      message: "Provide a temporary Cloudflare API token with Account > Vectorize > Write permission."
    }, 401, env);
  }

  // Account ID is supplied by the curator form and validated before use.
  // The index name and immutable vector settings are deliberately fixed.
  const accountId = request.headers.get("X-Cloudflare-Account-ID") || "";
  if (!/^[a-f0-9]{32}$/i.test(accountId)) {
    return json(request, { ok: false, error: "invalid_account_id", message: "A valid 32-character Cloudflare Account ID is required." }, 400, env);
  }
  const indexName = "topkapi-tile-visual-index";
  try {
    const upstream = await fetch(
      "https://api.cloudflare.com/client/v4/accounts/" + accountId + "/vectorize/v2/indexes",
      {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + tokenMatch[1],
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name: indexName,
          description: "Private visual similarity index for the Topkapi Palace tile catalogue.",
          config: { dimensions: 768, metric: "cosine" }
        })
      }
    );

    const result = await upstream.json();
    if (!upstream.ok || result.success !== true) {
      const messages = (result.errors || []).map(item => item.message).filter(Boolean);
      return json(request, {
        ok: false,
        error: "vectorize_index_creation_failed",
        status: upstream.status,
        messages: messages.length ? messages : ["Cloudflare did not confirm index creation."]
      }, upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502, env);
    }

    return json(request, {
      ok: true,
      created: true,
      indexName: indexName,
      dimensions: 768,
      metric: "cosine",
      message: "Vectorize index created. The next step is to bind it to this Worker."
    }, 200, env);
  } catch (error) {
    return json(request, {
      ok: false,
      error: "vectorize_api_request_failed",
      detail: errorMessage(error)
    }, 502, env);
  }
}


// ---- Curated tile batches ----------------------------------------------------
// A batch ZIP is prepared outside the Worker (records + images), approved by the
// curator, and uploaded from curator.html. The browser computes MobileCLIP
// vectors on-device; this endpoint stores images privately in R2, upserts the
// D1 rows and appends only the new vectors to the private visual index.

const TILE_BATCH_FORMAT = "topkapi-tile-batch/1";
const TILE_RECORD_COLUMNS = [
  "id", "title_tr", "title_en", "object_type", "room_id",
  "location_detail_tr", "location_detail_en", "period_label", "period_status",
  "manufacture_date", "inspection_date", "installation_date", "restoration_date",
  "technique_tr", "technique_en", "production_place_status", "production_place_tr",
  "production_place_en", "production_candidates_json", "dimensions_width_cm",
  "dimensions_height_cm", "subjects_json", "motifs_json", "palette_json",
  "condition_tr", "condition_en", "recognition_status", "publication_status"
];
const SAFE_ID = /^[A-Za-z0-9_-]{3,100}$/;
// NOT NULL columns with schema defaults; an explicit NULL would bypass the default.
const TILE_RECORD_DEFAULTS = {
  object_type: "tile-panel",
  period_status: "unverified",
  production_place_status: "unverified",
  recognition_status: "curated_reference_indexed",
  publication_status: "approved"
};

function validUnitVector(vector) {
  if (!Array.isArray(vector) || vector.length !== MOBILECLIP_DIMENSIONS) return false;
  if (vector.some((value) => !Number.isFinite(value) || Math.abs(value) > 1.01)) return false;
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return norm >= 0.95 && norm <= 1.05;
}

async function handleAddTileBatch(request, env) {
  const token = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || token !== "Bearer " + env.ADMIN_TOKEN) {
    return json(request, { ok: false, error: "unauthorized", message: "A valid curator token is required." }, 401, env);
  }
  if (!env.DB || !env.PRIVATE_LIBRARY) {
    return json(request, { ok: false, error: "bindings_missing", message: "D1 and the private R2 bucket must be configured." }, 503, env);
  }

  try {
    const form = await request.formData();
    const batchText = form.get("batch");
    if (typeof batchText !== "string" || !batchText) {
      return json(request, { ok: false, error: "batch_missing" }, 400, env);
    }
    const batch = JSON.parse(batchText);
    if (batch.format !== TILE_BATCH_FORMAT) {
      return json(request, { ok: false, error: "unsupported_batch_format", expected: TILE_BATCH_FORMAT }, 400, env);
    }
    const sources = Array.isArray(batch.sources) ? batch.sources : [];
    const rooms = Array.isArray(batch.rooms) ? batch.rooms : [];
    const records = Array.isArray(batch.records) ? batch.records : [];
    const assets = records.flatMap((entry) => (Array.isArray(entry.assets) ? entry.assets : [])
      .map((asset) => ({ ...asset, recordId: entry.record && entry.record.id })));
    if (!records.length || !assets.length || assets.length > 8) {
      return json(request, { ok: false, error: "invalid_batch_size", message: "Each request must carry 1–8 images." }, 400, env);
    }

    // Validate everything before writing anything.
    const files = new Map();
    let totalBytes = 0;
    for (const file of form.getAll("files")) {
      if (!file || typeof file.arrayBuffer !== "function") continue;
      if (!/^[A-Za-z0-9._-]+\.(?:jpe?g|png|webp)$/i.test(file.name) || files.has(file.name)) {
        return json(request, { ok: false, error: "invalid_filename", filename: file.name }, 400, env);
      }
      if (file.size <= 0 || file.size > MAX_REFERENCE_BYTES) {
        return json(request, { ok: false, error: "invalid_image_size", filename: file.name }, 413, env);
      }
      totalBytes += file.size;
      files.set(file.name, file);
    }
    if (totalBytes > 30 * 1024 * 1024) {
      return json(request, { ok: false, error: "batch_too_large" }, 413, env);
    }
    for (const source of sources) {
      if (!SAFE_ID.test(source.id || "") || !source.author || !source.title || !source.document_type) {
        return json(request, { ok: false, error: "invalid_source", source: source.id || null }, 400, env);
      }
    }
    for (const room of rooms) {
      if (!SAFE_ID.test(room.id || "") || !room.name_tr || !room.name_en) {
        return json(request, { ok: false, error: "invalid_room", room: room.id || null }, 400, env);
      }
    }
    for (const entry of records) {
      const record = entry.record || {};
      if (!SAFE_ID.test(record.id || "") || !record.title_tr || !record.title_en) {
        return json(request, { ok: false, error: "invalid_record", record: record.id || null }, 400, env);
      }
    }
    for (const asset of assets) {
      if (!SAFE_ID.test(asset.id || "") || !SAFE_ID.test(asset.source_id || "")) {
        return json(request, { ok: false, error: "invalid_asset", asset: asset.id || null }, 400, env);
      }
      if (typeof asset.r2_key !== "string" || !asset.r2_key.startsWith("reference-images/") || asset.r2_key.includes("..")) {
        return json(request, { ok: false, error: "invalid_r2_key", asset: asset.id }, 400, env);
      }
      if (!files.has(asset.filename)) {
        return json(request, { ok: false, error: "image_missing", asset: asset.id, filename: asset.filename }, 400, env);
      }
      if (!validUnitVector(asset.vector)) {
        return json(request, { ok: false, error: "invalid_vector", asset: asset.id }, 400, env);
      }
    }

    // Sources and rooms are only added, never overwritten.
    for (const source of sources) {
      await env.DB.prepare(
        "INSERT OR IGNORE INTO sources (id, author, title, year, document_type, institution, access_level, rights_status) " +
        "VALUES (?, ?, ?, ?, ?, ?, 'private', ?)"
      ).bind(source.id, source.author, source.title, source.year || null, source.document_type,
        source.institution || null, source.rights_status || "review-required").run();
    }
    for (const room of rooms) {
      await env.DB.prepare(
        "INSERT OR IGNORE INTO rooms (id, zone, name_tr, name_en, location_status, notes) VALUES (?, ?, ?, ?, ?, ?)"
      ).bind(room.id, room.zone || "Harem", room.name_tr, room.name_en,
        room.location_status || "curator-stated", room.notes || null).run();
    }

    const placeholders = TILE_RECORD_COLUMNS.map(() => "?").join(", ");
    const updateClause = TILE_RECORD_COLUMNS.slice(1).map((column) => column + " = excluded." + column).join(", ");
    const upsertRecord = env.DB.prepare(
      "INSERT INTO tile_records (" + TILE_RECORD_COLUMNS.join(", ") + ") VALUES (" + placeholders + ") " +
      "ON CONFLICT(id) DO UPDATE SET " + updateClause + ", updated_at = CURRENT_TIMESTAMP"
    );
    for (const entry of records) {
      const record = entry.record;
      await upsertRecord.bind(...TILE_RECORD_COLUMNS.map((column) => {
        const value = record[column];
        if (value === undefined || value === null || value === "") {
          return TILE_RECORD_DEFAULTS[column] !== undefined ? TILE_RECORD_DEFAULTS[column] : null;
        }
        return Array.isArray(value) ? JSON.stringify(value) : value;
      })).run();
      for (const citation of (Array.isArray(entry.citations) ? entry.citations : [])) {
        const known = await env.DB.prepare("SELECT id FROM sources WHERE id = ?").bind(citation.source_id).first();
        if (!known) throw new Error("Unknown source ID for " + record.id + ": " + citation.source_id);
        const existing = await env.DB.prepare(
          "SELECT id FROM tile_citations WHERE record_id = ? AND source_id = ? AND pdf_pages_json = ? AND COALESCE(photo_number, '') = COALESCE(?, '') LIMIT 1"
        ).bind(record.id, citation.source_id, citation.pdf_pages_json || "[]", citation.photo_number || "").first();
        if (!existing) {
          await env.DB.prepare(
            "INSERT INTO tile_citations (record_id, source_id, pdf_pages_json, printed_pages_json, photo_number, note) VALUES (?, ?, ?, ?, ?, ?)"
          ).bind(record.id, citation.source_id, citation.pdf_pages_json || "[]", citation.printed_pages_json || null,
            citation.photo_number || null, citation.note || null).run();
        }
      }
    }

    const stored = [];
    for (const asset of assets) {
      const known = await env.DB.prepare("SELECT id FROM sources WHERE id = ?").bind(asset.source_id).first();
      if (!known) throw new Error("Unknown source ID for asset " + asset.id + ": " + asset.source_id);
      const file = files.get(asset.filename);
      const contentType = /\.png$/i.test(file.name) ? "image/png" : (/\.webp$/i.test(file.name) ? "image/webp" : "image/jpeg");
      await env.PRIVATE_LIBRARY.put(asset.r2_key, new Uint8Array(await file.arrayBuffer()), {
        httpMetadata: { contentType: contentType },
        customMetadata: { visibility: "private", recordId: asset.recordId, assetId: asset.id }
      });
      await env.DB.prepare(
        "INSERT INTO tile_assets (id, record_id, source_id, r2_key, asset_role, source_pdf_page, source_printed_page, rights_status, visibility) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'private') " +
        "ON CONFLICT(id) DO UPDATE SET record_id=excluded.record_id, source_id=excluded.source_id, r2_key=excluded.r2_key, " +
        "asset_role=excluded.asset_role, source_pdf_page=excluded.source_pdf_page, source_printed_page=excluded.source_printed_page, " +
        "rights_status=excluded.rights_status, visibility='private'"
      ).bind(asset.id, asset.recordId, asset.source_id, asset.r2_key, asset.asset_role || "curated-photograph",
        asset.source_pdf_page || null, asset.source_printed_page || null, asset.rights_status || "review-required").run();
      stored.push({ assetId: asset.id, recordId: asset.recordId, bytes: file.size });
    }

    // Append (or replace) only this batch's vectors in the private index.
    const object = await env.PRIVATE_LIBRARY.get(MOBILECLIP_INDEX_KEY);
    if (!object) throw new Error("The private visual index does not exist yet. Build it once from the curator page first.");
    const index = await object.json();
    if (index.model_id !== MOBILECLIP_MODEL_ID || index.dimensions !== MOBILECLIP_DIMENSIONS || !Array.isArray(index.vectors)) {
      throw new Error("The private visual index has an unexpected model or format.");
    }
    const byAsset = new Map(index.vectors.map((entry) => [entry.asset_id, entry]));
    for (const asset of assets) {
      byAsset.set(asset.id, { asset_id: asset.id, record_id: asset.recordId, source_id: asset.source_id, vector: asset.vector });
    }
    index.vectors = [...byAsset.values()];
    index.count = index.vectors.length;
    index.updated_at = new Date().toISOString();
    const text = JSON.stringify(index);
    const saved = await env.PRIVATE_LIBRARY.put(MOBILECLIP_INDEX_KEY, text, {
      httpMetadata: { contentType: "application/json" },
      customMetadata: {
        modelId: MOBILECLIP_MODEL_ID,
        dimensions: String(MOBILECLIP_DIMENSIONS),
        count: String(index.count),
        visibility: "private"
      }
    });
    if (!saved) throw new Error("R2 did not confirm the visual index update.");
    mobileClipIndexCache = index;
    mobileClipIndexEtag = saved.etag;
    mobileClipIndexCheckedAt = Date.now();

    return json(request, {
      ok: true,
      format: TILE_BATCH_FORMAT,
      records: records.map((entry) => entry.record.id),
      stored: stored,
      indexCount: index.count,
      photoPublic: false
    }, 200, env);
  } catch (error) {
    return json(request, { ok: false, error: "tile_batch_failed", detail: errorMessage(error) }, 500, env);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || DEFAULT_ORIGIN;

    if (request.method === "OPTIONS") {
      if (origin && origin !== allowed) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": allowed,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Cloudflare-Account-ID, X-Upload-Size, X-Content-SHA256, X-Source-ID, X-PDF-SHA256, X-Text-SHA256, X-Page-Count, X-Text-Pages, X-Low-Text-Pages, X-Text-Chars",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin"
        }
      });
    }

    if (origin && origin !== allowed) {
      return json(request, { ok: false, error: "origin_not_allowed" }, 403, env);
    }

    if (url.pathname === "/api/public/reference-index" && request.method === "GET") {
      return handlePublicReferenceIndex(request, env);
    }

    if (url.pathname === "/api/public/reference-thumbnail" && request.method === "GET") {
      return handlePublicReferenceThumbnail(request, env);
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      return handleHealth(request, env);
    }

    if (url.pathname === "/api/catalogue" && request.method === "GET") {
      if (!env.DB) return json(request, { ok: false, error: "database_not_configured" }, 503, env);
      try {
        const data = await env.DB.prepare(
          "SELECT id, title_tr, title_en, room_id, location_detail_tr, location_detail_en, period_label, period_status, technique_tr, technique_en, production_place_status, production_place_tr, production_place_en, recognition_status FROM tile_records WHERE publication_status = 'approved' ORDER BY room_id, id"
        ).all();
        return json(request, { ok: true, count: data.results.length, records: data.results }, 200, env);
      } catch (error) {
        return json(request, { ok: false, error: "catalogue_query_failed", detail: errorMessage(error) }, 500, env);
      }
    }

    const recordMatch = url.pathname.match(/^\/api\/records\/([A-Za-z0-9_-]+)$/);
    if (recordMatch && request.method === "GET") {
      if (!env.DB) return json(request, { ok: false, error: "database_not_configured" }, 503, env);
      try {
        const record = await env.DB.prepare(
          "SELECT * FROM tile_records WHERE id = ? AND publication_status = 'approved'"
        ).bind(recordMatch[1]).first();
        if (!record) return json(request, { ok: false, error: "record_not_found" }, 404, env);
        const citations = await env.DB.prepare(
          "SELECT c.source_id, s.author, s.title, c.pdf_pages_json, c.printed_pages_json, c.photo_number, c.note FROM tile_citations c JOIN sources s ON s.id = c.source_id WHERE c.record_id = ? ORDER BY c.id"
        ).bind(recordMatch[1]).all();
        return json(request, { ok: true, record: record, citations: citations.results }, 200, env);
      } catch (error) {
        return json(request, { ok: false, error: "record_query_failed", detail: errorMessage(error) }, 500, env);
      }
    }

    if (url.pathname === "/api/admin/bulk-import" && request.method === "POST") {
      return handleBulkImport(request, env);
    }

    if (url.pathname === "/api/admin/save-archive-manifest" && request.method === "POST") {
      return handleSaveArchiveManifest(request, env);
    }

    if (url.pathname === "/api/admin/archive-status" && request.method === "GET") {
      return handleArchiveStatus(request, env);
    }

    if (url.pathname === "/api/admin/archive-records" && request.method === "GET") {
      return handleArchiveRecords(request, env);
    }

    if (url.pathname === "/api/admin/upload-original-pdf" && request.method === "POST") {
      return handleOriginalPdfUpload(request, env);
    }

    if (url.pathname === "/api/admin/save-original-pdf-manifest" && request.method === "POST") {
      return handleSaveOriginalPdfManifest(request, env);
    }

    if (url.pathname === "/api/admin/original-pdf-status" && request.method === "GET") {
      return handleOriginalPdfStatus(request, env);
    }

    if (url.pathname === "/api/admin/store-source-text" && request.method === "POST") {
      return handleStoreSourceText(request, env);
    }

    if (url.pathname === "/api/admin/index-source-text" && request.method === "POST") {
      return handleIndexSourceText(request, env);
    }

    if (url.pathname === "/api/admin/save-source-text-manifest" && request.method === "POST") {
      return handleSaveSourceTextManifest(request, env);
    }

    if (url.pathname === "/api/admin/source-text-status" && request.method === "GET") {
      return handleSourceTextStatus(request, env);
    }

    if (url.pathname === "/api/admin/source-text-search" && request.method === "GET") {
      return handleSourceTextSearch(request, env);
    }

    if (url.pathname === "/api/admin/reference-assets" && request.method === "GET") {
      return handleListPrivateReferenceAssets(request, env);
    }

    if (url.pathname === "/api/admin/reference-image" && request.method === "GET") {
      return handlePrivateReferenceImage(request, env);
    }

    if (url.pathname === "/api/admin/save-mobileclip-index" && request.method === "POST") {
      return handleSaveMobileClipIndex(request, env);
    }

    if (url.pathname === "/api/admin/add-tile-batch" && request.method === "POST") {
      return handleAddTileBatch(request, env);
    }

    if (url.pathname === "/api/match" && request.method === "POST") {
      return handleMobileClipMatch(request, env);
    }

    if (url.pathname === "/api/admin/create-index" && request.method === "POST") {
      return handleCreateVectorIndex(request, env);
    }

    if (url.pathname === "/api/admin/index-reference" && request.method === "POST") {
      return handleIndexReference(request, env);
    }

    if (url.pathname === "/api/analyze" && request.method === "POST") {
      return handleTileAnalysis(request, env);
    }

    if (url.pathname === "/api/scan" && request.method === "POST") {
      return handleScan(request, env);
    }

    return json(request, { ok: false, error: "not_found" }, 404, env);
  }
};