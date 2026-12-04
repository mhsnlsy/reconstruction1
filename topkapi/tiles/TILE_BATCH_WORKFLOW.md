# Adding new tiles in batches

Format: `topkapi-tile-batch/1`. This workflow adds new, individually catalogued tiles to the
private archive **and** to the scanner's visual index without rebuilding the whole index.

## Roles

1. **Curator → AI (chat):** send several tile photographs, with any known room/wall.
2. **AI:** examines each photo, compares it with scanner results and the sources, and drafts one
   record per tile (title TR/EN, room, location detail, period + status, technique, production place
   + status, motifs, palette, subjects, condition, citations). Uncertain facts keep an uncertain
   status; visitor text names no researchers.
3. **Curator:** reviews and approves the drafts in chat.
4. **AI:** builds the ZIP with `tools/make_tile_batch.py spec.json topkapi-tile-batch-YYYYMMDD.zip`
   and sends it to the curator. Visitor-facing summaries may also be added to `data/catalog.json`.
5. **Curator:** opens `curator.html` → **Yeni çini paketi**, selects the ZIP, enters `ADMIN_TOKEN`
   and uploads. The browser computes MobileCLIP vectors on-device; the Worker
   (`POST /api/admin/add-tile-batch`) stores images in private R2, upserts D1 rows and appends the
   vectors to `derived/visual-embeddings/mobileclip-s0-v1.json`. Each tile is then self-tested
   against `/api/match`.

## Rules

- Photographs stay private (`reference-images/<source_id>/<record_id>/…`); never commit them.
- Re-uploading the same ZIP is safe: records, assets and vectors are updated, not duplicated.
- Record IDs: ASCII, 3–100 characters (`TPH-<ROOM>-<NNN>`). Sources and rooms in the manifest are
  added only if missing; existing ones are never overwritten.
- The full-index rebuild on the curator page still works afterwards: new assets are in D1.
- The Worker must be redeployed in Cloudflare whenever `worker/src/index.js` changes.
