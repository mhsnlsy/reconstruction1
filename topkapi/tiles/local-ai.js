import {
  AutoTokenizer,
  CLIPTextModelWithProjection,
  AutoProcessor,
  CLIPVisionModelWithProjection,
  RawImage,
  dot,
  softmax
} from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";

const MODEL_ID = "Xenova/mobileclip_s0";
const DIMENSIONS = 512;
let modelPromise = null;
let activeDevice = "wasm";

const LABELS = [
  {
    id: "figurative-panel",
    prompt: "an Ottoman Iznik or Kütahya ceramic tile panel with a detailed architectural or sacred place depiction",
    title: "Mimari tasvirli çini pano",
    detail: "Mekân, yapı, kubbe, minare veya kutsal yer tasviri"
  },
  {
    id: "floral",
    prompt: "an Ottoman ceramic tile panel with floral arabesques, tulips, carnations, saz leaves and scrolling vines",
    title: "Bitkisel bezemeli çini",
    detail: "Lale, karanfil, yaprak ve kıvrımlı dallar"
  },
  {
    id: "calligraphy",
    prompt: "an Ottoman ceramic tile with Arabic or Ottoman calligraphy, inscription bands or circular calligraphic medallions",
    title: "Hat yazılı çini",
    detail: "Kitabe, yazı kuşağı veya daire formlu yazı levhası"
  },
  {
    id: "geometric",
    prompt: "an Ottoman ceramic wall tile with repeating geometric patterns, interlaced bands and star shapes",
    title: "Geometrik bezemeli çini",
    detail: "Tekrarlanan geometrik düzen ve geçmeler"
  },
  {
    id: "blue-white",
    prompt: "a blue and white Ottoman ceramic tile with underglaze cobalt blue decoration",
    title: "Mavi-beyaz çini",
    detail: "Kobalt mavi ve beyaz ağırlıklı bezeme"
  },
  {
    id: "tile-border",
    prompt: "an Ottoman ceramic tile border or frieze with repeated floral, cloud or calligraphic motifs",
    title: "Çini bordür veya yazı şeridi",
    detail: "Tekrarlayan kenar, bordür veya yazı kuşağı"
  },
  {
    id: "muqarnas",
    prompt: "an Ottoman ceramic tile decorated pendentive, squinch or muqarnas architectural surface",
    title: "Pandantif veya mukarnas çinisi",
    detail: "Mimari geçiş elemanı veya bezemeli niş yüzeyi"
  },
  {
    id: "plain-wall",
    prompt: "an Ottoman historical interior wall surface covered with repeating ceramic tiles",
    title: "Tekrarlı çini kaplama",
    detail: "Duvar yüzeyini kaplayan tekrar eden çini düzeni"
  },
  {
    id: "not-tile",
    prompt: "a photograph of an Ottoman palace room or architecture without a close view of ceramic tiles",
    title: "Yakın çini görüntüsü değil",
    detail: "Mimari veya genel mekân fotoğrafı olabilir"
  },
  {
    id: "modern",
    prompt: "a modern ceramic tile or contemporary imitation of Ottoman Iznik tile art",
    title: "Modern veya taklit çini",
    detail: "Tarihî eser olduğu doğrulanmamış çağdaş bezeme"
  }
];

async function loadModel(device) {
  const tokenizer = await AutoTokenizer.from_pretrained(MODEL_ID);
  const textModel = await CLIPTextModelWithProjection.from_pretrained(MODEL_ID);
  const processor = await AutoProcessor.from_pretrained(MODEL_ID);
  const visionModel = await CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, {
    quantized: false,
    device: device
  });

  const textInputs = tokenizer(
    LABELS.map((label) => label.prompt),
    { padding: "max_length", truncation: true }
  );
  const textOutput = await textModel(textInputs);
  const textEmbeddings = textOutput.text_embeds.normalize().tolist();

  if (!Array.isArray(textEmbeddings) || textEmbeddings.length !== LABELS.length ||
      textEmbeddings.some((vector) => !Array.isArray(vector) || vector.length !== DIMENSIONS)) {
    throw new Error("MobileCLIP metin özellikleri beklenen 512 boyutlu biçimde dönmedi.");
  }

  return { tokenizer, textModel, processor, visionModel, textEmbeddings };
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
    throw new Error("Geçerli bir fotoğraf bulunamadı.");
  }
  const model = await getModel(onProgress);
  const imageVector = await imageEmbedding(imageDataUrl);
  const probabilities = softmax(
    model.textEmbeddings.map((textVector) => 100 * dot(imageVector, textVector))
  );
  const results = LABELS.map((label, index) => ({
    id: label.id,
    title: label.title,
    detail: label.detail,
    score: Number(probabilities[index])
  })).sort((a, b) => b.score - a.score).slice(0, 5);

  return {
    model: MODEL_ID,
    dimensions: DIMENSIONS,
    device: activeDevice,
    execution: "on-device",
    imageUploaded: false,
    embeddingUploaded: false,
    apiInferenceCalls: 0,
    embedding: imageVector,
    results: results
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
