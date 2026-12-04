# reconstruction1 — İstanbul Dijital Miras Atlası

Bu depo, İstanbul'un tarihî anıtları için kaynak temelli görsel rekonstrüksiyonlar ve dijital tarih atlasları barındırır.

## Projeler

- **Theodosius Dikilitaşı:** Kök dizindeki `index.html` üzerinde kaldırma düzeneğinin görsel rekonstrüksiyonu.
- **Topkapı Sarayı Dijital Tarih Atlası:** `topkapi/` altında ilk pilot. Harem mekân envanteri, kaynak arşivi ve tarihsel araştırma ekranlarını içerir.
  - **Çini Tarayıcı:** `topkapi/tiles/` altında kamera yakalama arayüzü, kaynak bağlı çini kataloğu ve Cloudflare R2/D1 özel görsel arşivi altyapısı. Otomatik görsel eşleştirme henüz etkin değildir.

## Topkapı Sarayı pilotu

Canlı sayfa: https://mhsnlsy.github.io/reconstruction1/topkapi/

İlk sürümde:
- Harem için kaynaklarda geçen mekân adları,
- Mekânların ilgili PDF araştırmalarıyla eşleştirilmesi,
- İlk dönem/kategori görünümü,
- Araştırma kaynakları listesi,
- Tarih ve konum doğrulamasına ilişkin açık notlar.

**Doğruluk ilkesi:** Bu sürüm ölçülü bir tarihî plan veya tamamlanmış 3B rekonstrüksiyon değildir. Oda koordinatları, yapı tarihleri, çini tarihlendirmeleri ve güncel müze erişimi birincil plan ve PDF sayfaları üzerinden doğrulandıkça eklenecektir.

## Topkapı atlası — v0.7 araştırma durumu

Son güncelleme: 4 Aralık 2026.

- Harem ana planı ve beş taşlık için kaynak temelli çalışma alanları.
- Karaağalar Taşlığı zemin katı için seçilebilir oda incelemesi.
- Cariyeler Taşlığı zemin ve üst katı için ayrı oda planı görünümleri.
- Torlaklı (2019) “Kadın Efendiler Taşlığı ve Daireler” çini kataloğunun Kapı 1–2 için iki ayrı kayıt ve Kapı 3–9 için birer kayıt olmak üzere dokuz katalog levhası ayrı kayıt olarak eklendi.
- Torlaklı kapı numaraları ile Uluköylü’nün üç Kadınefendi dairesi arasında doğrudan eşleştirme kaynaklarda açıkça gösterilmediği için yapılmadı.
- Çini karo / bordür / altıgen sayıları katalog plakası bazında tutulur; taşlığın toplam adedi olarak birleştirilmez.

## Yayınlama

GitHub Actions, `main` dalına yapılan her push sonrasında GitHub Pages'e dağıtım yapar. Topkapı pilotu `https://mhsnlsy.github.io/reconstruction1/topkapi/` adresinde yayınlanır.
