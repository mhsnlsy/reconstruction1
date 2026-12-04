import { embedTileImage } from "./local-ai.js";

const API_BASE = "https://topkapi-tile-api.muhsin-ulusoy.workers.dev";
const MODEL_ID = "Xenova/mobileclip_s0";
const DIMENSIONS = 512;

const button = document.querySelector("#build-visual-index");
const output = document.querySelector("#visual-index-result");
const tokenField = document.querySelector("#bulk-admin-token");

if (button && output && tokenField) {
  button.addEventListener("click", buildVisualIndex);
}

function show(message) {
  output.hidden = false;
  output.textContent = message;
}

function waitForFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

async function requestJson(url, token) {
  const response = await fetch(url, {
    headers: { "Authorization": "Bearer " + token },
    cache: "no-store"
  });
  const payload = await response.json();
  if (!response.ok || !payload.ok) {
    throw new Error(payload.detail || payload.message || payload.error || ("HTTP " + response.status));
  }
  return payload;
}

async function buildVisualIndex() {
  const token = tokenField.value.trim();
  if (!token) {
    show("Önce üstteki ADMIN_TOKEN alanına mevcut curator token değerini gir.");
    return;
  }

  button.disabled = true;
  button.textContent = "Özel referans görselleri işleniyor…";
  const vectors = [];
  let assets = [];

  try {
    show("Private R2 içindeki tekil kaynak fotoğrafları listeleniyor. Tam sayfa levhaları hariç tutulacak.");
    const listing = await requestJson(API_BASE + "/api/admin/reference-assets", token);
    assets = listing.assets || [];
    if (!assets.length || listing.model_id !== MODEL_ID || Number(listing.dimensions) !== DIMENSIONS) {
      throw new Error("Worker'ın referans listesi veya model boyutu beklenen değerlerle eşleşmiyor.");
    }

    show(
      "Referans görsel: " + assets.length +
      "\nModel: " + MODEL_ID +
      "\nÖzellik boyutu: " + DIMENSIONS +
      "\nFotoğraflar private R2'den yalnızca yetkili tarayıcıya okunacak.\n" +
      "İlk görselde model dosyaları indirilecek; ardından sıra sıra işlenecek."
    );
    await waitForFrame();

    for (let i = 0; i < assets.length; i++) {
      const asset = assets[i];
      let lastError = null;
      let vector = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        let objectUrl = null;
        try {
          const response = await fetch(
            API_BASE + "/api/admin/reference-image?asset_id=" + encodeURIComponent(asset.asset_id),
            {
              headers: { "Authorization": "Bearer " + token },
              cache: "no-store"
            }
          );
          if (!response.ok) {
            const detail = await response.text();
            throw new Error("Görsel alınamadı · HTTP " + response.status + " · " + detail.slice(0, 180));
          }
          const blob = await response.blob();
          if (!blob.type.startsWith("image/") || !blob.size) {
            throw new Error("R2 nesnesi geçerli görsel değil.");
          }
          objectUrl = URL.createObjectURL(blob);
          vector = await embedTileImage(objectUrl);
          if (!Array.isArray(vector) || vector.length !== DIMENSIONS) {
            throw new Error("MobileCLIP beklenen 512 boyutlu vektörü üretmedi.");
          }
          lastError = null;
          break;
        } catch (error) {
          lastError = error;
        } finally {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
        }
      }

      if (lastError) {
        throw new Error(
          (i + 1) + " / " + assets.length + " · " +
          (asset.asset_id || "kaynak görsel") + " işlenemedi: " + lastError.message
        );
      }

      vectors.push({
        asset_id: asset.asset_id,
        record_id: asset.record_id,
        source_id: asset.source_id,
        vector: vector
      });

      if ((i + 1) % 3 === 0 || i + 1 === assets.length) {
        show(
          "YEREL GÖRSEL DİZİNİ OLUŞTURULUYOR\n" +
          "İşlenen referans: " + (i + 1) + " / " + assets.length +
          "\nTamamlanan: " + Math.round(((i + 1) / assets.length) * 100) + "%" +
          "\nModel: " + MODEL_ID +
          "\nFotoğraf: cihazdan çıkarılmadı\nAI / Vectorize çağrısı: 0"
        );
        await waitForFrame();
      }
    }

    show(
      "Tüm referansların görsel izi hesaplandı. " + vectors.length +
      " vektör private R2 indeksine kaydediliyor…"
    );
    await waitForFrame();

    const response = await fetch(API_BASE + "/api/admin/save-mobileclip-index", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model_id: MODEL_ID,
        dimensions: DIMENSIONS,
        created_at: new Date().toISOString(),
        records: vectors
      })
    });
    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      throw new Error(payload.detail || payload.message || payload.error || ("HTTP " + response.status));
    }

    show([
      "ÖZEL ÇİNİ EŞLEŞTİRME DİZİNİ HAZIR",
      "İşlenen referans görsel: " + payload.indexed_assets,
      "Model: " + payload.model_id,
      "Vektör boyutu: " + payload.dimensions,
      "Private R2 anahtarı: " + payload.r2_key,
      "Dizin boyutu: " + (payload.bytes / 1048576).toFixed(2) + " MB",
      "Fotoğraf yüklemesi: yok",
      "Workers AI / Vectorize çağrısı: 0",
      "Ziyaretçi taramasında yalnızca cihazda üretilmiş görsel vektörü gönderilir."
    ].join("\n"));
    output.dataset.integrity = "ok";
  } catch (error) {
    show("Görsel dizini oluşturulamadı: " + error.message +
      "\nİşlem yeniden başlatılabilir; hiçbir kaynak fotoğrafı public yapılmaz.");
    output.dataset.integrity = "error";
  } finally {
    button.disabled = false;
    button.textContent = "Yerel modelle çini eşleştirme dizinini oluştur";
  }
}
