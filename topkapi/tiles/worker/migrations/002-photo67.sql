-- TPH-KAM-067 — Dumlupınar 2015, Fotoğraf 67
-- Run in Cloudflare Dashboard > D1 > topkapi-tile-catalog > Console.
-- Keep publication_status='draft'; no public recognition claim is made.
-- Before executing this SQL, upload the image to the PRIVATE R2 bucket
-- topkapi-heritage-library using this exact key:
-- reference-images/DUM-2015/TPH-KAM-067/DUM-2015-PDF110-photo67.jpg

INSERT OR IGNORE INTO tile_records (
  id, title_tr, title_en, object_type, room_id,
  location_detail_tr, location_detail_en,
  period_label, period_status, manufacture_date, inspection_date,
  technique_tr, technique_en,
  production_place_status, production_place_tr, production_place_en,
  production_candidates_json,
  dimensions_width_cm, dimensions_height_cm,
  subjects_json, motifs_json, palette_json,
  condition_tr, condition_en,
  recognition_status, publication_status
)
VALUES (
  'TPH-KAM-067',
  'Arafat Dağı ve İbrahim Mescidi tasvirli çini pano',
  'Arafat Mountain and Masjid Ibrahim depiction panel',
  'tile-panel',
  'karaagalar-mescidi',
  'Güneybatı cephesi',
  'South-west façade',
  '18. yüzyıl',
  'source-stated',
  '18. yüzyıl',
  'Aralık 2013',
  'Sıraltı',
  'Underglaze',
  'uncertain',
  'Kütahya veya Tekfur Sarayı olabilir; kesinleşmiş değil',
  'Possibly Kütahya or Tekfur Sarayı; not established',
  '["Kütahya","Tekfur Sarayı"]',
  112,
  248,
  '["Arafat Dağı","İbrahim Mescidi","çadırlar","mahmiller ve sancaklar"]',
  '["stilize çadır tasvirleri","çiçek motifleri","mimari yapılar ve kemerler","kandiller","hat yazıları"]',
  '["firuze","kobalt mavi","kırmızı","sarı","siyah","beyaz zemin"]',
  'Kaynakta ciddi deformasyon, renk akması ve solması, sır tabakasında aşınma ve yüzeylerde kırık-çatlaklar kaydedilir. Arafat Dağı alt bölümü ile mahmil ve sancakların üst kısımlarında kahverengileşme belirtilir.',
  'The source records serious deformation, colour running and fading, glaze-layer wear, and surface cracks and losses. Browning is noted in the lower Arafat Mountain area and upper mahmil and banner sections.',
  'catalogued_reference_image_not_yet_indexed',
  'draft'
);

INSERT OR IGNORE INTO tile_citations (
  record_id, source_id, pdf_pages_json, printed_pages_json, photo_number, note
)
VALUES (
  'TPH-KAM-067',
  'DUM-2015',
  '[108,109,110]',
  '[81,82,83]',
  '67',
  'Location (Karaağalar Mescidi south-west façade), inspection date (December 2013), source dating (18th century), dimensions, underglaze technique, Arafat and İbrahim Mescidi composition, condition, possible production attribution and source photograph 67.'
);

INSERT OR IGNORE INTO tile_assets (
  id, record_id, source_id, r2_key, asset_role,
  source_pdf_page, source_printed_page, rights_status, visibility
)
VALUES (
  'ASSET-TPH-KAM-067-REF-01',
  'TPH-KAM-067',
  'DUM-2015',
  'reference-images/DUM-2015/TPH-KAM-067/DUM-2015-PDF110-photo67.jpg',
  'visual-reference',
  110,
  83,
  'review-required',
  'private'
);
