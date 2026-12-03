const $ = (selector) => document.querySelector(selector);
const state = { language: "en", records: [], rooms: [], stream: null, currentPhoto: null, activeRecord: null };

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
  $("#catalog-count").innerHTML = `${state.records.length} <small>${state.language === "tr" ? "kayıt indekslendi" : "records indexed"}</small>`;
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

function setPhotoPreview(src, label) {
  const preview = $("#preview");
  preview.src = src;
  preview.hidden = false;
  $("#camera").hidden = true;
  $("#aim").hidden = true;
  $("#camera-state").textContent = label;
  $("#upload-feedback").textContent = state.language === "tr"
    ? "Fotoğraf alındı. Görsel eşleştirme kütüphanesi henüz devreye alınmadı; bu aşamada eser tanımlaması yapılmıyor."
    : "Photo captured. The visual reference index is not connected yet, so this prototype does not claim an identification.";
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
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0);
  setPhotoPreview(canvas.toDataURL("image/jpeg", .9), state.language === "tr" ? "Fotoğraf çekildi" : "Photo captured");
}

function loadPhoto(file) {
  if (!file || !file.type.startsWith("image/")) return;
  if (state.currentPhoto) URL.revokeObjectURL(state.currentPhoto);
  state.currentPhoto = URL.createObjectURL(file);
  setPhotoPreview(state.currentPhoto, state.language === "tr" ? "Fotoğraf seçildi" : "Photo selected");
}

async function init() {
  document.querySelectorAll(".lang").forEach((button) => button.addEventListener("click", () => applyLanguage(button.dataset.lang)));
  $("#start-camera").addEventListener("click", startCamera);
  $("#take-photo").addEventListener("click", capturePhoto);
  $("#file-input").addEventListener("change", (event) => loadPhoto(event.target.files?.[0]));
  $("#catalog-search").addEventListener("input", renderCatalog);
  $("#room-filter").addEventListener("change", renderCatalog);
  window.addEventListener("pagehide", stopCamera);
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