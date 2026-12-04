import {
  AutoTokenizer,
  CLIPTextModelWithProjection,
  AutoProcessor,
  CLIPVisionModelWithProjection,
  RawImage,
  dot
} from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";

const MODEL_ID = "Xenova/mobileclip_s0";
const DIMENSIONS = 512;
let modelPromise = null;
let activeDevice = "wasm";

const LABELS = [
  {
    id: "figurative-panel",
    prompt: "an Ottoman Iznik or Kütahya ceramic tile panel with a detailed architectural or sacred place depiction",
    title: { en: "Tile panel with an architectural depiction", tr: "Mimari tasvirli çini pano" },
    detail: { en: "A place, building, dome, minaret or holy site is depicted", tr: "Mekân, yapı, kubbe, minare veya kutsal yer tasviri" }
  },
  {
    id: "floral",
    prompt: "an Ottoman ceramic tile panel with floral arabesques, tulips, carnations, saz leaves and scrolling vines",
    title: { en: "Tile with floral decoration", tr: "Bitkisel bezemeli çini" },
    detail: { en: "Tulips, carnations, leaves and scrolling branches", tr: "Lale, karanfil, yaprak ve kıvrımlı dallar" }
  },
  {
    id: "calligraphy",
    prompt: "an Ottoman ceramic tile with Arabic or Ottoman calligraphy, inscription bands or circular calligraphic medallions",
    title: { en: "Tile with calligraphy", tr: "Hat yazılı çini" },
    detail: { en: "Inscription, calligraphic band or roundel", tr: "Kitabe, yazı kuşağı veya daire formlu yazı levhası" }
  },
  {
    id: "geometric",
    prompt: "an Ottoman ceramic wall tile with repeating geometric patterns, interlaced bands and star shapes",
    title: { en: "Tile with geometric decoration", tr: "Geometrik bezemeli çini" },
    detail: { en: "Repeating geometric layout and interlace", tr: "Tekrarlanan geometrik düzen ve geçmeler" }
  },
  {
    id: "blue-white",
    prompt: "a blue and white Ottoman ceramic tile with underglaze cobalt blue decoration",
    title: { en: "Blue-and-white tile", tr: "Mavi-beyaz çini" },
    detail: { en: "Decoration mainly in cobalt blue and white", tr: "Kobalt mavi ve beyaz ağırlıklı bezeme" }
  },
  {
    id: "tile-border",
    prompt: "an Ottoman ceramic tile border or frieze with repeated floral, cloud or calligraphic motifs",
    title: { en: "Tile border or inscription band", tr: "Çini bordür veya yazı şeridi" },
    detail: { en: "Repeating edge, border or calligraphic band", tr: "Tekrarlayan kenar, bordür veya yazı kuşağı" }
  },
  {
    id: "muqarnas",
    prompt: "an Ottoman ceramic tile decorated pendentive, squinch or muqarnas architectural surface",
    title: { en: "Pendentive or muqarnas tile", tr: "Pandantif veya mukarnas çinisi" },
    detail: { en: "Architectural transition element or decorated niche surface", tr: "Mimari geçiş elemanı veya bezemeli niş yüzeyi" }
  },
  {
    id: "plain-wall",
    prompt: "an Ottoman historical interior wall surface covered with repeating ceramic tiles",
    title: { en: "Repeating tile cladding", tr: "Tekrarlı çini kaplama" },
    detail: { en: "A repeating tile pattern covering the wall surface", tr: "Duvar yüzeyini kaplayan tekrar eden çini düzeni" }
  },
  {
    id: "not-tile",
    prompt: "a photograph of an Ottoman palace room or architecture without a close view of ceramic tiles",
    title: { en: "Not a close view of tiles", tr: "Yakın çini görüntüsü değil" },
    detail: { en: "May be an architectural or general room photograph", tr: "Mimari veya genel mekân fotoğrafı olabilir" }
  },
  {
    id: "modern",
    prompt: "a modern ceramic tile or contemporary imitation of Ottoman Iznik tile art",
    title: { en: "Modern or imitation tile", tr: "Modern veya taklit çini" },
    detail: { en: "Contemporary decoration not verified as historic", tr: "Tarihî eser olduğu doğrulanmamış çağdaş bezeme" }
  }
];


const MOTIF_LABELS = [
  { id:"vase-flowering-tree", prompt:"an Ottoman Iznik tile panel showing a symmetrical flowering tree or bouquet growing from a vase, with branching stems", title:{en:"Flowering branches rising from a vase",tr:"Vazodan yükselen çiçekli dallar"} },
  { id:"stylised-floral", prompt:"Ottoman Iznik ceramic tiles with stylised flowers, buds, leaves and curling stems in a balanced floral composition", title:{en:"Stylised flowers and leaves",tr:"Üsluplaştırılmış çiçek ve yapraklar"} },
  { id:"tulip", prompt:"Ottoman Iznik tile decoration with clearly recognisable tulip flowers", title:{en:"Tulip",tr:"Lale"} },
  { id:"carnation", prompt:"Ottoman Iznik tile decoration with clearly recognisable carnation flowers", title:{en:"Carnation",tr:"Karanfil"} },
  { id:"hyacinth", prompt:"Ottoman Iznik tile decoration with hyacinth flower clusters", title:{en:"Hyacinth",tr:"Sümbül"} },
  { id:"rose", prompt:"Ottoman Iznik tile decoration with rose blossoms", title:{en:"Rose",tr:"Gül"} },
  { id:"peony", prompt:"Ottoman Iznik tile decoration with peony blossoms", title:{en:"Peony",tr:"Şakayık"} },
  { id:"saz-leaf", prompt:"Ottoman Iznik tile decoration with long curved saz leaves and split-leaf motifs", title:{en:"Saz leaves",tr:"Saz yaprakları"} },
  { id:"rumi", prompt:"Ottoman tile ornament with rumi motifs, stylised split palmettes and scrolling vegetal forms", title:{en:"Rumi motifs",tr:"Rumî motifleri"} },
  { id:"hatayi", prompt:"Ottoman tile ornament with hatayi motifs, stylised floral rosettes and blossoms", title:{en:"Hatayi motifs",tr:"Hataî motifleri"} },
  { id:"cloud-band", prompt:"Ottoman Iznik tile decoration with Chinese-inspired cloud bands and cloud motifs", title:{en:"Cloud motifs",tr:"Bulut motifleri"} },
  { id:"calligraphy", prompt:"Ottoman ceramic tile with Arabic or Ottoman calligraphy in an inscription band or roundel", title:{en:"Calligraphic inscriptions",tr:"Hat yazısı ve kitabeler"} },
  { id:"geometric", prompt:"Ottoman tile decoration with repeating geometric stars, polygons and interlaced bands", title:{en:"Geometric patterns",tr:"Geometrik desenler"} },
  { id:"cypress", prompt:"Ottoman Iznik tile decoration depicting a cypress tree", title:{en:"Cypress tree",tr:"Selvi ağacı"} },
  { id:"date-palm", prompt:"Ottoman tile panel depicting a date palm tree", title:{en:"Date palm",tr:"Hurma ağacı"} },
  { id:"architectural", prompt:"Ottoman tile panel depicting architecture, buildings, domes, minarets or a sacred place", title:{en:"Architectural depiction",tr:"Mimari tasvir"} },
  { id:"fruit", prompt:"Ottoman Iznik tile decoration with fruit, pomegranates or fruit-bearing branches", title:{en:"Fruit and fruit-bearing branches",tr:"Meyve ve meyveli dallar"} },
  { id:"arabesque", prompt:"Ottoman tile panel with dense interlacing arabesque vines and scrolling floral ornament", title:{en:"Interlacing floral arabesques",tr:"Geçmeli bitkisel arabeskler"} }
];

async function loadModel(device) {
  const tokenizer = await AutoTokenizer.from_pretrained(MODEL_ID);
  const textModel = await CLIPTextModelWithProjection.from_pretrained(MODEL_ID);
  const processor = await AutoProcessor.from_pretrained(MODEL_ID);
  const visionModel = await CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, {
    quantized: false,
    device: device
  });

  const allLabels = [...LABELS, ...MOTIF_LABELS];
  const textInputs = tokenizer(
    allLabels.map((label) => label.prompt),
    { padding: "max_length", truncation: true }
  );
  const textOutput = await textModel(textInputs);
  const allTextEmbeddings = textOutput.text_embeds.normalize().tolist();

  if (!Array.isArray(allTextEmbeddings) || allTextEmbeddings.length !== allLabels.length ||
      allTextEmbeddings.some((vector) => !Array.isArray(vector) || vector.length !== DIMENSIONS)) {
    throw new Error("MobileCLIP metin özellikleri beklenen 512 boyutlu biçimde dönmedi.");
  }

  return {
    tokenizer, textModel, processor, visionModel,
    textEmbeddings: allTextEmbeddings.slice(0, LABELS.length),
    motifEmbeddings: allTextEmbeddings.slice(LABELS.length)
  };
}

async function getModel(onProgress = () => {}) {
  if (!modelPromise) {
    const preferredDevice = navigator.gpu ? "webgpu" : "wasm";
    activeDevice = preferredDevice;
    modelPromise = loadModel(preferredDevice).catch(async (error) => {
      if (preferredDevice === "wasm") {
        modelPromise = null;
        throw error;
      }
      activeDevice = "wasm";
      try {
        return await loadModel("wasm");
      } catch (fallbackError) {
        modelPromise = null;
        throw new Error("MobileCLIP WebGPU ve WASM üzerinde başlatılamadı: " +
          (fallbackError?.message || error?.message || "bilinmeyen model hatası"));
      }
    });
  }
  return modelPromise;
}

async function imageEmbedding(imageInput) {
  if (typeof imageInput !== "string" ||
      !(imageInput.startsWith("data:image/") || imageInput.startsWith("blob:") ||
        imageInput.startsWith("https://") || imageInput.startsWith("http://"))) {
    throw new Error("Geçerli bir fotoğraf veya görsel adresi bulunamadı.");
  }

  const model = await getModel();
  const image = await RawImage.read(imageInput);
  const inputs = await model.processor(image);
  const output = await model.visionModel(inputs);
  const vector = output.image_embeds.normalize().tolist()[0];

  if (!Array.isArray(vector) || vector.length !== DIMENSIONS ||
      vector.some((value) => !Number.isFinite(value))) {
    throw new Error("MobileCLIP görsel vektörü oluşturulamadı.");
  }

  return vector;
}

export async function embedTileImage(imageInput) {
  return imageEmbedding(imageInput);
}

export async function analyzeTileLocally(imageDataUrl, onProgress = () => {}) {
  if (!imageDataUrl || !imageDataUrl.startsWith("data:image/")) {
    throw new Error("No valid photograph was found.");
  }
  const model = await getModel(onProgress);
  const imageVector = await imageEmbedding(imageDataUrl);
  // Preserve raw cosine similarity. Softmax forced every photo into
  // one broad class even when every class was a poor match.
  const results = LABELS.map((label, index) => ({
    id: label.id,
    title: label.title,
    detail: label.detail,
    similarity: Number(dot(imageVector, model.textEmbeddings[index]))
  })).sort((a, b) => b.similarity - a.similarity).slice(0, 5);

  const motifResults = MOTIF_LABELS.map((label, index) => ({
    id: label.id,
    title: label.title,
    similarity: Number(dot(imageVector, model.motifEmbeddings[index]))
  })).sort((a, b) => b.similarity - a.similarity).slice(0, 8);

  return {
    model: MODEL_ID,
    dimensions: DIMENSIONS,
    device: activeDevice,
    execution: "on-device",
    imageUploaded: false,
    embeddingUploaded: false,
    apiInferenceCalls: 0,
    embedding: imageVector,
    results: results,
    motifResults: motifResults
  };
}

export function localModelInfo() {
  return {
    model: MODEL_ID,
    dimensions: DIMENSIONS,
    cachedInMemory: Boolean(modelPromise),
    device: activeDevice
  };
}
