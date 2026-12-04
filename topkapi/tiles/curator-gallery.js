const API_BASE = "https://topkapi-tile-api.muhsin-ulusoy.workers.dev";
const PAGE_SIZE = 24;
const THUMB_WIDTH = 180;
const THUMB_HEIGHT = 140;

const loadButton = document.querySelector("#load-reference-gallery");
const tokenField = document.querySelector("#bulk-admin-token");
const queryField = document.querySelector("#reference-gallery-query");
const sourceField = document.querySelector("#reference-gallery-source");
const typeField = document.querySelector("#reference-gallery-type");
const grid = document.querySelector("#reference-thumb-grid");
const summary = document.querySelector("#reference-gallery-summary");
const pageLabel = document.querySelector("#reference-gallery-page");
const previousButton = document.querySelector("#reference-gallery-prev");
const nextButton = document.querySelector("#reference-gallery-next");

let allAssets = [];
let filteredAssets = [];
let currentPage = 0;
let galleryReady = false;
let activeObjectUrls = new Set();
let loadingRun = 0;
let pageAbortController = null;

const show = (node, message) => {
  node.textContent = message;
};

function revokePageThumbnails() {
  for (const url of activeObjectUrls) URL.revokeObjectURL(url);
  activeObjectUrls.clear();
}

function labelForAsset(asset) {
  if (asset.object_type === "tile-panel") return "KATALOGLANMIŞ ÇİNİ PANOSU";
  return "KAYNAK FOTOĞRAFI";
}

function titleForAsset(asset) {
  const title = asset.title_tr || asset.title_en;
  if (title) return title;
  if (asset.record_id) return asset.record_id;
  return asset.asset_id;
}

function searchText(asset) {
  return [
    asset.asset_id,
    asset.record_id,
    asset.source_id,
    asset.source_title,
    asset.source_author,
    asset.source_year,
    asset.title_tr,
    asset.title_en,
    asset.room_id,
    asset.location_detail_tr,
    asset.location_detail_en,
    asset.r2_key
  ].filter(Boolean).join(" ").toLocaleLowerCase("tr-TR");
}

async function createSmallThumbnail(blob) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
    const scale = Math.min(THUMB_WIDTH / bitmap.width, THUMB_HEIGHT / bitmap.height, 1);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = THUMB_WIDTH;
    canvas.height = THUMB_HEIGHT;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas context unavailable");
    context.fillStyle = "#f4efe3";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, (THUMB_WIDTH - width) / 2, (THUMB_HEIGHT - height) / 2, width, height);
    const thumbBlob = await new Promise((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Thumbnail encoding failed")), "image/jpeg", 0.76);
    });
    return URL.createObjectURL(thumbBlob);
  } finally {
    if (bitmap) bitmap.close();
  }
}

async function loadThumbnail(asset, imageNode, run, signal) {
  const token = tokenField?.value.trim();
  const response = await fetch(
    API_BASE + "/api/admin/reference-image?asset_id=" + encodeURIComponent(asset.asset_id),
    {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      signal
    }
  );
  if (!response.ok) {
    throw new Error("HTTP " + response.status);
  }
  const blob = await response.blob();
  if (!blob.type.startsWith("image/") || !blob.size) {
    throw new Error("Geçersiz görsel");
  }
  const url = await createSmallThumbnail(blob);
  if (run !== loadingRun || signal.aborted) {
    URL.revokeObjectURL(url);
    return;
  }
  activeObjectUrls.add(url);
  imageNode.src = url;
  imageNode.classList.add("loaded");
}

function makeCard(asset) {
  const card = document.createElement("article");
  card.className = "reference-thumb-card";

  const imageWrap = document.createElement("div");
  imageWrap.className = "reference-thumb-image";
  const image = document.createElement("img");
  image.alt = titleForAsset(asset) + " · özel arşiv küçük önizlemesi";
  image.loading = "lazy";
  image.decoding = "async";
  imageWrap.append(image);

  const body = document.createElement("div");
  body.className = "reference-thumb-body";

  const tag = document.createElement("span");
  tag.className = "reference-thumb-tag";
  tag.textContent = labelForAsset(asset);

  const title = document.createElement("h3");
  title.textContent = titleForAsset(asset);

  const source = document.createElement("p");
  source.className = "reference-thumb-source";
  source.textContent = [
    asset.source_id,
    asset.source_year,
    asset.source_author
  ].filter(Boolean).join(" · ");

  const location = document.createElement("p");
  location.className = "reference-thumb-location";
  location.textContent = [
    asset.room_id,
    asset.location_detail_tr || asset.location_detail_en
  ].filter(Boolean).join(" · ") || "Mekân bağlantısı henüz kayıtlı değil";

  const id = document.createElement("small");
  id.className = "reference-thumb-id";
  id.textContent = asset.record_id
    ? "Kayıt: " + asset.record_id + " · Varlık: " + asset.asset_id
    : "Varlık: " + asset.asset_id;

  const status = document.createElement("small");
  status.className = "reference-thumb-status";
  status.textContent = "Private R2 · önizleme yükleniyor";

  body.append(tag, title, source, location, id, status);
  card.append(imageWrap, body);
  return { card, image, status };
}

async function renderPage() {
  const run = ++loadingRun;
  if (pageAbortController) pageAbortController.abort();
  pageAbortController = new AbortController();
  const signal = pageAbortController.signal;
  revokePageThumbnails();
  grid.innerHTML = "";
  const start = currentPage * PAGE_SIZE;
  const pageAssets = filteredAssets.slice(start, start + PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(filteredAssets.length / PAGE_SIZE));

  pageLabel.textContent = filteredAssets.length
    ? (currentPage + 1) + " / " + totalPages
    : "0 / 0";
  previousButton.disabled = currentPage <= 0;
  nextButton.disabled = currentPage >= totalPages - 1;

  show(summary, filteredAssets.length
    ? filteredAssets.length + " eşleşme · " + allAssets.length + " toplam referans · sayfa " + (currentPage + 1) + " / " + totalPages
    : "Filtrelerle eşleşen referans bulunamadı.");

  const jobs = pageAssets.map((asset) => {
    const view = makeCard(asset);
    grid.append(view.card);
    return { asset, ...view };
  });

  let complete = 0;
  let failed = 0;
  const concurrency = 4;
  let cursor = 0;
  async function worker() {
    while (true) {
      const index = cursor++;
      if (index >= jobs.length) return;
      const job = jobs[index];
      try {
        await loadThumbnail(job.asset, job.image, run, signal);
        job.status.textContent = "Private R2 · küçük önizleme hazır";
        job.card.classList.add("reference-thumb-loaded");
      } catch (error) {
        failed++;
        job.status.textContent = "Önizleme yüklenemedi · " + error.message;
        job.card.classList.add("reference-thumb-failed");
      }
      complete++;
      if (run === loadingRun) {
        show(summary,
          (start + complete) + " / " + filteredAssets.length + " kart işlendi · " +
          allAssets.length + " toplam referans · bu sayfada " + failed + " yükleme hatası");
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
}

function applyFilters() {
  const q = queryField.value.trim().toLocaleLowerCase("tr-TR");
  const source = sourceField.value;
  const type = typeField.value;
  filteredAssets = allAssets.filter((asset) =>
    (!source || asset.source_id === source) &&
    (!type || (type === "tile-panel"
      ? asset.object_type === "tile-panel"
      : asset.object_type !== "tile-panel")) &&
    (!q || searchText(asset).includes(q))
  );
  currentPage = 0;
  renderPage();
}

async function loadGallery() {
  const token = tokenField?.value.trim();
  if (!token) {
    show(summary, "Önce sayfanın üstündeki mevcut ADMIN_TOKEN değerini gir.");
    return;
  }
  loadButton.disabled = true;
  loadButton.textContent = "Özel referanslar yükleniyor…";
  revokePageThumbnails();
  grid.innerHTML = "";
  show(summary, "D1 kayıtları ve private R2 referans listesi alınıyor…");

  try {
    const response = await fetch(API_BASE + "/api/admin/reference-assets", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store"
    });
    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.detail || data.message || data.error || ("HTTP " + response.status));
    }
    allAssets = data.assets || [];
    if (Number(data.count) !== allAssets.length) {
      throw new Error("Worker referans sayısı ile kayıt listesi eşleşmiyor.");
    }
    const sourceValues = [...new Set(allAssets.map((asset) => asset.source_id).filter(Boolean))].sort();
    sourceField.innerHTML = '<option value="">Tüm kaynaklar</option>';
    for (const sourceId of sourceValues) {
      const option = document.createElement("option");
      option.value = sourceId;
      option.textContent = sourceId;
      sourceField.append(option);
    }
    galleryReady = true;
    applyFilters();
  } catch (error) {
    show(summary, "Galeri açılamadı: " + error.message);
  } finally {
    loadButton.disabled = false;
    loadButton.textContent = galleryReady ? "Referans listesini yenile" : "326 referansı thumbnailli listele";
  }
}

if (loadButton) {
  loadButton.addEventListener("click", loadGallery);
  queryField.addEventListener("input", () => { if (galleryReady) applyFilters(); });
  sourceField.addEventListener("change", () => { if (galleryReady) applyFilters(); });
  typeField.addEventListener("change", () => { if (galleryReady) applyFilters(); });
  previousButton.addEventListener("click", () => {
    if (currentPage > 0) {
      currentPage--;
      renderPage();
    }
  });
  nextButton.addEventListener("click", () => {
    if ((currentPage + 1) * PAGE_SIZE < filteredAssets.length) {
      currentPage++;
      renderPage();
    }
  });
  window.addEventListener("pagehide", revokePageThumbnails);
}
