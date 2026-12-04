const PAGE_SIZE = 24;
const $ = (selector) => document.querySelector(selector);
const ui = {
  count: $("#public-reference-count"),
  query: $("#public-reference-search"),
  source: $("#public-reference-source"),
  type: $("#public-reference-type"),
  summary: $("#public-reference-summary"),
  grid: $("#public-reference-grid"),
  page: $("#public-reference-page"),
  prev: $("#public-reference-prev"),
  next: $("#public-reference-next")
};
const state = { language: document.documentElement.lang === "tr" ? "tr" : "en", all: [], filtered: [], page: 0, sources: {} };

function t(en, tr) {
  return state.language === "tr" ? tr : en;
}
function sourceFor(code) {
  return state.sources[code] || null;
}
function referenceType(row) {
  return row[4] === "panel" ? "panel" : "source";
}
function labelFor(row) {
  return referenceType(row) === "panel"
    ? t("DOCUMENTED TILE PANEL", "BELGELENMİŞ ÇİNİ PANOSU")
    : t("SOURCE PHOTOGRAPH · RESEARCH REFERENCE", "KAYNAK FOTOĞRAFI · ARAŞTIRMA REFERANSI");
}
function titleFor(row) {
  return row[3] || t("Untitled reference", "Başlıksız referans");
}
function shortCode(code) {
  if (code === "P66") return "TPH-KAM-066";
  if (code === "P67") return "TPH-KAM-067";
  const source = code[0] === "D" ? "DUM-2015 · Fotoğraf " : "TOR-2019 · Görsel ";
  return source + code.slice(1).padStart(3, "0");
}
function sourceDetails(row) {
  const sourceKey = row[0][0] === "P" ? "D" : row[0][0];
  const source = sourceFor(sourceKey);
  return source || [];
}
function pageLabel(row) {
  const pdfPage = row[1];
  const printedPage = row[2];
  return t("PDF p. ", "PDF s. ") + pdfPage + " · " + t("printed p. ", "basılı s. ") + printedPage;
}
function createIllustrativeThumb(seed, alt) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 160 112");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", alt);
  const hash = Array.from(seed).reduce((n, c) => ((n * 31) + c.charCodeAt(0)) >>> 0, 7);
  const palettes = [
    ["#24466c", "#72b5b5", "#c59a59", "#f4eddf"],
    ["#345b76", "#8eb7a0", "#b96c55", "#f3ebdc"],
    ["#293f65", "#77a9a8", "#d3ad6b", "#f6f0e2"],
    ["#365a50", "#a3c6b6", "#bd745e", "#f5eddf"]
  ];
  const p = palettes[hash % palettes.length];
  const add = (tag, attrs = {}) => {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    svg.append(node);
  };
  add("rect", { x:0, y:0, width:160, height:112, rx:5, fill:p[3] });
  add("rect", { x:5, y:5, width:150, height:102, rx:3, fill:"none", stroke:p[0], "stroke-width":2 });
  add("rect", { x:11, y:11, width:138, height:8, fill:p[0] });
  add("rect", { x:11, y:93, width:138, height:8, fill:p[0] });
  for (let x=17; x<148; x+=16) {
    add("circle", { cx:x, cy:15, r:2, fill:p[2] });
    add("circle", { cx:x, cy:97, r:2, fill:p[2] });
  }
  const cx=80, cy=56, rotation=hash%45;
  add("circle", { cx, cy, r:25+(hash%5), fill:"none", stroke:p[0], "stroke-width":2 });
  add("circle", { cx, cy, r:18, fill:p[1], stroke:p[0], "stroke-width":1.4 });
  for(let i=0;i<8;i++){
    add("ellipse", { cx, cy:cy-16, rx:5, ry:12, fill:i%2?p[2]:p[1], stroke:p[0], "stroke-width":1, transform:"rotate("+(i*45+rotation)+" "+cx+" "+cy+")" });
  }
  add("circle", { cx, cy, r:6, fill:p[2], stroke:p[0], "stroke-width":1 });
  for (let i=0;i<4;i++) {
    const x=23+i*38;
    add("path", { d:"M "+x+" 79 q 8 -12 16 0 q -8 11 -16 0", fill:"none", stroke:p[0], "stroke-width":1.3 });
  }
  return svg;
}
function createCard(row) {
  const card = document.createElement("article");
  card.className = "public-reference-card";
  const code = row[0];
  const type = referenceType(row);
  const thumb = document.createElement("div");
  thumb.className = "public-reference-thumb";
  thumb.append(createIllustrativeThumb(code, titleFor(row) + " · " + t("illustrative motif", "temsili motif")));
  const marker = document.createElement("span");
  marker.className = "public-thumb-mark";
  marker.textContent = t("Illustrative", "Temsili");
  thumb.append(marker);

  const body = document.createElement("div");
  body.className = "public-reference-card-body";
  const kind = document.createElement("span");
  kind.className = "public-reference-kind";
  kind.textContent = labelFor(row);

  const title = document.createElement("h3");
  title.textContent = titleFor(row);

  const source = sourceDetails(row);
  const sourceLine = document.createElement("p");
  sourceLine.className = "public-reference-source";
  sourceLine.textContent = source.length
    ? source[1] + " · " + source[2] + " · " + source[3]
    : (code[0] === "P" ? "DUM-2015" : code[0]);

  const place = document.createElement("p");
  place.className = "public-reference-room";
  if (type === "panel") {
    place.textContent = [row[5], row[6], row[7]].filter(Boolean).join(" · ") +
      (row[8] ? " · " + row[8] : "");
  } else {
    place.textContent = t("Research caption from the source", "Kaynakta yer alan görsel açıklaması");
  }

  const pages = document.createElement("p");
  pages.className = "public-reference-page";
  pages.textContent = pageLabel(row);

  const codeLine = document.createElement("small");
  codeLine.className = "public-reference-id";
  codeLine.textContent = shortCode(code);

  const rights = document.createElement("small");
  rights.className = "public-reference-rights pending";
  rights.textContent = t(
    "Original photograph private · publication rights under review",
    "Asıl fotoğraf özel arşivde · yayın izni incelemede"
  );

  body.append(kind, title, sourceLine, place, pages, codeLine, rights);
  card.append(thumb, body);
  return card;
}
function populateSources() {
  const oldValue = ui.source.value;
  ui.source.replaceChildren(new Option(t("All sources", "Tüm kaynaklar"), ""));
  for (const key of ["D", "T"]) {
    const src = sourceFor(key);
    if (src) ui.source.add(new Option(src[0], key));
  }
  ui.source.value = oldValue;
}
function applyFilters() {
  const q = ui.query.value.trim().toLocaleLowerCase(state.language === "tr" ? "tr-TR" : "en-US");
  const source = ui.source.value;
  const type = ui.type.value;
  state.filtered = state.all.filter(row => {
    if (source && row[0][0] !== source) return false;
    if (type !== "all" && referenceType(row) !== type) return false;
    const src = sourceFor(row[0][0]) || [];
    const haystack = [row[0], row[1], row[2], ...row.slice(3), ...src].filter(Boolean)
      .join(" ").toLocaleLowerCase(state.language === "tr" ? "tr-TR" : "en-US");
    return !q || haystack.includes(q);
  });
  state.page = 0;
  renderPage();
}
function renderPage() {
  const totalPages = Math.max(1, Math.ceil(state.filtered.length / PAGE_SIZE));
  const start = state.page * PAGE_SIZE;
  const visible = state.filtered.slice(start, start + PAGE_SIZE);
  ui.grid.replaceChildren(...visible.map(createCard));
  ui.page.textContent = state.filtered.length ? (state.page + 1) + " / " + totalPages : "0 / 0";
  ui.prev.disabled = state.page <= 0;
  ui.next.disabled = state.page >= totalPages - 1;
  const panelCount = state.filtered.filter(row => referenceType(row) === "panel").length;
  const sourceCount = state.filtered.length - panelCount;
  ui.count.textContent = t(state.all.length + " references", state.all.length + " referans");
  ui.summary.textContent = t(
    state.filtered.length + " results · " + panelCount + " documented tile panels · " + sourceCount + " source photographs · showing " + (state.filtered.length ? (start + 1) + "–" + (start + visible.length) : "0"),
    state.filtered.length + " sonuç · " + panelCount + " belgelenmiş çini panosu · " + sourceCount + " kaynak fotoğrafı · gösterilen " + (state.filtered.length ? (start + 1) + "–" + (start + visible.length) : "0")
  );
}
async function init() {
  if (!ui.grid) return;
  try {
    const response = await fetch("./data/reference-index.json", { cache: "no-cache" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    if (!Array.isArray(data.records) || data.records.length !== Number(data.reference_count)) {
      throw new Error("Reference list count mismatch");
    }
    state.sources = data.sources || {};
    state.all = data.records;
    if (state.all.length !== 326) throw new Error("Expected 326 indexed references; loaded " + state.all.length);
    populateSources();
    applyFilters();
  } catch (error) {
    ui.count.textContent = t("Index unavailable", "Dizin yüklenemedi");
    ui.summary.textContent = t(
      "The reference index could not be loaded: " + error.message,
      "Referans dizini yüklenemedi: " + error.message
    );
  }
  ui.query.addEventListener("input", applyFilters);
  ui.source.addEventListener("change", applyFilters);
  ui.type.addEventListener("change", applyFilters);
  ui.prev.addEventListener("click", () => { if(state.page>0){state.page--;renderPage();} });
  ui.next.addEventListener("click", () => { if((state.page+1)*PAGE_SIZE<state.filtered.length){state.page++;renderPage();} });
  document.querySelectorAll(".lang").forEach(button => button.addEventListener("click", () => {
    state.language = button.dataset.lang;
    populateSources();
    applyFilters();
    document.querySelectorAll("#public-reference-type option[data-en]").forEach(option => {
      option.textContent = option.dataset[state.language];
    });
  }));
}
init();
