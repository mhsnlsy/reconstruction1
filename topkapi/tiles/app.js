import { analyzeTileLocally } from "./local-ai.js";

const API_BASE = "https://topkapi-tile-api.muhsin-ulusoy.workers.dev";
const $ = (selector) => document.querySelector(selector);
const state = { language: "en", records: [], rooms: [], stream: null, currentPhoto: null, currentPhotoData: null, activeRecord: null, localAiState: "idle", localDevice: null, visualIndexReady: false, visualReferenceCount: 0 };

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
    pending.textContent = state.language === "tr" ? "ÖZEL ARŞİVDE REFERANSI VAR" : "REFERENCE IN PRIVATE ARCHIVE";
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
  photo.innerHTML = `<div><b>✧</b><small>${state.language === "tr" ? "BELGELENMİŞ REFERANS KAYDI" : "DOCUMENTED REFERENCE RECORD"}</small></div>`;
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
  const evidenceNote = document.createElement("p");
  evidenceNote.className = "record-description";
  evidenceNote.textContent = state.language === "tr"
    ? "Bu özet, katalogda kayıtlı tarihî ve görsel bilgilerden oluşturulmuştur. Kesinleşmemiş tarihlendirme ve üretim atıfları ayrıca belirtilir."
    : "This summary is based on documented catalogue information. Unconfirmed dating and production attributions remain clearly qualified.";
  info.append(kicker, title, subtitle, description, facts, evidenceNote);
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
    ? "Fotoğraf cihazda kalır. Karşılaştırma için yalnızca sayısal görsel özellikler özel indekse gönderilir."
    : "The photograph stays on-device. Only numeric visual features are sent to the private index for comparison.";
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
    label = state.visualIndexReady
      ? (isTr
        ? "MobileCLIP hazır · özel arşivde " + state.visualReferenceCount + " referans · fotoğraf cihazda kalır"
        : "MobileCLIP ready · " + state.visualReferenceCount + " private references · photo stays on-device")
      : (isTr
        ? "MobileCLIP hazır · özel görsel eşleştirme dizini henüz kurulmadı"
        : "MobileCLIP ready · private visual matching index is not built yet");
  } else if (state.localAiState === "error") {
    label = isTr ? "Yerel model yüklenemedi · bağlantı ve tarayıcı desteğini kontrol edin" : "Local model could not be loaded · check connectivity and browser support";
  } else {
    label = state.visualIndexReady
      ? (isTr
        ? "Tarama hazır · " + state.visualReferenceCount + " özel referans fotoğrafı"
        : "Scanner ready · " + state.visualReferenceCount + " private reference photos")
      : (isTr
        ? "Çiniyi tanıma hazır · ilk kullanımda model indirilecek; görsel dizini kurulumu bekleniyor"
        : "Tile recognition ready · model downloads on first use; visual index setup is pending");
  }
  const service = $("#service-status");
  const api = $("#api-status");
  if (service) service.textContent = label;
  if (api) api.textContent = label;
  const scanButton = $("#identify-photo");
  if (scanButton) scanButton.disabled = !state.currentPhotoData || state.localAiState === "loading";
}

function textValue(value) {
  if (typeof value === "string") return value;
  return value?.tr || value?.en || "";
}

function appendMatchFact(host, label, value) {
  if (!value) return;
  const item = document.createElement("div");
  item.className = "match-fact";
  const name = document.createElement("small");
  name.textContent = label;
  const detail = document.createElement("strong");
  detail.textContent = value;
  item.append(name, detail);
  host.append(item);
}

function renderMatchResults(localPayload, matchPayload) {
  const host = $("#match-results");
  host.innerHTML = "";
  host.hidden = false;

  const localResults = localPayload?.results || [];
  if (localResults.length) {
    const localSection = document.createElement("section");
    localSection.className = "local-observation";
    const title = document.createElement("strong");
    title.textContent = state.language === "tr" ? "FOTOĞRAFTAN İLK GÖRSEL OKUMA" : "FIRST VISUAL READING";
    const category = document.createElement("h3");
    category.textContent = localResults[0].title;
    const description = document.createElement("p");
    description.textContent = localResults[0].detail || "";
    localSection.append(title, category, description);
    host.append(localSection);
  }

  if (!matchPayload?.candidates?.length) {
    const empty = document.createElement("div");
    empty.className = "match-no-reference";
    const message = document.createElement("p");
    const unavailable = matchPayload?.error === "visual_index_not_ready";
    const failed = matchPayload?.error === "match_request_failed";
    message.textContent = unavailable
      ? (state.language === "tr"
        ? "Özel çini referans dizini henüz oluşturulmadı. İlk eşleştirme dizini hazır olduğunda bu bölüm otomatik çalışacak."
        : "The private tile reference index has not been built yet. Matching will work once the initial index is ready.")
      : failed
        ? (state.language === "tr"
          ? "Görsel karşılaştırma servisine ulaşılamadı: " + (matchPayload.detail || "Bağlantıyı kontrol edin.")
          : "The visual matching service is unavailable: " + (matchPayload.detail || "Check the connection."))
        : (state.language === "tr"
          ? "Arşivde karşılaştırılabilecek bir görsel bulunamadı. Daha yakından, mümkün olduğunca dik açıdan yeni fotoğraf deneyin."
          : "No comparable archive image was found. Try a closer photograph, taken as straight-on as possible.");
    empty.append(message);
    host.append(empty);
    return;
  }

  const heading = document.createElement("strong");
  heading.className = "match-results-heading";
  heading.textContent = state.language === "tr"
    ? "TOPKAPI ÖZEL ARŞİVİNDE EN YAKIN GÖRSEL KAYITLAR"
    : "CLOSEST VISUAL RECORDS IN THE PRIVATE TOPKAPI ARCHIVE";
  host.append(heading);

  matchPayload.candidates.slice(0, 4).forEach((candidate, index) => {
    const card = document.createElement("article");
    card.className = "match-candidate" + (index === 0 ? " match-primary" : "");
    const order = document.createElement("small");
    order.className = "match-order";
    order.textContent = index === 0
      ? (state.language === "tr" ? "EN YAKIN GÖRSEL KAYIT" : "CLOSEST VISUAL RECORD")
      : (state.language === "tr" ? "ALTERNATİF " + (index + 1) : "ALTERNATIVE " + (index + 1));

    const recordType = document.createElement("small");
    recordType.className = "match-record-type";
    recordType.textContent = candidate.objectType === "tile-panel"
      ? (state.language === "tr" ? "KATALOGLANMIŞ ÇİNİ PANO" : "CATALOGUED TILE PANEL")
      : (state.language === "tr" ? "KAYNAK FOTOĞRAFI · GÖRSEL REFERANS" : "SOURCE PHOTOGRAPH · VISUAL REFERENCE");

    const title = document.createElement("h3");
    title.textContent = textValue(candidate.title) ||
      (state.language === "tr" ? "Başlıksız kaynak fotoğrafı" : "Untitled source photograph");

    const candidateTitle = textValue(candidate.title);
    const placeParts = [
      textValue(candidate.location?.room),
      textValue(candidate.location?.detail)
    ].filter(Boolean);
    const place = document.createElement("p");
    place.className = "match-location";
    const placeText = placeParts.join(" · ");
    place.textContent = placeText === candidateTitle ? "" : placeText;

    const facts = document.createElement("div");
    facts.className = "match-facts";
    appendMatchFact(facts,
      state.language === "tr" ? "DÖNEM" : "PERIOD",
      candidate.period?.label || candidate.period?.manufactureDate);
    appendMatchFact(facts,
      state.language === "tr" ? "TEKNİK" : "TECHNIQUE",
      textValue(candidate.technique));
    appendMatchFact(facts,
      state.language === "tr" ? "ÜRETİM YERİ" : "PRODUCTION PLACE",
      candidate.productionPlace?.status === "uncertain"
        ? (state.language === "tr" ? "Olası atıf · kesinleşmemiş" : "Possible attribution · unconfirmed")
        : textValue(candidate.productionPlace));
    appendMatchFact(facts,
      state.language === "tr" ? "ÖLÇÜ" : "DIMENSIONS",
      candidate.dimensionsCm
        ? candidate.dimensionsCm.width + " × " + candidate.dimensionsCm.height + " cm"
        : "");

    const motifs = (candidate.motifs || []).map(textValue).filter(Boolean);
    const subjects = (candidate.subjects || []).map(textValue).filter(Boolean);
    const palette = (candidate.palette || []).map(textValue).filter(Boolean);
    const addLine = (label, values) => {
      if (!values.length) return;
      const p = document.createElement("p");
      p.className = "match-description";
      const strong = document.createElement("b");
      strong.textContent = label + ": ";
      p.append(strong, document.createTextNode(values.join(", ")));
      card.append(p);
    };
    addLine(state.language === "tr" ? "Tasvir" : "Depiction", subjects.slice(0, 4));
    addLine(state.language === "tr" ? "Motifler" : "Motifs", motifs.slice(0, 5));
    addLine(state.language === "tr" ? "Renkler" : "Colours", palette.slice(0, 6));

    if (candidate.objectType === "tile-panel" && candidate.condition) {
      const condition = document.createElement("p");
      condition.className = "match-description match-condition";
      const label = document.createElement("b");
      label.textContent = (state.language === "tr" ? "Durum: " : "Condition: ");
      condition.append(label, document.createTextNode(candidate.condition));
      card.append(condition);
    }

    const note = document.createElement("small");
    note.className = "match-evidence-note";
    note.textContent = candidate.objectType === "tile-panel"
      ? (state.language === "tr"
        ? "Belgelenmiş pano kaydı. Tarih, teknik ve diğer bilgiler kaynak kaydıyla ilişkilidir."
        : "Documented tile-panel record. Dating, technique and other details are linked to the source record.")
      : (state.language === "tr"
        ? "Bu eşleşme kaynak fotoğrafına aittir. Tekil çini panosunun kimliğini veya tarihini tek başına doğrulamaz."
        : "This is a source-photograph match. It does not by itself verify the identity or date of an individual tile panel.");

    card.append(order, recordType, title);
    if (place.textContent) card.append(place);
    if (facts.childElementCount) card.append(facts);
    card.append(note);
    host.append(card);
  });

  const caution = document.createElement("p");
  caution.className = "match-note";
  caution.textContent = state.language === "tr"
    ? "Bunlar görsel benzerliğe göre sıralanmış aday kayıtlardır; kesin eser teşhisi veya güven yüzdesi değildir. Yakın plan ayrıntı fotoğrafı daha doğru eşleşme sağlayabilir."
    : "These are candidate records ranked by visual similarity, not verified identifications or confidence percentages. A close-up detail photograph may improve matching.";
  host.append(caution);
}

async function identifyPhoto() {
  if (!state.currentPhotoData || state.localAiState === "loading") return;
  const button = $("#identify-photo");
  button.disabled = true;
  button.textContent = state.language === "tr" ? "Çini inceleniyor…" : "Examining tile…";
  $("#match-results").hidden = false;
  $("#match-results").textContent = state.language === "tr"
    ? "MobileCLIP fotoğrafı cihazda inceliyor. Fotoğrafın kendisi hiçbir yere gönderilmiyor."
    : "MobileCLIP is analysing the photograph on this device. The photograph itself is not uploaded.";
  state.localAiState = "loading";
  renderApiStatus();

  try {
    const localPayload = await analyzeTileLocally(state.currentPhotoData);
    state.localAiState = "ready";
    state.localDevice = localPayload.device;

    let matchPayload = null;
    try {
      const response = await fetch(API_BASE + "/api/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ embedding: localPayload.embedding })
      });
      matchPayload = await response.json();
      if (!response.ok || !matchPayload.ok) {
        if (matchPayload.error !== "visual_index_not_ready") {
          throw new Error(matchPayload.detail || matchPayload.message || matchPayload.error || ("HTTP " + response.status));
        }
      }
    } catch (error) {
      matchPayload = {
        ok: false,
        error: "match_request_failed",
        detail: error.message
      };
    }

    renderMatchResults(localPayload, matchPayload);
    $("#upload-feedback").textContent = state.language === "tr"
      ? "Tarama tamamlandı. Fotoğraf cihazda kaldı; yalnızca sayısal görsel özellikleri özel arşivle karşılaştırıldı."
      : "Scan complete. The photograph stayed on-device; only numeric visual features were compared with the private archive.";
  } catch (error) {
    state.localAiState = "error";
    $("#match-results").textContent = (state.language === "tr" ? "Çini analizi başarısız: " : "Tile analysis failed: ") + error.message;
    $("#match-results").hidden = false;
  } finally {
    button.textContent = state.language === "tr" ? "Çiniyi tanı" : "Identify this tile";
    renderApiStatus();
  }
}

async function refreshVisualIndexStatus() {
  try {
    const response = await fetch(API_BASE + "/api/health", { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const health = await response.json();
    state.visualIndexReady = Boolean(health.mobileClipMatchingReady);
    state.visualReferenceCount = Number(health.privateVisualReferenceCount || 0);
  } catch (error) {
    state.visualIndexReady = false;
    state.visualReferenceCount = 0;
  }
  renderApiStatus();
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
  refreshVisualIndexStatus();
  try {
    const catalog = await fetch("./data/catalog.json").then((r) => {
      if (!r.ok) throw new Error("catalog");
      return r.json();
    });
    state.records = catalog.records || [];
    fillRoomFilter();
    renderCatalog();
    if (state.records[0]) renderDetail(state.records[0]);
  } catch (error) {
    $("#catalog-grid").innerHTML = '<div class="no-results">Catalogue data could not be loaded. Check the data files in this deployment.</div>';
  }
}
init();