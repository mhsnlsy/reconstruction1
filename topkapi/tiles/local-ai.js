import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";

// MobileCLIP-S0 runs locally in the browser. The uint8 ONNX weights are
// approximately 55 MB combined (vision + text), downloaded once and cached.
const MODEL_ID = "Xenova/mobileclip_s0";
let classifierPromise = null;
let activeDevice = "wasm";

env.allowLocalModels = false;
env.useBrowserCache = true;

const LABELS = [
  {
    id: "photo-66",
    prompt: "an Ottoman ceramic tile panel depicting the Prophet's Mosque in Medina, with many domes, slender minarets, arcades and a date palm",
    title_tr: "Mescid-i Nebevî tasvirli pano",
    detail_tr: "Dumlupınar 2015 · Fotoğraf 66 ile görsel açıdan karşılaştırılabilir",
    record_id: "TPH-KAM-066"
  },
  {
    id: "photo-67",
    prompt: "an Ottoman ceramic tile panel depicting Mount Arafat, Masjid Ibrahim, pilgrimage tents and mahmil structures",
    title_tr: "Arafat Dağı ve İbrahim Mescidi tasvirli pano",
    detail_tr: "Dumlupınar 2015 · Fotoğraf 67 ile görsel açıdan karşılaştırılabilir",
    record_id: "TPH-KAM-067"
  },
  {
    id: "photo-69",
    prompt: "an Ottoman ceramic tile panel depicting the Kaaba in Mecca surrounded by the arcades and minarets of the Sacred Mosque",
    title_tr: "Kâbe ve Mescid-i Haram tasvirli pano",
    detail_tr: "Dumlupınar 2015 · Fotoğraf 69'ın kaynak betimiyle ilişkili görsel kategori",
    record_id: null
  },
  {
    id: "mihrab",
    prompt: "an Ottoman ceramic tile mihrab with a pointed arch, Arabic calligraphy and a depiction of the Kaaba",
    title_tr: "Kâbe tasvirli çini mihrap",
    detail_tr: "Mihrap biçimi ve kutsal mekân tasviri",
    record_id: null
  },
  {
    id: "calligraphy",
    prompt: "an Ottoman ceramic tile panel dominated by large Arabic or Ottoman calligraphic inscriptions",
    title_tr: "Hat yazılı çini pano",
    detail_tr: "Yazı kuşağı ve kitabe ağırlıklı kompozisyon",
    record_id: null
  },
  {
    id: "floral",
    prompt: "an Ottoman ceramic tile panel with floral arabesques, tulips, carnations, leaves and scrolling vines",
    title_tr: "Bitkisel bezemeli çini pano",
    detail_tr: "Lale, karanfil, yaprak ve kıvrımlı dal motifleri",
    record_id: null
  },
  {
    id: "geometric",
    prompt: "an Ottoman ceramic tile panel with repeating geometric patterns, interlaced bands and star shapes",
    title_tr: "Geometrik bezemeli çini pano",
    detail_tr: "Tekrarlanan geometrik düzen ve geçmeler",
    record_id: null
  },
  {
    id: "plain-tile",
    prompt: "a decorative Ottoman ceramic wall covered with repeating plain colored tiles without a figurative panel",
    title_tr: "Tekrarlı düz renkli çini kaplama",
    detail_tr: "Figüratif pano yerine tekrarlı çini yüzey",
    record_id: null
  },
  {
    id: "modern",
    prompt: "a modern decorative ceramic tile or contemporary imitation of Ottoman tile art",
    title_tr: "Modern veya taklit çini dekorasyonu",
    detail_tr: "Tarihî eser olduğu doğrulanmamış çağdaş bezeme",
    record_id: null
  }
];

async function loadClassifier(onProgress) {
  const preferredDevice = navigator.gpu ? "webgpu" : "wasm";
  try {
    activeDevice = preferredDevice;
    return await pipeline("zero-shot-image-classification", MODEL_ID, {
      device: preferredDevice,
      dtype: "uint8",
      progress_callback: onProgress
    });
  } catch (firstError) {
    if (preferredDevice === "wasm") throw firstError;
    activeDevice = "wasm";
    // GPU execution is device/browser dependent; WASM is the compatibility fallback.
    return await pipeline("zero-shot-image-classification", MODEL_ID, {
      device: "wasm",
      dtype: "uint8",
      progress_callback: onProgress
    });
  }
}

export async function analyzeTileLocally(imageDataUrl, onProgress = () => {}) {
  if (!imageDataUrl || typeof imageDataUrl !== "string" || !imageDataUrl.startsWith("data:image/")) {
    throw new Error("Geçerli bir fotoğraf bulunamadı.");
  }
  if (!classifierPromise) {
    classifierPromise = loadClassifier(onProgress).catch((error) => {
      classifierPromise = null;
      throw error;
    });
  }
  const classifier = await classifierPromise;
  const predictions = await classifier(
    imageDataUrl,
    LABELS.map((item) => item.prompt),
    { top_k: 6, hypothesis_template: "{}" }
  );

  const mapped = predictions.map((prediction) => {
    const item = LABELS.find((candidate) => candidate.prompt === prediction.label);
    return {
      id: item?.id || "unmapped",
      title: item?.title_tr || prediction.label,
      detail: item?.detail_tr || "",
      recordId: item?.record_id || null,
      score: Number(prediction.score)
    };
  });

  return {
    model: MODEL_ID,
    device: activeDevice,
    execution: "on-device",
    imageUploaded: false,
    apiInferenceCalls: 0,
    results: mapped
  };
}

export function localModelInfo() {
  return {
    model: MODEL_ID,
    cachedInMemory: Boolean(classifierPromise),
    device: activeDevice
  };
}
