import { analyzeTileLocally } from "./local-ai.js";

const $ = (selector) => document.querySelector(selector);
const API_BASE = "https://topkapi-tile-api.muhsin-ulusoy.workers.dev";
const state = { language: "en", records: [], rooms: [], stream: null, currentPhoto: null, currentPhotoData: null, activeRecord: null, apiHealth: null, localAiState: "idle", localDevice: null };

const sourceLabel = (id) => {
  const item = window.SOURCES?.find((source) => source.id === id);
  return item ? item.short_title : id;
};

function applyLanguage(language) {
  state.language = language;
  document.documentElement.lang = language;
  document.querySelectorAll("[data-en][data-tr]").forEach((node) => {
    node.textContent = node.dataset[language];
  });
  document.querySelectorAll(".lang").forEach((button) => {
    const active = button.dataset.lang === language;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  renderCatalog();
  if (state.activeRecord) renderDetail(state.activeRecord);
  renderApiStatus();
}

function textFor(value) {
  if (typeof value === "string") return value;
  return value?.[state.language] || value?.en || value?.tr || "Not yet documented";
}

function fillRoomFilter() {
  const select = $("#room-filter");
  const label = state.language === "tr" ? "Tüm Harem mekânları" : "All Harem locations";
  select.innerHTML = "";
  const all = document.createElement("option");
  all.value = "";
  all.textContent = label;
  select.append(all);
  const names = [...new Set(state.records.map((record) => record.location?.room?.name?.en || record.location?.room?.name?.tr).filter(Boolean))];
  for (const name of names) {
    const room = state.records.find((record) => record.location?.room?.name?.en === name || record.location?.room?.name?.tr === name)?.location?.room?.name;
    const option = document.createElement("option");
    option.value = name;
    option.textContent = textFor(room);
    select.append(option);
  }
}

function renderCatalog() {
  const query = ($("#catalog-search")?.value || "").trim().toLocaleLowerCase();
  const room = $("#room-filter")?.value || "";
  const found = state.records.filter((record) => {
    const haystack = [
      record.id, textFor(record.title), textFor(record.location?.room?.name),
      textFor(record.location?.detail), ...(record.motifs || []).map(textFor),
      ...(record.subjects || []).map(textFor), record.period?.display
    ].join(" ").toLocaleLowerCase();
    return (!query || haystack.includes(query)) &&
      (!room || record.location?.room?.name?.en === room || record.location?.room?.name?.tr === room);
  });
  $("#catalog-count").innerHTML = `${state.records.length} <small>${state.language === "tr" ? "katalog kaydı" : "catalogue records"}</small>`;
  const grid = $("#catalog-grid");
  grid.innerHTML = "";
  if (!found.length) {
    const empty = document.createElement("div");
    empty.className = "no-results";
    empty.textContent = state.language === "tr" ? "Bu aramayla eşleşen kayıt bulunamadı." : "No catalogue records match this search.";
    grid.append(empty);
    return;
  }
  for (const record of found) {
    const card = document.createElement("article");
    card.className = "tile-record" + (state.activeRecord?.id === record.id ? " active" : "");
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", textFor(record.title));
    const image = document.createElement("div");
    image.className = "record-image-placeholder";
    const eyebrow = document.createElement("span");
    eyebrow.textContent = "TOPKAPI · HAREM";
    const symbol = document.createElement("b");
    symbol.textContent = "✧";
    const pending = document.createElement("small");
    pending.textContent = state.language === "tr" ? "REFERANS FOTOĞRAFI BEKLENİYOR" : "REFERENCE PHOTOGRAPH PENDING";
    image.append(eyebrow, symbol, pending);
    const body = document.createElement("div");
    body.className = "record-body";
    const id = document.createElement("span");
    id.className = "record-number";
    id.textContent = record.id;
    const title = document.createElement("h3");
    title.textContent = textFor(record.title);
    const location = document.createElement("p");
    location.textContent = `${textFor(record.location?.room?.name)} · ${textFor(record.location?.detail)}`;
    body.append(id, title, location);
    card.append(image, body);
    const activate = () => renderDetail(record);
    card.addEventListener("click", activate);
    card.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(); } });
    grid.append(card);
  }
}

function valueOrPending(value) {
  if (!value || value.status === "unverified" || value.status === "not-established") {
    return state.language === "tr" ? "Henüz doğrulanmadı" : "Not yet verified";
  }
  return textFor(value.label || value.value || value);
}

function renderDetail(record) {
  state.activeRecord = record;
  renderCatalog();
  const host = $("#record-detail");
  host.innerHTML = "";
  const layout = document.createElement("div");
  layout.className = "record-detail-grid";
  const photo = document.createElement("div");
  photo.className = "record-photo";
  photo.innerHTML = `<div><b>${record.id}</b><small>${state.language === "tr" ? "KAYNAK FOTOĞRAFI KAYITLI · YAYIN İZNİ / REFERANS KIRPIMI BEKLENİYOR" : "SOURCE PHOTOGRAPH LOCATED · RIGHTS / REFERENCE CROP REVIEW PENDING"}</small></div>`;
  const info = document.createElement("div");
  info.className = "record-info";
  const kicker = document.createElement("span");
  kicker.className = "overline";
  kicker.textContent = state.language === "tr" ? "KATALOG KAYDI" : "CATALOGUE RECORD";
  const title = document.createElement("h2");
  title.textContent = textFor(record.title);
  const subtitle = document.createElement("p");
  subtitle.className = "record-subtitle";
  subtitle.textContent = `${textFor(record.location?.room?.name)} · ${textFor(record.location?.detail)}`;
  const description = document.createElement("p");
  description.className = "record-description";
  description.textContent = textFor(record.description);
  const facts = document.createElement("div");
  facts.className = "facts";
  const addFact = (label, value, wide = false) => {
    const node = document.createElement("div");
    node.className = "fact" + (wide ? " wide" : "");
    const small = document.createElement("small"); small.textContent = label;
    const strong = document.createElement("strong"); strong.textContent = value;
    node.append(small, strong); facts.append(node);
  };
  addFact(state.language === "tr" ? "Tarihlendirme" : "Dating", textFor(record.period?.label || { en: record.period?.display_en || record.period?.display, tr: record.period?.display_tr || record.period?.display }));
  addFact(state.language === "tr" ? "Teknik" : "Technique", textFor(record.technique?.label));
  addFact(state.language === "tr" ? "Üretim yeri" : "Production place", valueOrPending(record.production_place));
  addFact(state.language === "tr" ? "Pano ölçüsü" : "Panel dimensions", record.dimensions_cm ? `${record.dimensions_cm.width} × ${record.dimensions_cm.height} cm` : "Not recorded");
  addFact(state.language === "tr" ? "İnceleme tarihi" : "Inspection date", textFor(record.inspection_date?.label || record.inspection_date?.value));
  addFact(state.language === "tr" ? "Tasvir / içerik" : "Depiction / subject", (record.subjects || []).map(textFor).join("; "), true);
  addFact(state.language === "tr" ? "Motifler" : "Motifs", (record.motifs || []).map(textFor).join(", "), true);
  addFact(state.language === "tr" ? "Renkler" : "Colours", (record.colour_palette || []).map(textFor).join(", "), true);
  addFact(state.language === "tr" ? "Durum" : "Condition", textFor(record.condition?.summary), true);
  const citations = document.createElement("div");
  citations.className = "source-citations";
  const heading = document.createElement("b");
  heading.textContent = state.language === "tr" ? "AKADEMİK KAYNAKLAR" : "ACADEMIC SOURCES";
  citations.append(heading);
  for (const cite of record.citations || []) {
    const p = document.createElement("p");
    p.textContent = `${sourceLabel(cite.source_id)} · PDF pp. ${cite.pdf_pages.join("–")} · printed pp. ${cite.printed_pages.join("–")} · ${cite.note || ""}`;
    citations.append(p);
  }
  info.append(kicker, title, subtitle, description, facts, citations);
  layout.append(photo, info);
  host.append(layout);
}

function setPhotoPreview(src, label, dataUrl) {
  state.currentPhotoData = dataUrl || null;
  const preview = $("#preview");
  preview.src = src;
  preview.hidden = false;
  $("#camera").hidden = true;
  $("#aim").hidden = true;
  $("#camera-state").textContent = label;
  $("#upload-feedback").textContent = state.language === "tr"
    ? "Fotoğraf hazır. Yerel analiz düğmesine bastığınızda MobileCLIP modeli cihazınızda çalışacak; fotoğraf sunucuya gönderilmeyecek."
    : "Photo ready. MobileCLIP will run on this device when you start analysis; the photograph is not uploaded to a server.";
  $("#match-results").hidden = true;
  $("#identify-photo").disabled = !state.currentPhotoData || state.localAiState === "loading";
  renderApiStatus();
  stopCamera();
}

function stopCamera() {
  if (state.stream) {
    state.stream.getTracks().forEach((track) => track.stop());
    state.stream = null;
  }
  $("#take-photo").disabled = true;
  $("#start-camera").disabled = false;
  $("#start-camera").textContent = state.language === "tr" ? "Kamerayı aç" : "Open camera";
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    $("#upload-feedback").textContent = state.language === "tr"
      ? "Bu tarayıcı kamerayı açamıyor. Fotoğraf seçme seçeneğini kullanın."
      : "Camera access is unavailable in this browser. Please choose a photo instead.";
    return;
  }
  try {
    stopCamera();
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    state.stream = stream;
    const video = $("#camera");
    $("#preview").hidden = true;
    $("#aim").hidden = false;
    video.hidden = false;
    video.srcObject = stream;
    await video.play();
    $("#take-photo").disabled = false;
    $("#start-camera").disabled = true;
    $("#camera-state").textContent = state.language === "tr" ? "Kamera açık" : "Camera active";
    $("#upload-feedback").textContent = state.language === "tr" ? "Çiniyi çerçeveye alın ve fotoğraf çekin." : "Frame the tile panel and capture a photograph.";
  } catch (error) {
    $("#upload-feedback").textContent = state.language === "tr"
      ? "Kamera açılamadı. Tarayıcı kamera iznini kontrol edin veya fotoğraf seçin."
      : "Could not open the camera. Check browser permissions or choose a photo.";
  }
}

function capturePhoto() {
  const video = $("#camera");
  if (!video.videoWidth || !video.videoHeight) return;
  const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", .88);
  setPhotoPreview(dataUrl, state.language === "tr" ? "Fotoğraf çekildi" : "Photo captured", dataUrl);
}

function loadPhoto(file) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    $("#upload-feedback").textContent = state.language === "tr"
      ? "Lütfen JPEG, PNG veya WebP fotoğrafı seçin."
      : "Please choose a JPEG, PNG or WebP photograph.";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", .88);
      setPhotoPreview(dataUrl, state.language === "tr" ? "Fotoğraf seçildi" : "Photo selected", dataUrl);
    };
    image.onerror = () => {
      $("#upload-feedback").textContent = state.language === "tr" ? "Fotoğraf okunamadı." : "The image could not be read.";
    };
    image.src = String(reader.result);
  };
  reader.onerror = () => {
    $("#upload-feedback").textContent = state.language === "tr" ? "Fotoğraf açılamadı." : "The photograph could not be opened.";
  };
  reader.readAsDataURL(file);
}

function renderApiStatus() {
  const isTr = state.language === "tr";
  let label;
  if (state.localAiState === "loading") {
    label = isTr ? "Yerel görsel modeli hazırlanıyor · ilk kullanımda yaklaşık 55–60 MB indirilir" : "Preparing the local vision model · first use downloads about 55–60 MB";
  } else if (state.localAiState === "ready") {
    label = isTr
      ? "Yerel MobileCLIP hazır · fotoğraflar cihazda işlenir · ücretli API çağrısı yok"
      : "Local MobileCLIP ready · images are processed on-device · no paid API calls";
  } else if (state.localAiState === "error") {
    label = isTr ? "Yerel model yüklenemedi · bağlantı ve tarayıcı desteğini kontrol edin" : "Local model could not be loaded · check connectivity and browser support";
  } else {
    label = isTr
      ? "Ücretsiz yerel analiz hazır · model ilk taramada indirilecek"
      : "Free on-device analysis ready · the model downloads on first scan";
  }
  const service = $("#service-status");
  const api = $("#api-status");
  if (service) service.textContent = label;
  if (api) api.textContent = label;
  const scanButton = $("#identify-photo");
  if (scanButton) scanButton.disabled = !state.currentPhotoData || state.localAiState === "loading";
}

async function refreshApiHealth() {
  try {
    const response = await fetch(API_BASE + "/api/health", { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    state.apiHealth = await response.json();
  } catch (error) {
    state.apiHealth = null;
  }
  renderApiStatus();
}

function renderMatchResults(payload) {
  const host = $("#match-results");
  host.innerHTML = "";
  host.hidden = false;
  if (!payload || !payload.ok) {
    const message = document.createElement("p");
    message.textContent = payload?.message || (state.language === "tr" ? "Eşleştirme yapılamadı." : "Matching could not be completed.");
    host.append(message);
    return;
  }
  const heading = document.createElement("strong");
  heading.textContent = state.language === "tr" ? "GÖRSEL EŞLEŞME ADAYLARI" : "VISUAL MATCH CANDIDATES";
  host.append(heading);
  if (!payload.candidates?.length) {
    const empty = document.createElement("p");
    empty.textContent = state.language === "tr"
      ? "Bu görsel için indekslenmiş bir pano adayı bulunamadı."
      : "No indexed panel candidate was found for this image.";
    host.append(empty);
    return;
  }
  for (const candidate of payload.candidates) {
    const card = document.createElement("article");
    card.className = "match-candidate";
    const title = document.createElement("h3");
    title.textContent = textFor(candidate.title);
    const location = document.createElement("p");
    location.textContent = textFor(candidate.location?.detail) || candidate.location?.roomId || "";
    const period = document.createElement("p");
    period.textContent = (state.language === "tr" ? "Tarih: " : "Period: ") + (candidate.period?.label || (state.language === "tr" ? "Doğrulanmadı" : "Not verified"));
    const score = document.createElement("small");
    score.textContent = (state.language === "tr" ? "Benzerlik skoru: " : "Similarity score: ") + (Number.isFinite(candidate.similarityScore) ? candidate.similarityScore.toFixed(4) : "—");
    card.append(title, location, period, score);
    host.append(card);
  }
  const note = document.createElement("p");
  note.className = "match-note";
  note.textContent = state.language === "tr"
    ? "Bunlar otomatik kesin tanıma değildir. Benzerlik skoru güven yüzdesi değildir; farklı açı, ışık ve mesafelerde test edilmelidir."
    : "These are not verified identifications. Similarity scores are not confidence percentages and must be tested across different angles, lighting and distances.";
  host.append(note);
}

function renderMatchResults(payload) {
  const host = $("#match-results");
  host.innerHTML = "";
  host.hidden = false;
  if (!payload?.results?.length) {
    const empty = document.createElement("p");
    empty.textContent = state.language === "tr" ? "Görsel sınıflandırma sonucu üretilemedi." : "No visual classification results were returned.";
    host.append(empty);
    return;
  }

  const heading = document.createElement("strong");
  heading.textContent = state.language === "tr" ? "CİHAZDA ÇALIŞAN GÖRSEL MODEL · ADAY KATEGORİLER" : "ON-DEVICE VISION MODEL · CANDIDATE CATEGORIES";
  host.append(heading);

  for (const candidate of payload.results) {
    const card = document.createElement("article");
    card.className = "match-candidate";
    const title = document.createElement("h3");
    title.textContent = candidate.title;
    const detail = document.createElement("p");
    detail.textContent = candidate.detail || "";
    const score = document.createElement("small");
    score.textContent = (state.language === "tr" ? "Göreli model skoru: " : "Relative model score: ") + candidate.score.toFixed(4);
    card.append(title, detail, score);
    host.append(card);
  }

  const note = document.createElement("p");
  note.className = "match-note";
  note.textContent = state.language === "tr"
    ? "Bu sonuçlar MobileCLIP-S0 modelinin, seçilen görsel açıklamaları arasındaki göreli sıralamasıdır; güven yüzdesi veya tarihî eser teşhisi değildir. Fotoğraf cihazınızda işlendi; sunucuya gönderilmedi. Dönem, atölye ve eser kimliği için akademik kaynak doğrulaması gerekir."
    : "These results are MobileCLIP-S0's relative ranking among the supplied visual descriptions; they are not confidence percentages or verified historical identifications. The image was processed on your device and was not uploaded. Dating, workshop and object identity require academic source verification.";
  host.append(note);
}

async function identifyPhoto() {
  if (!state.currentPhotoData || state.localAiState === "loading") return;
  const button = $("#identify-photo");
  button.disabled = true;
  button.textContent = state.language === "tr" ? "Yerel model çalışıyor…" : "Running local model…";
  $("#match-results").hidden = false;
  $("#match-results").textContent = state.language === "tr"
    ? "İlk kullanımda yaklaşık 55–60 MB model dosyası indirilebilir. Fotoğraf cihazınızdan ayrılmayacak."
    : "The first run may download about 55–60 MB of model files. Your photo stays on this device.";
  state.localAiState = "loading";
  renderApiStatus();
  try {
    const payload = await analyzeTileLocally(state.currentPhotoData);
    state.localAiState = "ready";
    state.localDevice = payload.device;
    renderMatchResults(payload);
  } catch (error) {
    state.localAiState = "error";
    $("#match-results").textContent = (state.language === "tr" ? "Yerel analiz hatası: " : "Local analysis error: ") + error.message;
    $("#match-results").hidden = false;
  } finally {
    button.textContent = state.language === "tr" ? "Ücretsiz yerel analiz" : "Free on-device analysis";
    renderApiStatus();
  }
}

async function init() {
  document.querySelectorAll(".lang").forEach((button) => button.addEventListener("click", () => applyLanguage(button.dataset.lang)));
  $("#start-camera").addEventListener("click", startCamera);
  $("#take-photo").addEventListener("click", capturePhoto);
  $("#identify-photo").addEventListener("click", identifyPhoto);
  $("#file-input").addEventListener("change", (event) => loadPhoto(event.target.files?.[0]));
  $("#catalog-search").addEventListener("input", renderCatalog);
  $("#room-filter").addEventListener("change", renderCatalog);
  window.addEventListener("pagehide", stopCamera);
  renderApiStatus();
  try {
    const [catalog, sources] = await Promise.all([
      fetch("./data/catalog.json").then((r) => { if (!r.ok) throw new Error("catalog"); return r.json(); }),
      fetch("./data/sources.json").then((r) => { if (!r.ok) throw new Error("sources"); return r.json(); })
    ]);
    state.records = catalog.records || [];
    window.SOURCES = sources.sources || [];
    fillRoomFilter();
    renderCatalog();
    if (state.records[0]) renderDetail(state.records[0]);
  } catch (error) {
    $("#catalog-grid").innerHTML = '<div class="no-results">Catalogue data could not be loaded. Check the data files in this deployment.</div>';
  }
}
init();