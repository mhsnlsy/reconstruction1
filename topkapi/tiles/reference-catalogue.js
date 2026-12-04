const API_BASE = "https://topkapi-tile-api.muhsin-ulusoy.workers.dev";
const PAGE_SIZE = 24;
const $ = (selector) => document.querySelector(selector);
const state = { language: document.documentElement.lang === "tr" ? "tr" : "en", all: [], filtered: [], page: 0 };

const ui = {
  count: $("#public-reference-count"),
  query: $("#public-reference-search"),
  source: $("#public-reference-source"),
  room: $("#public-reference-room"),
  type: $("#public-reference-type"),
  summary: $("#public-reference-summary"),
  grid: $("#public-reference-grid"),
  page: $("#public-reference-page"),
  prev: $("#public-reference-prev"),
  next: $("#public-reference-next")
};

function t(en, tr) {
  return state.language === "tr" ? tr : en;
}
function valueFor(record, enKey, trKey) {
  return state.language === "tr" ? (record[trKey] || record[enKey] || "") : (record[enKey] || record[trKey] || "");
}
function setStatus(text) {
  ui.summary.textContent = text;
}
function assetTitle(asset) {
  const title = valueFor(asset, "title_en", "title_tr");
  if (title) return title;
  return t("Reference photograph", "Kaynak fotoğrafı") + " · " + asset.asset_id;
}
function assetKind(asset) {
  if (asset.record_id && asset.object_type === "tile-panel") {
    return t("Linked tile-panel reference", "Çini pano kaydına bağlı referans");
  }
  return t("Research image · not individually catalogued", "Araştırma görseli · tekil eser olarak kataloglanmadı");
}
function pageText(asset) {
  const items = [];
  if (asset.source_pdf_page) items.push(t("PDF p. ", "PDF s. ") + asset.source_pdf_page);
  if (asset.source_printed_page) items.push(t("printed p. ", "basılı s. ") + asset.source_printed_page);
  return items.join(" · ") || t("Page not recorded", "Sayfa bilgisi kaydedilmemiş");
}
function createIllustrativeThumb(asset) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 160 112");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", t("Original illustrative motif, not the source photograph", "Özgün temsili motif; kaynak fotoğrafı değildir"));
  const h = Array.from(asset.asset_id || "tile").reduce((n, c) => ((n * 31) + c.charCodeAt(0)) >>> 0, 7);
  const palettes = [
    ["#24466c", "#72b5b5", "#c59a59", "#f4eddf"],
    ["#345b76", "#8eb7a0", "#b96c55", "#f3ebdc"],
    ["#293f65", "#77a9a8", "#d3ad6b", "#f6f0e2"],
    ["#365a50", "#a3c6b6", "#bd745e", "#f5eddf"]
  ];
  const p = palettes[h % palettes.length];
  const add = (tag, attrs = {}) => {
    const n = document.createElementNS(NS, tag);
    for (const [key, val] of Object.entries(attrs)) n.setAttribute(key, String(val));
    svg.append(n);
    return n;
  };
  add("rect", { x:0, y:0, width:160, height:112, rx:5, fill:p[3] });
  add("rect", { x:5, y:5, width:150, height:102, rx:3, fill:"none", stroke:p[0], "stroke-width":2 });
  add("rect", { x:11, y:11, width:138, height:8, fill:p[0] });
  add("rect", { x:11, y:93, width:138, height:8, fill:p[0] });
  for (let x=17; x<148; x+=16) {
    add("circle", { cx:x, cy:15, r:2, fill:p[2] });
    add("circle", { cx:x, cy:97, r:2, fill:p[2] });
  }
  const cx=80, cy=56, rot=h%45;
  add("circle", { cx, cy, r:25+(h%5), fill:"none", stroke:p[0], "stroke-width":2 });
  add("circle", { cx, cy, r:18, fill:p[1], stroke:p[0], "stroke-width":1.4 });
  for(let i=0;i<8;i++){
    add("ellipse", { cx, cy:cy-16, rx:5, ry:12, fill:i%2?p[2]:p[1], stroke:p[0], "stroke-width":1, transform:"rotate("+(i*45+rot)+" "+cx+" "+cy+")" });
  }
  add("circle", { cx, cy, r:6, fill:p[2], stroke:p[0], "stroke-width":1 });
  for (let i=0;i<4;i++) {
    const x=23+i*38;
    add("path", { d:"M "+x+" 79 q 8 -12 16 0 q -8 11 -16 0", fill:"none", stroke:p[0], "stroke-width":1.3 });
  }
  return svg;
}
function createCard(asset) {
  const card = document.createElement("article");
  card.className = "public-reference-card";
  const thumb = document.createElement("div");
  thumb.className = "public-reference-thumb";
  if (asset.thumbnail_public) {
    const image = document.createElement("img");
    image.loading = "lazy";
    image.alt = assetTitle(asset);
    image.src = API_BASE + "/api/public/reference-thumbnail?asset_id=" + encodeURIComponent(asset.asset_id);
    image.addEventListener("error", () => {
      image.remove();
      thumb.append(createIllustrativeThumb(asset));
      const mark = document.createElement("span");
      mark.className = "public-thumb-mark";
      mark.textContent = t("Illustrative", "Temsili");
      thumb.append(mark);
    }, { once: true });
    thumb.append(image);
  } else {
    thumb.append(createIllustrativeThumb(asset));
    const mark = document.createElement("span");
    mark.className = "public-thumb-mark";
    mark.textContent = t("Illustrative", "Temsili");
    thumb.append(mark);
  }
  const body = document.createElement("div");
  body.className = "public-reference-card-body";

  const kind = document.createElement("span");
  kind.className = "public-reference-kind";
  kind.textContent = assetKind(asset);

  const title = document.createElement("h3");
  title.textContent = assetTitle(asset);

  const source = document.createElement("p");
  source.className = "public-reference-source";
  source.textContent = [asset.source_author, asset.source_title, asset.source_year].filter(Boolean).join(" · ") || (asset.source_id || t("Source not recorded", "Kaynak kaydedilmemiş"));

  const room = document.createElement("p");
  room.className = "public-reference-room";
  room.textContent = asset.room_name_tr || asset.room_name_en
    ? valueFor(asset, "room_name_en", "room_name_tr") + (asset.location_detail_tr || asset.location_detail_en ? " · " + valueFor(asset, "location_detail_en", "location_detail_tr") : "")
    : t("No documented room link", "Belgelenmiş mekân bağlantısı yok");

  const page = document.createElement("p");
  page.className = "public-reference-page";
  page.textContent = pageText(asset);

  const id = document.createElement("small");
  id.className = "public-reference-id";
  id.textContent = [asset.source_id, asset.asset_id].filter(Boolean).join(" · ");

  const rights = document.createElement("small");
  rights.className = asset.thumbnail_public ? "public-reference-rights cleared" : "public-reference-rights pending";
  rights.textContent = asset.thumbnail_public
    ? t("Source image cleared for public preview", "Kaynak görselin ziyaretçi önizlemesi onaylı")
    : t("Source image remains private pending rights review", "Kaynak görsel, izin incelemesi sürerken özel arşivde");

  body.append(kind, title, source, room, page, id, rights);
  card.append(thumb, body);
  return card;
}
function populateFilters() {
  const sources = [...new Set(state.all.map(a => a.source_id).filter(Boolean))].sort();
  const rooms = [...new Map(state.all.filter(a => a.room_id).map(a => [a.room_id, valueFor(a, "room_name_en", "room_name_tr") || a.room_id])).entries()].sort((a,b) => a[1].localeCompare(b[1]));
  ui.source.replaceChildren(new Option(t("All sources", "Tüm kaynaklar"), ""));
  sources.forEach(id => ui.source.add(new Option(id, id)));
  ui.room.replaceChildren(new Option(t("All documented rooms", "Tüm belgelenmiş mekânlar"), ""));
  rooms.forEach(([id,name]) => ui.room.add(new Option(name, id)));
}
function applyFilters() {
  const q = ui.query.value.trim().toLocaleLowerCase(state.language === "tr" ? "tr-TR" : "en-US");
  const source = ui.source.value;
  const room = ui.room.value;
  const type = ui.type.value;
  state.filtered = state.all.filter(asset => {
    if (source && asset.source_id !== source) return false;
    if (room && asset.room_id !== room) return false;
    if (type === "linked" && !asset.record_id) return false;
    if (type === "unlinked" && asset.record_id) return false;
    const hay = [
      asset.asset_id, asset.record_id, asset.source_id, asset.source_author,
      asset.source_title, asset.source_year, asset.title_tr, asset.title_en,
      asset.room_id, asset.room_name_tr, asset.room_name_en,
      asset.location_detail_tr, asset.location_detail_en,
      asset.source_pdf_page, asset.source_printed_page
    ].filter(Boolean).join(" ").toLocaleLowerCase(state.language === "tr" ? "tr-TR" : "en-US");
    return !q || hay.includes(q);
  });
  state.page = 0;
  renderPage();
}
function renderPage() {
  const totalPages = Math.max(1, Math.ceil(state.filtered.length / PAGE_SIZE));
  const start = state.page * PAGE_SIZE;
  const rows = state.filtered.slice(start, start + PAGE_SIZE);
  ui.grid.replaceChildren(...rows.map(createCard));
  ui.page.textContent = state.filtered.length ? (state.page + 1) + " / " + totalPages : "0 / 0";
  ui.prev.disabled = state.page <= 0;
  ui.next.disabled = state.page >= totalPages - 1;
  const approved = state.filtered.filter(x => x.thumbnail_public).length;
  ui.count.textContent = t(state.all.length + " references", state.all.length + " referans");
  setStatus(t(
    state.filtered.length + " matching references · " + approved + " cleared previews in this filtered result",
    state.filtered.length + " eşleşen referans · bu filtrede " + approved + " görsel yayın izni onaylı"
  ));
}
async function init() {
  if (!ui.grid) return;
  try {
    const response = await fetch(API_BASE + "/api/public/reference-index", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !data.ok || !Array.isArray(data.assets)) {
      throw new Error(data.detail || data.error || ("HTTP " + response.status));
    }
    state.all = data.assets;
    if (Number(data.count) !== state.all.length) throw new Error("Reference count does not match the returned records.");
    populateFilters();
    applyFilters();
  } catch (error) {
    ui.count.textContent = t("Index unavailable", "Dizin kullanılamıyor");
    setStatus(t(
      "The public reference index is not connected yet (" + error.message + "). The Worker endpoint must be deployed before this section can load.",
      "Herkese açık referans dizini henüz bağlanmadı (" + error.message + "). Bu bölümün yüklenmesi için Worker uç noktasının dağıtılması gerekiyor."
    ));
  }
  ui.query.addEventListener("input", applyFilters);
  ui.source.addEventListener("change", applyFilters);
  ui.room.addEventListener("change", applyFilters);
  ui.type.addEventListener("change", applyFilters);
  ui.prev.addEventListener("click", () => { if(state.page>0){state.page--;renderPage();} });
  ui.next.addEventListener("click", () => { if((state.page+1)*PAGE_SIZE<state.filtered.length){state.page++;renderPage();} });
  document.querySelectorAll(".lang").forEach(button => button.addEventListener("click", () => {
    state.language = button.dataset.lang;
    populateFilters();
    applyFilters();
  }));
}
init();
