import { analyzeTileLocally } from "./local-ai.js?v=20261204b";

const API_BASE = "https://topkapi-tile-api.muhsin-ulusoy.workers.dev";
const $ = (selector) => document.querySelector(selector);
const state = { language: "en", records: [], rooms: [], roomGuides: [], stream: null, currentPhoto: null, currentPhotoData: null, activeRecord: null, localAiState: "idle", localDevice: null, visualIndexReady: false, visualReferenceCount: 0 };

const LANGUAGE_KEY = "topkapi-tiles-language";

function savedLanguage() {
  try {
    const value = localStorage.getItem(LANGUAGE_KEY);
    return value === "tr" || value === "en" ? value : null;
  } catch (error) {
    return null;
  }
}

// Sets a node's text in both languages. applyLanguage() re-applies every
// node carrying data-en/data-tr, so dynamic messages follow the toggle too.
function setText(node, en, tr) {
  if (!node) return;
  node.dataset.en = en;
  node.dataset.tr = tr;
  node.textContent = state.language === "tr" ? tr : en;
}

function clearBilingualText(node) {
  if (!node) return;
  delete node.dataset.en;
  delete node.dataset.tr;
}

function applyLanguage(language) {
  state.language = language === "tr" ? "tr" : "en";
  language = state.language;
  try { localStorage.setItem(LANGUAGE_KEY, language); } catch (error) { /* private mode */ }
  document.documentElement.lang = language;
  document.title = language === "tr"
    ? "Çini Tarayıcı · Topkapı Sarayı Dijital Miras Atlası"
    : "Tile Scanner · Topkapı Palace Digital Heritage Atlas";
  document.querySelectorAll("[data-en][data-tr]").forEach((node) => {
    node.textContent = node.dataset[language];
  });
  document.querySelectorAll("[data-placeholder-en]").forEach((node) => {
    node.placeholder = language === "tr" ? node.dataset.placeholderTr : node.dataset.placeholderEn;
  });
  document.querySelectorAll("[data-aria-en]").forEach((node) => {
    node.setAttribute("aria-label", language === "tr" ? node.dataset.ariaTr : node.dataset.ariaEn);
  });
  document.querySelectorAll("[data-alt-en]").forEach((node) => {
    node.alt = language === "tr" ? node.dataset.altTr : node.dataset.altEn;
  });
  fillRoomFilter();
  if (state.lastScan && !$("#match-results").hidden) {
    renderMatchResults(state.lastScan.localPayload, state.lastScan.matchPayload);
  }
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
  return value?.[state.language] || value?.en || value?.tr || (state.language === "tr" ? "Henüz belgelenmedi" : "Not yet documented");
}

function fillRoomFilter() {
  const select = $("#room-filter");
  const previous = select.value;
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
  select.value = previous;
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
  addFact(state.language === "tr" ? "Pano ölçüsü" : "Panel dimensions", record.dimensions_cm ? `${record.dimensions_cm.width} × ${record.dimensions_cm.height} cm` : (state.language === "tr" ? "Kaydedilmedi" : "Not recorded"));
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
  setText($("#camera-state"), label.en, label.tr);
  setText($("#upload-feedback"), "The photograph stays on-device. Only numeric visual features are sent to the private index for comparison.", "Fotoğraf cihazda kalır. Karşılaştırma için yalnızca sayısal görsel özellikler özel indekse gönderilir.");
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
  setText($("#start-camera"), "Open camera", "Kamerayı aç");
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setText($("#upload-feedback"), "Camera access is unavailable in this browser. Please choose a photo instead.", "Bu tarayıcı kamerayı açamıyor. Fotoğraf seçme seçeneğini kullanın.");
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
    setText($("#camera-state"), "Camera active", "Kamera açık");
    setText($("#upload-feedback"), "Frame the tile panel and capture a photograph.", "Çiniyi çerçeveye alın ve fotoğraf çekin.");
  } catch (error) {
    setText($("#upload-feedback"), "Could not open the camera. Check browser permissions or choose a photo.", "Kamera açılamadı. Tarayıcı kamera iznini kontrol edin veya fotoğraf seçin.");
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
  setPhotoPreview(dataUrl, { en: "Photo captured", tr: "Fotoğraf çekildi" }, dataUrl);
}

function loadPhoto(file) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    setText($("#upload-feedback"), "Please choose a JPEG, PNG or WebP photograph.", "Lütfen JPEG, PNG veya WebP fotoğrafı seçin.");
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
      setPhotoPreview(dataUrl, { en: "Photo selected", tr: "Fotoğraf seçildi" }, dataUrl);
    };
    image.onerror = () => {
      setText($("#upload-feedback"), "The image could not be read.", "Fotoğraf okunamadı.");
    };
    image.src = String(reader.result);
  };
  reader.onerror = () => {
    setText($("#upload-feedback"), "The photograph could not be opened.", "Fotoğraf açılamadı.");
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
  clearBilingualText(service);
  clearBilingualText(api);
  if (service) service.textContent = label;
  if (api) api.textContent = label;
  const scanButton = $("#identify-photo");
  if (scanButton) scanButton.disabled = !state.currentPhotoData || state.localAiState === "loading";
}

function textValue(value) {
  if (typeof value === "string") return value;
  if (state.language === "tr") return value?.tr || value?.en || "";
  return value?.en || value?.tr || "";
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

// ---- Room-level guide information -------------------------------------------
// Source photographs in the private archive are not individually catalogued
// panels, but their titles name the Harem space they were taken in. The guide
// card describes that space's tiles; it never claims to identify one panel.

function normalizeForMatch(text) {
  return String(text || "")
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .replace(/\s+/g, " ")
    .trim();
}

function guideForCandidate(candidate) {
  if (!state.roomGuides.length || candidate?.objectType === "tile-panel") return null;
  const haystack = normalizeForMatch([
    candidate?.title?.tr, candidate?.title?.en,
    candidate?.location?.room?.tr, candidate?.location?.room?.en
  ].filter(Boolean).join(" | "));
  if (!haystack) return null;
  return state.roomGuides.find((guide) => guide.patterns.some((pattern) => pattern.test(haystack))) || null;
}

// Similarity-weighted vote across all returned candidates, so that several
// photographs of the same room outweigh one stray top match.
function pickRoomGuide(candidates) {
  const list = (candidates || []).slice(0, 8);
  if (!list.length) return null;
  const hasScores = list.every((candidate) => Number.isFinite(candidate.similarity));
  const top = hasScores ? Math.max(...list.map((candidate) => candidate.similarity)) : 0;
  const totals = new Map();
  let totalWeight = 0;
  list.forEach((candidate, index) => {
    const weight = hasScores ? Math.exp((candidate.similarity - top) / 0.04) : 1 / (index + 1);
    totalWeight += weight;
    const guide = guideForCandidate(candidate);
    if (!guide) return;
    const entry = totals.get(guide.id) || { guide, weight: 0, count: 0 };
    entry.weight += weight;
    entry.count += 1;
    totals.set(guide.id, entry);
  });
  const ranked = [...totals.values()].sort((a, b) => b.weight - a.weight);
  if (!ranked.length) return null;
  const [best, second] = ranked;
  const share = best.weight / totalWeight;
  const close = second && second.weight >= best.weight * 0.75;
  return {
    guide: best.guide,
    status: !close && share >= 0.45 ? "likely" : "possible",
    alternative: close ? second.guide : null
  };
}

function guideText(value) {
  if (!value) return "";
  return value[state.language] || value.en || value.tr || "";
}

function renderRoomGuide(host, pick) {
  const isTr = state.language === "tr";
  const { guide } = pick;
  const section = document.createElement("section");
  section.className = "room-guide";

  const label = document.createElement("strong");
  label.textContent = pick.status === "likely"
    ? (isTr ? "BU ÇİNİNİN EN OLASI MEKÂNI" : "MOST LIKELY LOCATION OF THIS TILE")
    : (isTr ? "OLASI MEKÂN" : "POSSIBLE LOCATION");
  const name = document.createElement("h3");
  name.textContent = guideText(guide.name);
  const summary = document.createElement("p");
  summary.className = "room-guide-summary";
  summary.textContent = guideText(guide.summary);
  section.append(label, name, summary);

  const facts = document.createElement("div");
  facts.className = "match-facts";
  appendMatchFact(facts, isTr ? "DÖNEM" : "PERIOD", guideText(guide.period));
  appendMatchFact(facts, isTr ? "TEKNİK" : "TECHNIQUE", guideText(guide.technique));
  if (facts.childElementCount) section.append(facts);

  const addLine = (lineLabel, values) => {
    if (!values?.length) return;
    const p = document.createElement("p");
    p.className = "match-description";
    const b = document.createElement("b");
    b.textContent = lineLabel + ": ";
    p.append(b, document.createTextNode(values.join(", ")));
    section.append(p);
  };
  addLine(isTr ? "Renkler" : "Colours", guide.palette?.[state.language] || guide.palette?.en);
  addLine(isTr ? "Motifler" : "Motifs", guide.motifs?.[state.language] || guide.motifs?.en);

  const significance = document.createElement("p");
  significance.className = "room-guide-significance";
  significance.textContent = guideText(guide.significance);
  if (significance.textContent) section.append(significance);

  if (pick.alternative) {
    const alt = document.createElement("p");
    alt.className = "room-guide-alt";
    alt.textContent = (isTr ? "Diğer olasılık: " : "Also possible: ") + guideText(pick.alternative.name);
    section.append(alt);
  }

  const note = document.createElement("small");
  note.className = "room-guide-note";
  note.textContent = isTr
    ? "Bu bilgiler mekânın çinilerini genel olarak anlatır. Fotoğraftaki pano henüz tek tek kataloglanmadı."
    : "This describes the tiles of this space as a whole. The individual panel in your photo has not yet been catalogued on its own.";
  section.append(note);
  host.append(section);
}

function renderMatchResults(localPayload, matchPayload) {
  const host = $("#match-results");
  state.lastScan = { localPayload, matchPayload };
  clearBilingualText(host);
  host.innerHTML = "";
  host.hidden = false;

  const localResults = localPayload?.results || [];
  if (localResults.length) {
    const localSection = document.createElement("section");
    localSection.className = "local-observation";
    const title = document.createElement("strong");
    title.textContent = state.language === "tr" ? "FOTOĞRAFTAN İLK GÖRSEL OKUMA" : "FIRST VISUAL READING";
    const category = document.createElement("h3");
    category.textContent = textValue(localResults[0].title);
    const description = document.createElement("p");
    description.textContent = textValue(localResults[0].detail);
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

  const roomPick = pickRoomGuide(matchPayload.candidates);
  if (roomPick) renderRoomGuide(host, roomPick);

  const heading = document.createElement("strong");
  heading.className = "match-results-heading";
  heading.textContent = roomPick
    ? (state.language === "tr" ? "ARŞİVDEKİ BENZER FOTOĞRAFLAR" : "SIMILAR PHOTOGRAPHS IN THE ARCHIVE")
    : (state.language === "tr"
      ? "TOPKAPI ÖZEL ARŞİVİNDE EN YAKIN GÖRSEL KAYITLAR"
      : "CLOSEST VISUAL RECORDS IN THE PRIVATE TOPKAPI ARCHIVE");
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

    if (candidate.objectType === "tile-panel" && candidate.condition && state.language === "tr") {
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
  setText(button, "Examining tile…", "Çini inceleniyor…");
  state.lastScan = null;
  $("#match-results").hidden = false;
  setText($("#match-results"), "MobileCLIP is analysing the photograph on this device. The photograph itself is not uploaded.", "MobileCLIP fotoğrafı cihazda inceliyor. Fotoğrafın kendisi hiçbir yere gönderilmiyor.");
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
    setText($("#upload-feedback"), "Scan complete. The photograph stayed on-device; only numeric visual features were compared with the private archive.", "Tarama tamamlandı. Fotoğraf cihazda kaldı; yalnızca sayısal görsel özellikleri özel arşivle karşılaştırıldı.");
  } catch (error) {
    state.localAiState = "error";
    state.lastScan = null;
    setText($("#match-results"), "Tile analysis failed: " + error.message, "Çini analizi başarısız: " + error.message);
    $("#match-results").hidden = false;
  } finally {
    setText(button, "Identify this tile", "Çiniyi tanı");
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

async function loadRoomGuides() {
  try {
    const response = await fetch("./data/room-guides.json", { cache: "no-cache" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    state.roomGuides = (data.rooms || []).map((room) => ({
      ...room,
      patterns: (room.match || []).map((source) => new RegExp(source, "i"))
    }));
  } catch (error) {
    state.roomGuides = [];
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
  applyLanguage(savedLanguage() || "en");
  refreshVisualIndexStatus();
  loadRoomGuides();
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