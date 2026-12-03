const DEFAULT_ORIGIN = "https://mhsnlsy.github.io";

function response(request, payload, status = 200, env = {}) {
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
    headers["Access-Control-Allow-Headers"] = "Content-Type";
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

function unavailable(message) {
  return { ok: false, status: "not-configured", message };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || DEFAULT_ORIGIN;

    if (request.method === "OPTIONS") {
      if (origin && origin !== allowed) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": allowed,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin"
        }
      });
    }

    if (origin && origin !== allowed) {
      return response(request, { ok: false, error: "origin_not_allowed" }, 403, env);
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      return response(request, {
        ok: true,
        service: "topkapi-tile-api",
        databaseConfigured: Boolean(env.DB),
        privateLibraryConfigured: Boolean(env.PRIVATE_LIBRARY),
        automaticRecognitionReady: false,
        note: "Image matching is disabled until reference assets are indexed and the model is calibrated."
      }, 200, env);
    }

    if (url.pathname === "/api/catalogue" && request.method === "GET") {
      if (!env.DB) {
        return response(request, unavailable("D1 database binding DB has not been configured."), 503, env);
      }
      try {
        const { results = [] } = await env.DB.prepare(
          `SELECT id, title_tr, title_en, room_id, location_detail_tr, location_detail_en,
                  period_label, period_status, technique_tr, technique_en,
                  production_place_status, production_place_tr, production_place_en,
                  recognition_status
             FROM tile_records
            WHERE publication_status = 'approved'
            ORDER BY room_id, id`
        ).all();
        return response(request, { ok: true, count: results.length, records: results }, 200, env);
      } catch (error) {
        return response(request, { ok: false, error: "catalogue_query_failed", detail: error.message }, 500, env);
      }
    }

    const recordMatch = url.pathname.match(/^\/api\/records\/([A-Za-z0-9_-]+)$/);
    if (recordMatch && request.method === "GET") {
      if (!env.DB) {
        return response(request, unavailable("D1 database binding DB has not been configured."), 503, env);
      }
      try {
        const id = recordMatch[1];
        const record = await env.DB.prepare(
          "SELECT * FROM tile_records WHERE id = ? AND publication_status = 'approved'"
        ).bind(id).first();
        if (!record) return response(request, { ok: false, error: "record_not_found" }, 404, env);
        const { results: citations = [] } = await env.DB.prepare(
          `SELECT c.source_id, s.author, s.title, c.pdf_pages_json, c.printed_pages_json,
                  c.photo_number, c.note
             FROM tile_citations c
             JOIN sources s ON s.id = c.source_id
            WHERE c.record_id = ?
            ORDER BY c.id`
        ).bind(id).all();
        return response(request, { ok: true, record, citations }, 200, env);
      } catch (error) {
        return response(request, { ok: false, error: "record_query_failed", detail: error.message }, 500, env);
      }
    }

    if (url.pathname === "/api/scan" && request.method === "POST") {
      return response(request, {
        ok: false,
        error: "recognition_not_ready",
        status: 501,
        message: "The scanner currently captures photos locally only. Recognition will be enabled after rights-cleared reference images, visual embeddings and validation tests are in place. No visitor photo has been stored."
      }, 501, env);
    }

    return response(request, { ok: false, error: "not_found" }, 404, env);
  }
};