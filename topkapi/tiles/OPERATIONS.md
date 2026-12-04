# İşletme ve güvence rehberi

## Otomatik güvenceler
- **Deploy kapısı:** `main`'e her push'ta GitHub Pages ve Worker deploy'undan önce `topkapi/tiles/tests` içindeki kontroller çalışır. Biri başarısız olursa site güncellenmez, eski sürüm yayında kalır.
- **Testler** (`cd topkapi/tiles/tests && npm ci && npm test`):
  - `static-checks.mjs`: JSON dosyaları, JS sözdizimi, HTML'in başvurduğu dosyalar, veri dosyaları arası tutarlılık (326 referans, oda rehberleri, EN+TR metinler).
  - `guide.test.mjs`: oda rehberi eşleştirme mantığı.
  - `worker-batch.test.mjs`: gerçek Worker koduyla paket yükleme (yanlış anahtar 401, tekrar yükleme çoğaltmaz, yüklenen her vektör kendi kaydını bulur).
- **Canlı izleme:** `health-watch.yml` her 6 saatte `/api/health` kontrol eder. Worker bozulur ya da referans sayısı 326'nın altına düşerse çalışma başarısız olur ve GitHub e-posta gönderir.

## Yedekleme (elle, ayda bir ve her büyük yüklemeden önce)
Özel dizin `derived/visual-embeddings/mobileclip-s0-v1.json` yalnızca R2'dedir. Cloudflare panelinde R2 > `topkapi-heritage-library` > bu dosya > indir. D1 için: panelde `topkapi-tile-catalog` > Time Travel zaten 30 gün geri alma sağlar; ayrıca `wrangler d1 export topkapi-tile-catalog --remote --output yedek.sql` ile dosya alınabilir. Yedekleri depoya değil kendi bilgisayarına koy (özel kaynak görselleri içerebilir).

## Geri alma
- **Site:** `git revert <commit>` ve main'e push; deploy kapısı yine çalışır.
- **Worker:** Cloudflare > Workers > `topkapi-tile-api` > Deployments sekmesinden önceki sürüme dön.
- **Yanlış yüklenen paket:** paket kimlikleri tekrar yüklemeye dayanıklıdır (idempotent); düzeltilmiş paketi aynı kayıt kimlikleriyle yeniden yükle.

## Bilinen sınırlar
- Otomatik tanıma "kalibre edilmemiş"; aday arama doğrulanmış kimlik tespiti değildir.
- Brave Shields workers.dev isteklerini engelleyebilir; Chrome veya APK kullan.
- Worker, `deploy-tile-worker.yml` ile main'e push'ta otomatik deploy edilir (GitHub'da `CLOUDFLARE_API_TOKEN` ve `CLOUDFLARE_ACCOUNT_ID` gizli anahtarları tanımlıysa); testler geçmeden deploy olmaz. Anahtarlar yoksa deploy atlanır ve Cloudflare panelinden elle yapılır.
