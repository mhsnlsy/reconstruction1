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
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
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
    vectorIndexBindingPresent: Boolean(env.VECTORIZE),
    databaseConnected: false,
    tileRecordCount: null,
    referenceVectorsIndexed: 0,
    firstReferenceAssetPresent: false,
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

  result.candidateSearchReady =
    result.databaseConnected &&
    result.privateLibraryBindingPresent &&
    result.aiBindingPresent &&
    result.vectorIndexBindingPresent &&
    result.referenceVectorsIndexed > 0;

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


async function handleCreateVectorIndex(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const tokenMatch = authorization.match(/^Bearer\\s+(.+)$/i);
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
          "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Cloudflare-Account-ID",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin"
        }
      });
    }

    if (origin && origin !== allowed) {
      return json(request, { ok: false, error: "origin_not_allowed" }, 403, env);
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

    if (url.pathname === "/api/admin/create-index" && request.method === "POST") {
      return handleCreateVectorIndex(request, env);
    }

    if (url.pathname === "/api/admin/index-reference" && request.method === "POST") {
      return handleIndexReference(request, env);
    }

    if (url.pathname === "/api/scan" && request.method === "POST") {
      return handleScan(request, env);
    }

    return json(request, { ok: false, error: "not_found" }, 404, env);
  }
};