INSERT OR IGNORE INTO sources (id, author, title, year, document_type, institution, access_level, rights_status)
VALUES
  ('DUM-2015', 'Fatma Zehra Dumlupınar', 'Topkapı Sarayı Harem Dairesi 17. Yüzyıl Çini Pano Tasarımları', 2015, 'doctoral_thesis', 'Marmara University', 'private', 'review-required'),
  ('TOR-2019', 'Nevin Torlaklı', 'Topkapı Sarayı Harem Dairesinde Bulunan Çinilerin İncelenip Kataloglanması ve Desen Uygulaması', 2019, 'masters_thesis', 'Dokuz Eylül University', 'private', 'review-required');

INSERT OR IGNORE INTO rooms (id, zone, name_tr, name_en, location_status, notes)
VALUES ('karaagalar-mescidi', 'Harem', 'Karaağalar Mescidi', 'Karaağalar Mosque', 'source-named',
        'Dumlupınar 2015, PDF pp. 105–107 (printed pp. 78–80), Photo 66.');

INSERT OR IGNORE INTO tile_records (
  id, title_tr, title_en, object_type, room_id, location_detail_tr, location_detail_en,
  period_label, period_status, manufacture_date, inspection_date,
  technique_tr, technique_en, production_place_status, production_place_tr, production_place_en,
  production_candidates_json, dimensions_width_cm, dimensions_height_cm, subjects_json,
  motifs_json, palette_json, condition_tr, condition_en, recognition_status, publication_status
)
VALUES (
  'TPH-KAM-066',
  'Mescid-i Nebevî tasvirli çini pano',
  'Masjid al-Nabawi depiction panel',
  'tile-panel',
  'karaagalar-mescidi',
  'Kuzeydoğu cephesi',
  'North-east façade',
  '18th century',
  'source-stated',
  '18th century',
  'December 2014',
  'Sıraltı',
  'Underglaze',
  'uncertain',
  'Kütahya veya Tekfur Sarayı olabilir; kesinleşmedi',
  'Possibly Kütahya or Tekfur Sarayı; not established',
  '[\"Kütahya\",\"Tekfur Sarayı\"]',
  112,
  248,
  '[\"Medine’deki Mescid-i Nebevî\",\"Ravza-i Mutahhara\"]',
  '[\"Mimari tasvir\",\"Kubbeler ve minareler\",\"Hat yazıları\",\"Hurma ağacı\"]',
  '[\"Kobalt mavi\",\"Yeşil\",\"Firuze\",\"Sarı\",\"Kırmızı\",\"Siyah\",\"Beyaz zemin\"]',
  'Deformasyon, renk akması ve solması, sırda kırık ve çatlaklar ve yüzeyde kararma kaydedilmiştir.',
  'The source records deformation, colour running and fading, glaze cracks and losses, and surface darkening.',
  'catalogued_reference_image_not_yet_indexed',
  'draft'
);

INSERT OR IGNORE INTO tile_citations (record_id, source_id, pdf_pages_json, printed_pages_json, photo_number, note)
VALUES
  ('TPH-KAM-066', 'DUM-2015', '[105,106,107]', '[78,79,80]', '66',
   'Room, façade, dimensions, inspection date, dating, technique, composition and condition; source photograph on PDF p. 107.'),
  ('TPH-KAM-066', 'DUM-2015', '[102]', '[75]', NULL,
   'Introduction to the eight Harem Mekke-Medine depiction panels and their locations.');

INSERT OR IGNORE INTO tile_assets (
  id, record_id, source_id, r2_key, asset_role,
  source_pdf_page, source_printed_page, rights_status, visibility
)
VALUES (
  'ASSET-TPH-KAM-066-REF-01',
  'TPH-KAM-066',
  'DUM-2015',
  'reference-images/DUM-2015/TPH-KAM-066/DUM-2015-PDF107-photo66.jpg',
  'visual-reference',
  107,
  80,
  'review-required',
  'private'
);
