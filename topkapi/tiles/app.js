import { analyzeTileLocally } from "./local-ai.js?v=20261204-bilingual-1";

const API_BASE = "https://topkapi-tile-api.muhsin-ulusoy.workers.dev";
const $ = (selector) => document.querySelector(selector);
const state = { language: "en", records: [], rooms: [], roomGuides: [], stream: null, currentPhoto: null, currentPhotoData: null, activeRecord: null, activeRoomGuide: null, activeReference: null, referenceIndex: [], referenceSources: {}, localAiState: "idle", localDevice: null, visualIndexReady: false, visualReferenceCount: 0 };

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
  renderApiStatus();
}

function textFor(value) {
  if (typeof value === "string") return value;
  return value?.[state.language] || value?.en || value?.tr || (state.language === "tr" ? "Henüz belgelenmedi" : "Not yet documented");
}

function fillRoomFilter() {
  const select = $("#room-filter");
  if (!select) return;
  const previous = select.value;
  const allLabel = state.language === "tr" ? "Tüm kaynaklar" : "All sources";
  select.innerHTML = "";
  const all = document.createElement("option");
  all.value = "";
  all.textContent = allLabel;
  select.append(all);
  const order = ["D", "T"];
  for (const key of order) {
    const source = state.referenceSources?.[key];
    if (!source) continue;
    const option = document.createElement("option");
    option.value = key;
    option.textContent = source[0] + " · " + source[2];
    select.append(option);
  }
  select.value = previous;
  if (![...select.options].some((option) => option.value === previous)) select.value = "";
}

const THUMB_SVG_NS = "http://www.w3.org/2000/svg";

function createCatalogueThumbnail(id, title, type = "room") {
  const figure = document.createElement("figure");
  figure.className = "catalogue-thumb";
  figure.setAttribute("aria-label", "Özgün temsili çini çizimi");
  const svg = document.createElementNS(THUMB_SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 120 96");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", textFor(title) + " için temsili motif çizimi; tarihî eser fotoğrafı değildir.");
  svg.setAttribute("focusable", "false");

  const add = (tag, attrs = {}, parent = svg) => {
    const node = document.createElementNS(THUMB_SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    parent.append(node);
    return node;
  };
  const blue = "#254878";
  const turquoise = "#64aeb0";
  const green = "#648768";
  const ochre = "#c49a55";
  const red = "#b85f4d";
  const ivory = "#f5efdf";
  const ink = "#344c63";

  add("rect", { x: 0, y: 0, width: 120, height: 96, rx: 5, fill: ivory });
  add("rect", { x: 4, y: 4, width: 112, height: 88, rx: 3, fill: "none", stroke: blue, "stroke-width": 1.2 });
  add("rect", { x: 8, y: 8, width: 104, height: 6, fill: blue });
  add("rect", { x: 8, y: 82, width: 104, height: 6, fill: blue });
  for (let x = 13; x < 110; x += 12) {
    add("circle", { cx: x, cy: 11, r: 1.4, fill: ochre });
    add("circle", { cx: x, cy: 85, r: 1.4, fill: ochre });
  }
  const flower = (cx, cy, radius, color = turquoise) => {
    for (let n = 0; n < 8; n++) {
      add("ellipse", {
        cx, cy: cy - radius * 0.58, rx: radius * 0.27, ry: radius * 0.62,
        fill: color, stroke: blue, "stroke-width": 0.8,
        transform: "rotate(" + (n * 45) + " " + cx + " " + cy + ")"
      });
    }
    add("circle", { cx, cy, r: radius * 0.24, fill: ochre, stroke: blue, "stroke-width": 0.8 });
  };
  const leaf = (x, y, angle, color = green) => add("path", {
    d: "M " + x + " " + y + " q 10 -12 16 -2 q -8 9 -16 2",
    fill: color, stroke: blue, "stroke-width": 0.8,
    transform: "rotate(" + angle + " " + x + " " + y + ")"
  });
  const arch = (x, y, w, h, fill = "#d7e5df") => {
    add("path", {
      d: "M " + x + " " + (y + h) + " V " + (y + h * 0.42) +
        " Q " + (x + w / 2) + " " + (y - h * 0.25) + " " + (x + w) + " " + (y + h * 0.42) +
        " V " + (y + h) + " Z",
      fill, stroke: blue, "stroke-width": 1.6
    });
  };
  const fountain = (cx, y) => {
    add("path", { d: "M " + (cx - 18) + " " + (y + 24) + " Q " + cx + " " + (y + 30) + " " + (cx + 18) + " " + (y + 24) + " L " + (cx + 14) + " " + (y + 31) + " H " + (cx - 14) + " Z", fill: turquoise, stroke: blue, "stroke-width": 1.5 });
    add("path", { d: "M " + (cx - 12) + " " + (y + 14) + " Q " + cx + " " + (y + 18) + " " + (cx + 12) + " " + (y + 14) + " L " + (cx + 9) + " " + (y + 22) + " H " + (cx - 9) + " Z", fill: "#e6d5ae", stroke: blue, "stroke-width": 1.3 });
    add("path", { d: "M " + cx + " " + (y + 14) + " V " + (y + 4) + " M " + (cx - 4) + " " + (y + 5) + " Q " + cx + " " + (y - 1) + " " + (cx + 4) + " " + (y + 5), fill: "none", stroke: turquoise, "stroke-width": 1.8, "stroke-linecap": "round" });
  };

  if (id === "TPH-KAM-066") {
    // Original schematic interpretation of the recorded mosque, minarets and palm.
    add("path", { d: "M 15 72 Q 60 64 105 72 L 105 79 H 15 Z", fill: "#d5dfd2", stroke: green, "stroke-width": 1 });
    add("rect", { x: 43, y: 48, width: 43, height: 25, fill: "#d6e5df", stroke: blue, "stroke-width": 1.5 });
    add("path", { d: "M 42 49 Q 64 20 87 49 Z", fill: turquoise, stroke: blue, "stroke-width": 1.7 });
    add("path", { d: "M 57 49 Q 64 39 71 49", fill: "none", stroke: ivory, "stroke-width": 1.2 });
    for (const x of [34, 91]) {
      add("rect", { x, y: 36, width: 5, height: 37, fill: ivory, stroke: blue, "stroke-width": 1.2 });
      add("path", { d: "M " + (x - 2) + " 37 L " + (x + 2.5) + " 23 L " + (x + 7) + " 37 Z", fill: ochre, stroke: blue, "stroke-width": 1 });
      add("path", { d: "M " + (x - 1) + " 45 H " + (x + 6), stroke: blue, "stroke-width": 1 });
    }
    add("path", { d: "M 21 73 Q 21 57 24 43 M 24 49 Q 12 39 12 31 Q 24 34 26 45 M 24 46 Q 35 34 38 29 Q 36 42 26 50", fill: "none", stroke: green, "stroke-width": 2, "stroke-linecap": "round" });
    add("path", { d: "M 48 61 Q 54 54 60 61 M 69 61 Q 75 54 81 61", fill: "none", stroke: blue, "stroke-width": 1 });
    flower(64, 72, 4, red);
  } else if (id === "TPH-KAM-067") {
    // Original schematic interpretation of Arafat, the mosque and tents.
    add("path", { d: "M 12 62 L 32 39 L 45 48 L 67 25 L 88 49 L 107 37 L 110 76 H 12 Z", fill: "#c9dcd5", stroke: green, "stroke-width": 1.5 });
    add("path", { d: "M 12 67 Q 62 61 108 68 V 78 H 12 Z", fill: "#eadfbe", stroke: ochre, "stroke-width": 1 });
    add("path", { d: "M 44 63 L 54 46 L 64 63 Z M 63 64 L 74 45 L 85 64 Z M 22 67 L 31 52 L 40 67 Z", fill: ivory, stroke: blue, "stroke-width": 1.2 });
    add("path", { d: "M 49 48 Q 56 36 63 48 Z", fill: turquoise, stroke: blue, "stroke-width": 1.2 });
    add("rect", { x: 52, y: 48, width: 14, height: 14, fill: "#dce6dc", stroke: blue, "stroke-width": 1 });
    add("path", { d: "M 52 49 Q 59 40 66 49", fill: "none", stroke: blue, "stroke-width": 1.4 });
    flower(94, 66, 5, red);
  } else if (id === "ahmed-i-has-odasi") {
    arch(29, 22, 62, 49, "#d9e8e0");
    add("path", { d: "M 29 43 Q 60 4 91 43", fill: "none", stroke: ochre, "stroke-width": 2 });
    flower(60, 52, 12, turquoise);
    flower(38, 66, 5, red); flower(82, 66, 5, red);
    leaf(33, 40, -20); leaf(87, 40, 200);
  } else if (id === "murad-iii-has-odasi") {
    arch(25, 22, 70, 50, "#d5e4df");
    fountain(60, 42);
    flower(29, 52, 6, red); flower(91, 52, 6, red);
    add("path", { d: "M 20 33 Q 33 18 45 33 M 75 33 Q 87 18 100 33", fill: "none", stroke: green, "stroke-width": 1.8 });
  } else if (id === "saltanat-kapisi") {
    arch(34, 18, 52, 58, "#c9dedb");
    add("path", { d: "M 42 76 V 53 Q 60 22 78 53 V 76", fill: "none", stroke: ochre, "stroke-width": 2.2 });
    flower(60, 47, 7, red);
    for (const x of [23, 97]) { leaf(x, 50, x < 60 ? -20 : 200); flower(x, 68, 4, turquoise); }
  } else if (id === "sadirvanli-sofa") {
    arch(30, 23, 60, 48, "#dce7dc");
    fountain(60, 43);
    flower(34, 63, 5, red); flower(86, 63, 5, red);
  } else if (id === "kadin-efendiler") {
    for (const x of [31, 60, 89]) {
      add("path", { d: "M " + x + " 25 Q " + (x + 11) + " 41 " + x + " 68 Q " + (x - 11) + " 41 " + x + " 25 Z", fill: "#dbe8dd", stroke: blue, "stroke-width": 1 });
      flower(x, 46, 8, x === 60 ? red : turquoise);
    }
    leaf(25, 68, 10); leaf(95, 68, 190);
  } else if (id === "valide-sultan-dairesi") {
    for (const x of [32, 61, 90]) {
      arch(x - 10, 25, 20, 47, "#d8e5df");
      flower(x, 53, 5, x === 61 ? red : turquoise);
    }
    add("path", { d: "M 22 75 H 98 M 18 20 H 102", stroke: ochre, "stroke-width": 1.5 });
  } else if (id === "valide-tasligi") {
    for (const x of [20, 48, 76]) {
      arch(x, 31, 24, 42, "#d5e4df");
      add("rect", { x: x + 2, y: 50, width: 20, height: 22, fill: "none", stroke: blue, "stroke-width": 1 });
    }
    add("path", { d: "M 17 74 H 103", stroke: ochre, "stroke-width": 2 });
    flower(60, 50, 5, red);
  } else if (id === "cesmeli-sofa") {
    arch(27, 21, 66, 52, "#d6e6df");
    fountain(60, 40);
    add("path", { d: "M 17 35 Q 28 22 38 35 M 82 35 Q 92 22 103 35", fill: "none", stroke: green, "stroke-width": 1.8 });
    flower(26, 63, 4, red); flower(94, 63, 4, red);
  } else if (id === "veliaht-dairesi") {
    arch(19, 29, 38, 43, "#d9e7df");
    arch(63, 29, 38, 43, "#d9e7df");
    flower(38, 55, 6, red); flower(82, 55, 6, turquoise);
    add("path", { d: "M 18 27 Q 38 7 58 27 M 62 27 Q 82 7 102 27", fill: "none", stroke: ochre, "stroke-width": 2 });
  } else {
    // Fallback: an original floral medallion.
    arch(28, 22, 64, 50, "#dce8df");
    flower(60, 50, 13, turquoise);
    flower(34, 66, 5, red); flower(86, 66, 5, red);
  }

  const caption = document.createElement("figcaption");
  caption.textContent = state.language === "tr" ? "Temsili çizim" : "Illustrative motif";
  figure.append(svg, caption);
  return figure;
}

function renderCatalog() {
  if (state.referenceIndex?.length) {
    renderReferenceCatalogue();
    return;
  }

  const query = ($("#catalog-search")?.value || "").trim().toLocaleLowerCase("tr-TR");
  const room = $("#room-filter")?.value || "";
  const matches = (values) => values.join(" ").toLocaleLowerCase("tr-TR").includes(query);
  const panels = state.records.filter((record) => {
    const haystack = [record.id, textFor(record.title), textFor(record.location?.room?.name), textFor(record.location?.detail), record.period?.display_tr || record.period?.display, textFor(record.technique?.label), ...(record.motifs || []).map(textFor), ...(record.subjects || []).map(textFor)];
    return (!query || matches(haystack)) && (!room || record.location?.room?.name?.en === room || record.location?.room?.name?.tr === room);
  });
  const guides = state.roomGuides.filter((guide) => {
    const haystack = [textFor(guide.name), textFor(guide.summary), textFor(guide.period), textFor(guide.technique), ...(guide.motifs?.tr || []), ...(guide.motifs?.en || [])];
    return (!query || matches(haystack)) && (!room || guide.id === room);
  });
  $("#catalog-count").innerHTML = "<strong>" + state.records.length + "</strong> <small>" + (state.language === "tr" ? "tekil pano" : "individual panels") + " · <strong>" + state.roomGuides.length + "</strong> " + (state.language === "tr" ? "mekân rehberi" : "room guides") + "</small>";
  const panelGrid = $("#panel-grid"), guideGrid = $("#room-guide-grid");
  panelGrid.innerHTML = ""; guideGrid.innerHTML = "";
  $("#panel-count").textContent = panels.length;
  $("#guide-count").textContent = guides.length;
  const empty = (host, message) => { const node = document.createElement("div"); node.className = "no-results"; node.textContent = message; host.append(node); };
  if (!panels.length) empty(panelGrid, state.language === "tr" ? "Bu aramayla eşleşen tekil pano kaydı yok." : "No individually catalogued panels match this search.");
  if (!guides.length) empty(guideGrid, state.language === "tr" ? "Bu aramayla eşleşen mekân rehberi yok." : "No room guides match this search.");
  for (const record of panels) {
    const card = document.createElement("article");
    card.className = "tile-record catalogue-row" + (state.activeRecord?.id === record.id ? " active" : "");
    card.setAttribute("aria-label", textFor(record.title));
    card.dataset.recordId = record.id;
    const body = document.createElement("div"); body.className = "record-body catalogue-card-layout";
    const thumb = createCatalogueThumbnail(record.id, record.title, "panel");
    const content = document.createElement("div"); content.className = "catalogue-card-content";
    const top = document.createElement("div"); top.className = "catalogue-row-top";
    const id = document.createElement("span"); id.className = "record-number"; id.textContent = record.id;
    const tag = document.createElement("span"); tag.className = "catalogue-tag"; tag.textContent = state.language === "tr" ? "TEKİL ÇİNİ PANOSU" : "INDIVIDUAL TILE PANEL";
    top.append(id, tag);
    const title = document.createElement("h3"); title.textContent = textFor(record.title);
    const meta = document.createElement("p"); meta.textContent = textFor(record.location?.room?.name) + " · " + textFor(record.location?.detail) + " · " + textFor(record.period?.label || record.period?.display);
    const summary = document.createElement("p"); summary.className = "catalogue-summary";
    const teaser = textFor(record.description);
    summary.textContent = teaser.length > 175 ? teaser.slice(0, 172).trimEnd() + "…" : teaser;
    const action = document.createElement("span"); action.className = "catalogue-open";
    const expanded = state.activeRecord?.id === record.id;
    action.dataset.expandLabel = state.language === "tr" ? "Ayrıntıları gör ↓" : "View details ↓";
    action.dataset.collapseLabel = state.language === "tr" ? "Ayrıntıları giz ↑" : "Hide details ↑";
    action.textContent = expanded ? action.dataset.collapseLabel : action.dataset.expandLabel;
    content.append(top, title, meta, summary, action); body.append(thumb, content); card.append(body);
    card.setAttribute("aria-expanded", String(expanded));
    if (expanded) appendPanelDetails(card, record);
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.addEventListener("click", (event) => {
      if (event.target.closest(".catalogue-expanded")) return;
      const isOpen = card.getAttribute("aria-expanded") === "true";
      closeOtherCatalogueCards(card);
      if (isOpen) {
        setCatalogueCardExpanded(card, false);
        state.activeRecord = null;
        state.activeRoomGuide = null;
      } else {
        state.activeRecord = record;
        state.activeRoomGuide = null;
        setCatalogueCardExpanded(card, true);
        appendPanelDetails(card, record);
      }
    });
    card.addEventListener("keydown", (event) => {
      if (event.target !== card) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        card.click();
      }
    });
    panelGrid.append(card);
  }
  for (const guide of guides) {
    const card = document.createElement("article");
    card.className = "tile-record catalogue-row room-catalogue-row" + (state.activeRoomGuide?.id === guide.id ? " active" : "");
    card.setAttribute("aria-label", textFor(guide.name));
    card.dataset.guideId = guide.id;
    const body = document.createElement("div"); body.className = "record-body catalogue-card-layout";
    const thumb = createCatalogueThumbnail(guide.id, guide.name, "room");
    const content = document.createElement("div"); content.className = "catalogue-card-content";
    const top = document.createElement("div"); top.className = "catalogue-row-top";
    const tag = document.createElement("span"); tag.className = "catalogue-tag room-tag";
    tag.textContent = state.language === "tr" ? "MEKÂN ÇİNİ REHBERİ · TEKİL PANO TEŞHİSİ DEĞİL" : "ROOM TILE GUIDE · NOT AN INDIVIDUAL PANEL ID";
    top.append(tag);
    const title = document.createElement("h3"); title.textContent = textFor(guide.name);
    const meta = document.createElement("p"); meta.textContent = textFor(guide.period) + " · " + textFor(guide.technique);
    const summary = document.createElement("p"); summary.className = "catalogue-summary"; summary.textContent = textFor(guide.summary);
    const motifs = document.createElement("p"); motifs.className = "catalogue-motifs";
    motifs.textContent = (state.language === "tr" ? "Motifler: " : "Motifs: ") + (guide.motifs?.[state.language] || guide.motifs?.en || []).join(" · ");
    const action = document.createElement("span"); action.className = "catalogue-open";
    const expanded = state.activeRoomGuide?.id === guide.id;
    action.dataset.expandLabel = state.language === "tr" ? "Mekân ayrıntılarını gör ↓" : "View room details ↓";
    action.dataset.collapseLabel = state.language === "tr" ? "Ayrıntıları giz ↑" : "Hide details ↑";
    action.textContent = expanded ? action.dataset.collapseLabel : action.dataset.expandLabel;
    content.append(top, title, meta, summary, motifs, action); body.append(thumb, content); card.append(body);
    card.setAttribute("aria-expanded", String(expanded));
    if (expanded) appendRoomDetails(card, guide);
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.addEventListener("click", (event) => {
      if (event.target.closest(".catalogue-expanded")) return;
      const isOpen = card.getAttribute("aria-expanded") === "true";
      closeOtherCatalogueCards(card);
      if (isOpen) {
        setCatalogueCardExpanded(card, false);
        state.activeRoomGuide = null;
        state.activeRecord = null;
      } else {
        state.activeRoomGuide = guide;
        state.activeRecord = null;
        setCatalogueCardExpanded(card, true);
        appendRoomDetails(card, guide);
      }
    });
    card.addEventListener("keydown", (event) => {
      if (event.target !== card) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        card.click();
      }
    });
    guideGrid.append(card);
  }
}

function referenceType(row) {
  return row[4] === "panel" ? "panel" : "source";
}

function referenceSourceKey(row) {
  return row[0]?.[0] === "P" ? "D" : row[0]?.[0];
}

function referenceDisplayId(row) {
  if (row[0] === "P66") return "TPH-KAM-066";
  if (row[0] === "P67") return "TPH-KAM-067";
  const source = referenceSourceKey(row);
  const number = String(row[0].slice(1)).padStart(3, "0");
  return source === "D" ? "DUM-2015 · " + (state.language === "tr" ? "Fotoğraf " : "Photo ") + number
    : "TOR-2019 · " + (state.language === "tr" ? "Görsel " : "Image ") + number;
}

function createReferenceThumbnail(row) {
  const figure = document.createElement("figure");
  figure.className = "catalogue-thumb";
  const svg = document.createElementNS(THUMB_SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 120 96");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", state.language === "tr" ? "Özgün temsili çini motifi" : "Original illustrative tile motif");
  const seed = String(row[0] || "reference");
  const hash = Array.from(seed).reduce((n, c) => ((n * 31) + c.charCodeAt(0)) >>> 0, 7);
  const palettes = [
    ["#254878", "#64aeb0", "#648768", "#c49a55", "#b85f4d", "#f5efdf"],
    ["#35516f", "#7bb2a8", "#78936f", "#d0a35f", "#ad6655", "#f3eddf"],
    ["#263f66", "#82b8b4", "#587d70", "#d3aa68", "#b9654e", "#f7f0e1"],
    ["#31536c", "#72a9a0", "#728a65", "#c79a58", "#a85c4d", "#f4edde"]
  ];
  const p = palettes[hash % palettes.length];
  const add = (tag, attrs = {}) => {
    const node = document.createElementNS(THUMB_SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    svg.append(node);
    return node;
  };
  add("rect",{x:0,y:0,width:120,height:96,rx:5,fill:p[5]});
  add("rect",{x:4,y:4,width:112,height:88,rx:3,fill:"none",stroke:p[0],"stroke-width":1.4});
  add("rect",{x:8,y:8,width:104,height:5,fill:p[0]});
  add("rect",{x:8,y:83,width:104,height:5,fill:p[0]});
  const cx=60, cy=47, petals=6+(hash%4), rotation=hash%45, radius=15+(hash%5);
  add("circle",{cx,cy,r:radius+7,fill:"none",stroke:p[0],"stroke-width":1.2});
  for(let i=0;i<petals;i++){
    add("ellipse",{cx,cy:cy-radius*.55,rx:radius*.25,ry:radius*.62,fill:i%2?p[1]:p[2],stroke:p[0],"stroke-width":.8,transform:"rotate("+(i*360/petals+rotation)+" "+cx+" "+cy+")"});
  }
  add("circle",{cx,cy,r:radius*.25,fill:p[3],stroke:p[0],"stroke-width":.9});
  for(let i=0;i<4;i++){
    const x=16+i*29;
    add("path",{d:"M "+x+" 72 q 7 -13 14 0 q -7 9 -14 0",fill:"none",stroke:p[0],"stroke-width":1.2});
  }
  const caption=document.createElement("figcaption");
  caption.textContent=state.language==="tr"?"Temsili motif":"Illustrative motif";
  figure.append(svg,caption);
  return figure;
}

function appendReferenceDetails(card, row) {
  const details = document.createElement("div");
  details.className = "catalogue-expanded";
  details.id = "reference-details-" + row[0];

  const description = document.createElement("p");
  description.className = "expanded-description";
  description.textContent = row[3] || (state.language === "tr" ? "Kaynak açıklaması bulunmuyor." : "No source caption is available.");
  details.append(description);

  const facts = document.createElement("div");
  facts.className = "facts expanded-facts";
  const source = state.referenceSources[referenceSourceKey(row)] || [];
  appendDetailFact(facts, state.language === "tr" ? "Kaynak" : "Source",
    source.length ? source[1] + " · " + source[3] + " · " + source[2] : referenceSourceKey(row));
  appendDetailFact(facts, state.language === "tr" ? "PDF sayfası" : "PDF page", String(row[1] ?? ""));
  appendDetailFact(facts, state.language === "tr" ? "Basılı sayfa" : "Printed page", String(row[2] ?? ""));
  appendDetailFact(facts, state.language === "tr" ? "Kaynak görsel kodu" : "Source image reference", referenceDisplayId(row));
  if (referenceType(row) === "panel") {
    appendDetailFact(facts, state.language === "tr" ? "Mekân" : "Location", [row[5],row[6]].filter(Boolean).join(" · "));
    appendDetailFact(facts, state.language === "tr" ? "Kaynakta belirtilen dönem" : "Period stated in source", row[7] || "");
    const recordId = row[0] === "P66" ? "TPH-KAM-066" : "TPH-KAM-067";
    const documented = state.records.find((record) => record.id === recordId);
    if (documented) {
      appendDetailFact(facts, state.language === "tr" ? "Teknik" : "Technique", textFor(documented.technique?.label));
      appendDetailFact(facts, state.language === "tr" ? "Ölçüler" : "Dimensions",
        documented.dimensions_cm ? documented.dimensions_cm.width + " × " + documented.dimensions_cm.height + " cm" : "");
      appendDetailFact(facts, state.language === "tr" ? "Üretim yeri atfı" : "Production attribution",
        valueOrPending(documented.production_place), true);
      appendDetailFact(facts, state.language === "tr" ? "Renkler" : "Colours",
        (documented.colour_palette || []).map(textFor).join(", "), true);
      appendDetailFact(facts, state.language === "tr" ? "Korunma durumu" : "Condition",
        textFor(documented.condition?.summary), true);
      const description = document.createElement("p");
      description.className = "expanded-description";
      description.textContent = textFor(documented.description);
      details.append(description);
    }
  } else {
    appendDetailFact(facts, state.language === "tr" ? "Kayıt durumu" : "Record status",
      state.language === "tr"
        ? "Kaynak görseli kayıtlı; tekil eser kimliği ve tarihlendirme henüz ayrıca doğrulanmadı."
        : "Source image indexed; an individual object identity and date have not yet been independently verified.", true);
  }
  details.append(facts);

  const note = document.createElement("p");
  note.className = "room-guide-note";
  note.textContent = state.language === "tr"
    ? "Görsel önizleme temsilidir; kaynak fotoğrafı yayın izni incelemesi nedeniyle herkese açık gösterilmez. Açıklama ve sayfa bilgisi kaynak dizininden aktarılmıştır."
    : "The thumbnail is illustrative. The source photograph is not shown publicly while publication rights are under review. Caption and page details are transcribed from the source index.";
  details.append(note);
  card.append(details);
}

function renderReferenceCatalogue() {
  const query = ($("#catalog-search")?.value || "").trim().toLocaleLowerCase(state.language === "tr" ? "tr-TR" : "en-US");
  const sourceFilter = $("#room-filter")?.value || "";
  const panelGrid = $("#panel-grid");
  const guideGrid = $("#room-guide-grid");
  const panelSubhead = document.querySelector(".catalog-section .catalog-subhead:not(.room-guides-subhead)");
  const guidesSubhead = document.querySelector(".room-guides-subhead");

  const filtered = state.referenceIndex.filter((row) => {
    if (sourceFilter && referenceSourceKey(row) !== sourceFilter) return false;
    const source = state.referenceSources[referenceSourceKey(row)] || [];
    const haystack = [row[0], row[1], row[2], ...row.slice(3), ...source]
      .filter((value) => value !== null && value !== undefined)
      .join(" ").toLocaleLowerCase(state.language === "tr" ? "tr-TR" : "en-US");
    return !query || haystack.includes(query);
  });

  const documentedPanels = filtered.filter((row) => referenceType(row) === "panel").length;
  const sourceImages = filtered.length - documentedPanels;
  $("#catalog-count").innerHTML = "<strong>" + state.referenceIndex.length + "</strong> <small>" +
    (state.language === "tr" ? "görsel referans · 324 kaynak görseli + 2 belgelenmiş pano" : "visual references · 324 source images + 2 documented panels") +
    "</small>";
  $("#panel-count").textContent = filtered.length;
  if (panelSubhead) {
    const eyebrow = panelSubhead.querySelector(".overline");
    const title = panelSubhead.querySelector("h3");
    if (eyebrow) eyebrow.textContent = state.language === "tr" ? "326 KAYNAK REFERANSI" : "326 SOURCE REFERENCES";
    if (title) title.textContent = state.language === "tr" ? "Tüm görsel referanslar" : "All visual references";
  }
  if (guideGrid) guideGrid.innerHTML = "";
  if (guidesSubhead) {
    const title = guidesSubhead.querySelector("h3");
    const eyebrow = guidesSubhead.querySelector(".overline");
    if (eyebrow) eyebrow.textContent = state.language === "tr" ? "AYRI MEKÂN REHBERLERİ" : "SEPARATE ROOM GUIDES";
    if (title) title.textContent = state.language === "tr" ? "Mekânlara göre genel bilgiler" : "Room-level background guides";
  }

  panelGrid.innerHTML = "";
  const empty = (message) => {
    const node = document.createElement("div");
    node.className = "no-results";
    node.textContent = message;
    panelGrid.append(node);
  };
  if (!filtered.length) {
    empty(state.language === "tr" ? "Bu aramayla eşleşen referans bulunamadı." : "No references match this search.");
  }

  for (const row of filtered) {
    const card = document.createElement("article");
    const id = referenceDisplayId(row);
    const expanded = state.activeReference === row[0];
    card.className = "tile-record catalogue-row reference-catalogue-row" + (expanded ? " active" : "");
    card.dataset.referenceId = row[0];
    card.setAttribute("aria-label", row[3] || id);

    const body = document.createElement("div");
    body.className = "record-body catalogue-card-layout";
    const thumb = createReferenceThumbnail(row);

    const content = document.createElement("div");
    content.className = "catalogue-card-content";
    const top = document.createElement("div");
    top.className = "catalogue-row-top";
    const number = document.createElement("span");
    number.className = "record-number";
    number.textContent = id;
    const tag = document.createElement("span");
    tag.className = "catalogue-tag" + (referenceType(row) === "panel" ? "" : " room-tag");
    tag.textContent = referenceType(row) === "panel"
      ? (state.language === "tr" ? "BELGELENMİŞ ÇİNİ PANOSU" : "DOCUMENTED TILE PANEL")
      : (state.language === "tr" ? "KAYNAK GÖRSELİ · ARAŞTIRMA REFERANSI" : "SOURCE IMAGE · RESEARCH REFERENCE");
    top.append(number, tag);

    const title = document.createElement("h3");
    title.textContent = row[3] || (state.language === "tr" ? "Başlıksız kaynak görseli" : "Untitled source image");
    const source = state.referenceSources[referenceSourceKey(row)] || [];
    const meta = document.createElement("p");
    meta.textContent = [
      source[0],
      row[1] ? (state.language === "tr" ? "PDF s. " : "PDF p. ") + row[1] : "",
      row[2] ? (state.language === "tr" ? "Basılı s. " : "Printed p. ") + row[2] : ""
    ].filter(Boolean).join(" · ");

    const summary = document.createElement("p");
    summary.className = "catalogue-summary";
    summary.textContent = row[3] || "";
    const action = document.createElement("span");
    action.className = "catalogue-open";
    action.dataset.expandLabel = state.language === "tr" ? "Bilgi kartını aç ↓" : "Open information card ↓";
    action.dataset.collapseLabel = state.language === "tr" ? "Bilgi kartını kapat ↑" : "Close information card ↑";
    action.textContent = expanded ? action.dataset.collapseLabel : action.dataset.expandLabel;

    content.append(top,title,meta,summary,action);
    body.append(thumb,content);
    card.append(body);
    card.setAttribute("aria-expanded",String(expanded));
    if (expanded) appendReferenceDetails(card,row);
    card.tabIndex=0;
    card.setAttribute("role","button");
    card.addEventListener("click",(event)=>{
      if(event.target.closest(".catalogue-expanded")) return;
      const isOpen=card.getAttribute("aria-expanded")==="true";
      closeOtherCatalogueCards(card);
      if(isOpen) {
        setCatalogueCardExpanded(card,false);
        state.activeReference=null;
        state.activeRecord=null;
        state.activeRoomGuide=null;
      } else {
        state.activeReference=row[0];
        state.activeRecord=null;
        state.activeRoomGuide=null;
        setCatalogueCardExpanded(card,true);
        appendReferenceDetails(card,row);
      }
    });
    card.addEventListener("keydown",(event)=>{
      if(event.target!==card) return;
      if(event.key==="Enter"||event.key===" ") {
        event.preventDefault();
        card.click();
      }
    });
    panelGrid.append(card);
  }

  if (guideGrid) {
    const guides = state.roomGuides;
    $("#guide-count").textContent = guides.length;
    for (const guide of guides) {
      const card = document.createElement("article");
      card.className = "tile-record catalogue-row room-catalogue-row" + (state.activeRoomGuide?.id === guide.id ? " active" : "");
      card.setAttribute("aria-label", textFor(guide.name));
      card.dataset.guideId = guide.id;
      const body = document.createElement("div"); body.className = "record-body catalogue-card-layout";
      const thumb = createCatalogueThumbnail(guide.id, guide.name, "room");
      const content = document.createElement("div"); content.className = "catalogue-card-content";
      const top = document.createElement("div"); top.className = "catalogue-row-top";
      const tag = document.createElement("span"); tag.className = "catalogue-tag room-tag";
      tag.textContent = state.language === "tr" ? "MEKÂN ÇİNİ REHBERİ" : "ROOM TILE GUIDE";
      top.append(tag);
      const title = document.createElement("h3"); title.textContent = textFor(guide.name);
      const meta = document.createElement("p"); meta.textContent = textFor(guide.period) + " · " + textFor(guide.technique);
      const summary = document.createElement("p"); summary.className = "catalogue-summary"; summary.textContent = textFor(guide.summary);
      const action = document.createElement("span"); action.className = "catalogue-open";
      const expanded = state.activeRoomGuide?.id === guide.id;
      action.dataset.expandLabel = state.language === "tr" ? "Mekân bilgilerini aç ↓" : "Open room details ↓";
      action.dataset.collapseLabel = state.language === "tr" ? "Bilgileri kapat ↑" : "Close room details ↑";
      action.textContent = expanded ? action.dataset.collapseLabel : action.dataset.expandLabel;
      content.append(top,title,meta,summary,action);
      body.append(thumb,content); card.append(body);
      card.setAttribute("aria-expanded",String(expanded));
      if (expanded) appendRoomDetails(card,guide);
      card.tabIndex=0; card.setAttribute("role","button");
      card.addEventListener("click",(event)=>{
        if(event.target.closest(".catalogue-expanded")) return;
        const isOpen=card.getAttribute("aria-expanded")==="true";
        closeOtherCatalogueCards(card);
        if(isOpen) {
          setCatalogueCardExpanded(card,false); state.activeRoomGuide=null;
        } else {
          state.activeRoomGuide=guide; state.activeReference=null; state.activeRecord=null;
          setCatalogueCardExpanded(card,true); appendRoomDetails(card,guide);
        }
      });
      card.addEventListener("keydown",(event)=>{
        if(event.target!==card)return;
        if(event.key==="Enter"||event.key===" "){event.preventDefault();card.click();}
      });
      guideGrid.append(card);
    }
  }

  const status = $("#catalog-count")?.querySelector("small");
  if (status) status.setAttribute("aria-label", sourceImages + " source images; " + documentedPanels + " documented panels");
}

async function loadReferenceIndex() {
  try {
    const response = await fetch("./data/reference-index.json", { cache: "no-cache" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    if (!Array.isArray(data.records) || data.records.length !== 326 || Number(data.reference_count) !== 326) {
      throw new Error("Beklenen 326 referans yerine " + (data.records?.length || 0) + " kayıt geldi.");
    }
    state.referenceIndex = data.records;
    state.referenceSources = data.sources || {};
    fillRoomFilter();
    renderCatalog();
  } catch (error) {
    state.referenceIndex = [];
    const count = $("#catalog-count");
    if (count) count.innerHTML = "<strong>!</strong> <small>" + (state.language === "tr" ? "Referans dizini yüklenemedi" : "Reference index unavailable") + "</small>";
    const grid = $("#panel-grid");
    if (grid) {
      grid.innerHTML = "";
      const message = document.createElement("div");
      message.className = "no-results";
      message.textContent = "Referans dizini yüklenemedi: " + error.message;
      grid.append(message);
    }
  }
}

function valueOrPending(value) {
  if (!value || value.status === "unverified" || value.status === "not-established") {
    return state.language === "tr" ? "Henüz doğrulanmadı" : "Not yet verified";
  }
  return textFor(value.label || value.value || value);
}


function appendDetailFact(host, label, value, wide = false) {
  if (!value) return;
  const node = document.createElement("div");
  node.className = "fact" + (wide ? " wide" : "");
  const small = document.createElement("small");
  small.textContent = label;
  const strong = document.createElement("strong");
  strong.textContent = value;
  node.append(small, strong);
  host.append(node);
}

function appendPanelDetails(card, record) {
  const details = document.createElement("div");
  details.className = "catalogue-expanded";
  details.id = "details-" + record.id;

  const intro = document.createElement("p");
  intro.className = "expanded-description";
  intro.textContent = textFor(record.description);
  details.append(intro);

  const facts = document.createElement("div");
  facts.className = "facts expanded-facts";
  appendDetailFact(facts, state.language === "tr" ? "Tarihlendirme" : "Dating",
    textFor(record.period?.label || { en: record.period?.display_en || record.period?.display, tr: record.period?.display_tr || record.period?.display }));
  appendDetailFact(facts, state.language === "tr" ? "Teknik" : "Technique", textFor(record.technique?.label));
  appendDetailFact(facts, state.language === "tr" ? "Üretim yeri" : "Production place", valueOrPending(record.production_place));
  appendDetailFact(facts, state.language === "tr" ? "Pano ölçüsü" : "Panel dimensions",
    record.dimensions_cm ? record.dimensions_cm.width + " × " + record.dimensions_cm.height + " cm" : "");
  appendDetailFact(facts, state.language === "tr" ? "İnceleme tarihi" : "Inspection date",
    textFor(record.inspection_date?.label || record.inspection_date?.value));
  appendDetailFact(facts, state.language === "tr" ? "Tasvir / içerik" : "Depiction / subject",
    (record.subjects || []).map(textFor).join("; "), true);
  appendDetailFact(facts, state.language === "tr" ? "Motifler" : "Motifs",
    (record.motifs || []).map(textFor).join(", "), true);
  appendDetailFact(facts, state.language === "tr" ? "Renkler" : "Colours",
    (record.colour_palette || []).map(textFor).join(", "), true);
  appendDetailFact(facts, state.language === "tr" ? "Mevcut durum" : "Condition",
    textFor(record.condition?.summary), true);
  details.append(facts);
  card.append(details);
}

function appendRoomDetails(card, guide) {
  const details = document.createElement("div");
  details.className = "catalogue-expanded";
  details.id = "details-" + guide.id;
  const facts = document.createElement("div");
  facts.className = "facts expanded-facts";
  appendDetailFact(facts, state.language === "tr" ? "Dönem" : "Period", textFor(guide.period));
  appendDetailFact(facts, state.language === "tr" ? "Teknik" : "Technique", textFor(guide.technique));
  appendDetailFact(facts, state.language === "tr" ? "Renkler" : "Colours",
    (guide.palette?.[state.language] || guide.palette?.en || []).join(", "), true);
  appendDetailFact(facts, state.language === "tr" ? "Motifler" : "Motifs",
    (guide.motifs?.[state.language] || guide.motifs?.en || []).join(", "), true);
  details.append(facts);

  const significance = document.createElement("p");
  significance.className = "expanded-description";
  significance.textContent = textFor(guide.significance);
  details.append(significance);

  const note = document.createElement("p");
  note.className = "room-guide-note";
  note.textContent = state.language === "tr"
    ? "Bu bilgiler mekândaki çini bezemesini genel olarak anlatır; tek bir çini panosunun teşhisi değildir."
    : "This describes the room's tile decoration as a whole; it is not an identification of an individual tile panel.";
  details.append(note);
  card.append(details);
}

function setCatalogueCardExpanded(card, expanded) {
  card.setAttribute("aria-expanded", String(expanded));
  const action = card.querySelector(".catalogue-open");
  if (action) action.textContent = expanded ? action.dataset.collapseLabel : action.dataset.expandLabel;
  if (!expanded) card.querySelector(".catalogue-expanded")?.remove();
}

function closeOtherCatalogueCards(exceptCard) {
  document.querySelectorAll(".catalogue-row[aria-expanded='true']").forEach((card) => {
    if (card !== exceptCard) setCatalogueCardExpanded(card, false);
  });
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
    title.textContent = state.language === "tr"
      ? "GENEL GÖRSEL İPUÇLARI · TEKİL ÇİNİ TEŞHİSİ DEĞİL"
      : "GENERAL VISUAL CUES · NOT A TILE IDENTIFICATION";
    const note = document.createElement("p");
    note.className = "match-description";
    note.textContent = state.language === "tr"
      ? "Model fotoğrafı yalnızca geniş görsel kategorilerle karşılaştırır. En üst sırayı kesin sonuç olarak yorumlamayın."
      : "The model compares the photo with broad visual categories. The top-ranked cue is not a verified result.";
    localSection.append(title, note);
    localResults.slice(0, 3).forEach((item) => {
      const row = document.createElement("p");
      row.className = "local-cue";
      const name = document.createElement("b");
      name.textContent = textValue(item.title);
      const detail = document.createElement("span");
      detail.textContent = " · " + textValue(item.detail);
      const score = document.createElement("small");
      score.textContent = Number.isFinite(item.similarity)
        ? " · " + (state.language === "tr" ? "benzerlik " : "similarity ") + item.similarity.toFixed(3)
        : "";
      row.append(name, detail, score);
      localSection.append(row);
    });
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

  // Room-level predictions are withheld until matching thresholds are calibrated.
  const roomPick = null;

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
    order.textContent = (index === 0
      ? (state.language === "tr" ? "EN YAKIN GÖRSEL KAYIT" : "CLOSEST VISUAL RECORD")
      : (state.language === "tr" ? "ALTERNATİF " + (index + 1) : "ALTERNATIVE " + (index + 1))) +
      (Number.isFinite(candidate.similarity) ? " · " +
        (state.language === "tr" ? "kozinüs benzerliği " : "cosine similarity ") +
        candidate.similarity.toFixed(3) : "");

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
    const provenance = document.createElement("p");
    provenance.className = "match-description match-provenance";
    const provenanceParts = [
      candidate.source?.id,
      candidate.source?.title,
      candidate.source?.pdfPage ? (state.language === "tr" ? "PDF s. " : "PDF p. ") + candidate.source.pdfPage : "",
      candidate.source?.printedPage ? (state.language === "tr" ? "Basılı s. " : "Printed p. ") + candidate.source.printedPage : "",
      candidate.assetId
    ].filter(Boolean);
    provenance.textContent = provenanceParts.join(" · ");
    if (provenanceParts.length) card.append(provenance);
    if (facts.childElementCount) card.append(facts);
    card.append(note);
    host.append(card);
  });

  const caution = document.createElement("p");
  caution.className = "match-note";
  caution.textContent = state.language === "tr"
    ? "Kozinüs benzerliği fotoğrafın arşiv vektörlerine göre sırasını gösterir; doğruluk veya güven yüzdesi değildir. Eşikler gerçek test fotoğraflarıyla henüz kalibre edilmediği için sistem mekânı ya da eseri kesin olarak tahmin etmez."
    : "Cosine similarity ranks the photo against archive vectors; it is not accuracy or confidence. Thresholds are not yet calibrated on real test photos, so the system does not claim a verified object or room.";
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
    fillRoomFilter();
    renderCatalog();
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
  await loadReferenceIndex();
  await loadRoomGuides();
  try {
    const catalog = await fetch("./data/catalog.json").then((r) => {
      if (!r.ok) throw new Error("catalog");
      return r.json();
    });
    state.records = catalog.records || [];
    fillRoomFilter();
    renderCatalog();
  } catch (error) {
    $("#catalog-grid").innerHTML = '<div class="no-results">Catalogue data could not be loaded. Check the data files in this deployment.</div>';
  }
}
init();