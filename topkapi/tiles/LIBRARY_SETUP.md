# Topkapı Tile Scanner — source and image library

## Keep code and protected source material separate

The public site lives in `mhsnlsy/reconstruction1`:

- Atlas: `topkapi/`
- Tile scanner: `topkapi/tiles/`
- Public, source-grounded metadata: `topkapi/tiles/data/`

Do **not** commit the uploaded full thesis/book PDFs or unlicensed full-page scans to this public repository.

## Permanent source archive: Cloudflare R2

Create a **private** R2 bucket in the Cloudflare account:

`topkapi-heritage-library`

Use this object-key layout:

```
original-pdfs/
  DUM-2015/
  TOR-2019/
  URK-2022/
  TOK-2022/
  ULU-2023/
  ORT-2008/
  FRE-2016/

reference-images/
  DUM-2015/
    TPH-KAM-066/
  TOR-2019/
    sadirvanli-sofa/
    valide-sultan-dairesi/
    cesmeli-sofa/
    murad-iii-has-odasi/
    ahmed-i-has-odasi/
    veliaht-dairesi/

derived/
  thumbnails/
  approved-crops/
  visual-embeddings/

exports/
  catalogue-snapshots/
```

Upload the original PDFs to `original-pdfs/<SOURCE-ID>/` and preserve their original filenames. Keep them private. The reference-image folders should contain only crops that may lawfully be used for internal matching; public display images require a separate rights/permission check.

## Database and API

Recommended production layout:

1. **Cloudflare R2** — private original PDFs and reference images.
2. **Cloudflare D1** — structured records, source-page citations, image asset IDs, locations, motif tags and review status.
3. **Cloudflare Worker** — authenticated API. It should issue short-lived access to private reference images and handle matching requests. Do not expose R2 credentials in browser code.
4. **GitHub Pages** — public scanner interface and public, cleared catalogue descriptions only.

Initial Worker routes to implement:

- `GET /api/catalogue` — public approved catalogue records.
- `GET /api/records/:id` — detailed public record with citations.
- `POST /api/scan` — accept a visitor photo, run image matching against private reference embeddings, and return ranked candidates plus match confidence.
- `GET /api/health` — service health.

Do not return an exact identification unless the matching model passes a calibrated confidence threshold. When candidates are close, show the top matches and ask the visitor to choose; when confidence is low, say the work is not yet in the catalogue.

## R2 creation and first upload

In the Cloudflare dashboard:

1. Open **R2 Object Storage**.
2. Choose **Create bucket**.
3. Enter `topkapi-heritage-library`.
4. Keep the bucket private; do not enable public access or attach a public custom domain.
5. Create the folders above by uploading objects with the stated keys. R2 folders are key prefixes, so the first upload creates each prefix.
6. Upload the seven source files under their source IDs.

The source PDFs are currently available as conversation attachments, not yet copied to this R2 bucket. The public GitHub repository currently stores only source metadata and derived notes.

## Recognition pipeline

The scanner is currently a capture/catalogue prototype. Camera permission, photo preview, bilingual UI and the first evidence-backed catalogue entry are present. Automatic recognition is intentionally not claimed yet.

Next build steps:

- Extract and index the tile photographs listed in Torlaklı (2019) and Dumlupınar (2015), one image per reference asset.
- Attach each image to a room, wall/face, source PDF page, printed page and record ID.
- Create image embeddings and a nearest-neighbour index.
- Test on new photographs under different light, angle, distance and reflection conditions.
- Calibrate false-positive thresholds before the app displays a confident match.

## Evidence and rights policy

- Keep manufacture date, installation date and restoration date in separate fields.
- Keep workshop/production-place candidates separate from confirmed attributions.
- Every historical assertion must have a source ID and PDF page; printed page numbers are stored separately.
- Preserve conflicting attributions rather than silently reconciling them.
- Keep source scans private. Obtain permission before publishing thesis photographs, book scans or museum photographs.


## Private page-level source text index

Seven original source PDFs have been archived in the private R2 bucket under `original-pdfs/<SOURCE-ID>/`. Their extracted page text is stored separately under:

```
derived/
  source-text/
    DUM-2015.jsonl
    TOR-2019.jsonl
    URK-2022.jsonl
    TOK-2022.jsonl
    ULU-2023.jsonl
    ORT-2008.jsonl
    FRE-2016.jsonl
```

The extraction snapshot is derived from the original PDF text layer using PyMuPDF with page order sorting and Unicode NFC normalization. It is not OCR and does not replace the original PDFs.

D1 keeps:
- `source_text_documents` — extraction hash, source-PDF hash, page counts, text counts and R2 text-object key.
- `source_text_fts` — FTS5 page-level full-text index, with source ID and original PDF page number retained on every row.

Curator-only Worker routes:
- `POST /api/admin/store-source-text` — verify PDF and extracted-text SHA-256 values and store the page-text snapshot in private R2.
- `POST /api/admin/index-source-text` — add 1–30 page records per request to the private D1 FTS5 index.
- `POST /api/admin/save-source-text-manifest` — verify all seven documents and page counts before saving the private manifest.
- `GET /api/admin/source-text-status` — compare D1 page counts and R2 text objects with the manifest.
- `GET /api/admin/source-text-search?q=...` — authenticated search; returns excerpts with exact PDF page citations.

The initial extraction covers 2,324 PDF pages. 2,085 pages contain a usable text layer and 239 pages have low text content and remain in a visual/OCR review queue. Some pages in Dumlupınar (2015) also contain non-standard font encoding; a search hit must be checked against the original PDF page before it is treated as evidence.

All text snapshots and search results remain private. No Workers AI or Vectorize calls are required for extraction, indexing or keyword search. Keep rights status as `review-required`; do not expose full source text or PDFs from the public catalogue.
