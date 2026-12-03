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
