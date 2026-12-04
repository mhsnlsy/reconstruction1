#!/usr/bin/env python3
"""Build a topkapi-tile-batch/1 ZIP for curator.html ("Yeni çini paketi").

Usage:
    python3 make_tile_batch.py spec.json OUTPUT.zip

spec.json:
{
  "sources": [ {"id": "FIELD-2026", "author": "...", "title": "...", "year": 2026,
                "document_type": "field_photograph"} ],          # optional, added if missing
  "rooms":   [ {"id": "ahmed-i-has-odasi", "name_tr": "...", "name_en": "..."} ],  # optional
  "records": [
    {
      "record": { "id": "TPH-AHM-001", "title_tr": "...", "title_en": "...",
                  "object_type": "tile-panel", "room_id": "ahmed-i-has-odasi", ... },
      "citations": [ {"source_id": "TOR-2019", "pdf_pages_json": "[124]", "note": "..."} ],
      "images": [ {"path": "/abs/path/photo.jpg", "source_id": "FIELD-2026"} ]
    }
  ]
}

Images are re-encoded as JPEG (longest side <= 1600 px, < 4 MB). The ZIP is
uncompressed (ZIP_STORED), which is what the browser importer reads.
"""
import io
import json
import re
import sys
import zipfile
from datetime import datetime, timezone

from PIL import Image, ImageOps

FORMAT = "topkapi-tile-batch/1"
SAFE_ID = re.compile(r"^[A-Za-z0-9_-]{3,100}$")
MAX_SIDE = 1600
MAX_BYTES = 4 * 1024 * 1024
LIST_FIELDS = ("subjects_json", "motifs_json", "palette_json", "production_candidates_json")


def encode_image(path):
    image = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    image.thumbnail((MAX_SIDE, MAX_SIDE))
    for quality in (88, 82, 75, 68):
        buffer = io.BytesIO()
        image.save(buffer, "JPEG", quality=quality, optimize=True)
        if buffer.tell() < MAX_BYTES:
            return buffer.getvalue(), image.size
    raise ValueError(f"{path}: could not compress below 4 MB")


def main(spec_path, output_path):
    spec = json.load(open(spec_path, encoding="utf-8"))
    manifest = {
        "format": FORMAT,
        "prepared_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "sources": spec.get("sources", []),
        "rooms": spec.get("rooms", []),
        "records": [],
    }
    files = []
    seen_ids = set()
    for entry in spec["records"]:
        record = dict(entry["record"])
        rid = record["id"]
        if not SAFE_ID.match(rid) or rid in seen_ids:
            raise ValueError(f"invalid or duplicate record id: {rid}")
        seen_ids.add(rid)
        if not record.get("title_tr") or not record.get("title_en"):
            raise ValueError(f"{rid}: Turkish and English titles are required")
        for field in LIST_FIELDS:  # D1 stores these columns as JSON text
            if isinstance(record.get(field), list):
                record[field] = json.dumps(record[field], ensure_ascii=False)
        record.setdefault("object_type", "tile-panel")
        record.setdefault("recognition_status", "curated_reference_indexed")
        record.setdefault("publication_status", "approved")
        assets = []
        for number, image in enumerate(entry["images"], start=1):
            data, size = encode_image(image["path"])
            filename = f"{rid}-{number:02d}.jpg"
            source_id = image["source_id"]
            assets.append({
                "id": f"ASSET-{rid}-{number:02d}",
                "filename": filename,
                "source_id": source_id,
                "r2_key": f"reference-images/{source_id}/{rid}/{filename}",
                "asset_role": image.get("asset_role", "curated-photograph"),
                "rights_status": image.get("rights_status", "review-required"),
                "visibility": "private",
                "dimensions_px": {"width": size[0], "height": size[1]},
            })
            files.append((f"images/{filename}", data))
        manifest["records"].append({"record": record, "citations": entry.get("citations", []), "assets": assets})

    with zipfile.ZipFile(output_path, "w", compression=zipfile.ZIP_STORED) as archive:
        archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2).encode("utf-8"))
        for name, data in files:
            archive.writestr(name, data)
    print(f"{output_path}: {len(manifest['records'])} records, {len(files)} images")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
