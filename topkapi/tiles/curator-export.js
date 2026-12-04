import { buildZip } from "./zip-writer.js?v=1";

const API_BASE = "https://topkapi-tile-api.muhsin-ulusoy.workers.dev";
const PART_SIZE = 50;
const CONCURRENCY = 4;

const button = document.querySelector("#export-reference-zip");
const status = document.querySelector("#export-reference-status");
const tokenField = document.querySelector("#bulk-admin-token");

const GEMINI_PROMPT = `Sen Osmanlı çini sanatı ve Topkapı Sarayı Harem'i konusunda temkinli bir araştırma asistanısın.
Sana verdiğim her fotoğraf için YALNIZCA fotoğrafta görünen şeylere dayanan bir kayıt yaz.
Fotoğraftan çıkarılamayan hiçbir şeyi (tarih, atölye, usta) kesin bilgi gibi yazma; emin değilsen "belirsiz" yaz.
Dosya adı ve bilgi.csv'deki mekân/başlık bilgisini bağlam olarak kullanabilirsin.

Her fotoğraf için tek bir JSON nesnesi döndür:
{
  "dosya": "<dosya adı>",
  "gorsel_turu": "pano | ayrıntı | genel mekân | belirsiz",
  "mekan": "<oda veya bölüm, bilgi.csv'den>",
  "duvar": "<varsa duvar numarası>",
  "motifler": ["..."],
  "renkler": ["..."],
  "yazi_veya_hat": "<varsa görünen yazı, yoksa boş>",
  "baslik_tr": "<kısa Türkçe başlık>",
  "baslik_en": "<short English title>",
  "aciklama_tr": "<2-3 cümle, yalnızca görünene dayalı>",
  "aciklama_en": "<2-3 sentences, visible content only>",
  "belirsizlikler": ["<emin olamadığın noktalar>"]
}
Yalnızca geçerli JSON döndür.`;

const csvCell = (value) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
const safe = (text) => String(text).replace(/[^A-Za-z0-9_.-]/g, "_");
const show = (message) => { status.textContent = message; };

async function downloadBlob(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function exportAll() {
  const token = tokenField?.value.trim();
  if (!token) { show("Önce yukarıdaki alana ADMIN_TOKEN anahtarını gir."); return; }
  button.disabled = true;
  try {
    show("Referans listesi alınıyor…");
    const listResponse = await fetch(API_BASE + "/api/admin/reference-assets", {
      headers: { Authorization: "Bearer " + token }, cache: "no-store"
    });
    const list = await listResponse.json();
    if (!listResponse.ok || !list.ok) throw new Error(list.detail || list.error || "HTTP " + listResponse.status);
    const assets = list.assets || [];

    const images = new Array(assets.length);
    let next = 0, done = 0;
    async function worker() {
      while (next < assets.length) {
        const index = next++;
        const asset = assets[index];
        const response = await fetch(API_BASE + "/api/admin/reference-image?asset_id=" + encodeURIComponent(asset.asset_id), {
          headers: { Authorization: "Bearer " + token }, cache: "no-store"
        });
        if (!response.ok) throw new Error(asset.asset_id + ": HTTP " + response.status);
        const blob = await response.blob();
        const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
        images[index] = {
          name: safe(asset.source_id || "SRC") + "_" + safe(asset.asset_id) + "." + ext,
          data: new Uint8Array(await blob.arrayBuffer())
        };
        done++;
        show("Görseller indiriliyor… " + done + " / " + assets.length);
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));

    const parts = Math.ceil(assets.length / PART_SIZE);
    const encoder = new TextEncoder();
    for (let part = 0; part < parts; part++) {
      const from = part * PART_SIZE, to = Math.min(assets.length, from + PART_SIZE);
      const rows = ["dosya,asset_id,kayit_id,kaynak,baslik,mekan_kodu,konum_detayi"];
      for (let i = from; i < to; i++) {
        const a = assets[i];
        rows.push([images[i].name, a.asset_id, a.record_id, a.source_id, a.title_tr || a.title_en, a.room_id, a.location_detail_tr || a.location_detail_en].map(csvCell).join(","));
      }
      const files = [
        ...images.slice(from, to),
        { name: "bilgi.csv", data: encoder.encode("﻿" + rows.join("\n")) }
      ];
      if (part === 0) files.push({ name: "GEMINI-ISTEM.txt", data: encoder.encode("﻿" + GEMINI_PROMPT) });
      const label = String(part + 1).padStart(2, "0");
      show("ZIP hazırlanıyor… bölüm " + (part + 1) + " / " + parts);
      await downloadBlob(buildZip(files), "topkapi-referanslar-" + label + "-of-" + String(parts).padStart(2, "0") + ".zip");
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    show(assets.length + " görsel " + parts + " ZIP dosyası olarak indirildi. Tarayıcı birden fazla indirme için izin sorarsa izin ver.");
  } catch (error) {
    show("İndirme başarısız: " + error.message);
  } finally {
    button.disabled = false;
  }
}

if (button) button.addEventListener("click", exportAll);
