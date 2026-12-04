// Decides whether a photograph looks like ceramic tilework at all, using the
// same zero-shot idea CLIP models are built for: compare the image against
// text prompts for tilework AND for everyday non-tile subjects, and see which
// group wins. No archive calibration is needed for this check.
export const TILE_MIN_PROBABILITY = 0.25;
const LOGIT_SCALE = 100;

export function softmax(values, scale = LOGIT_SCALE) {
  const max = Math.max(...values);
  const exps = values.map((v) => Math.exp((v - max) * scale));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
}

// tileSims / otherSims: cosine similarities of the image to each prompt.
export function tileProbability(tileSims, otherSims) {
  if (!tileSims.length) return 0;
  if (!otherSims.length) return 1;
  const probs = softmax([...tileSims, ...otherSims]);
  return probs.slice(0, tileSims.length).reduce((a, b) => a + b, 0);
}

export function looksLikeTile(probability) {
  return probability >= TILE_MIN_PROBABILITY;
}
