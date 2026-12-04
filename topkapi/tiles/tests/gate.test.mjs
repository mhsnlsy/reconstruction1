import assert from "node:assert/strict";
import { tileProbability, looksLikeTile, softmax } from "../scan-gate.js";

const sum = softmax([0.2, 0.25, 0.3]).reduce((a, b) => a + b, 0);
assert.ok(Math.abs(sum - 1) < 1e-9, "softmax sums to 1");

// A tile photograph: tile prompts clearly beat everyday-object prompts.
const tile = tileProbability([0.31, 0.27, 0.25], [0.18, 0.2, 0.17, 0.19]);
assert.ok(tile > 0.9 && looksLikeTile(tile), "tile photo passes: " + tile);

// A vinyl record: an everyday-object prompt wins by a clear margin.
const vinyl = tileProbability([0.16, 0.15, 0.14], [0.29, 0.21, 0.18]);
assert.ok(vinyl < 0.05 && !looksLikeTile(vinyl), "non-tile photo is rejected: " + vinyl);

// A near tie must not be rejected: only a clear loss should block a reading.
const tie = tileProbability([0.25, 0.2], [0.249, 0.2]);
assert.ok(looksLikeTile(tie), "near tie is not rejected: " + tie);

assert.equal(tileProbability([], [0.3]), 0);
assert.equal(tileProbability([0.3], []), 1);
console.log("tile gate: all assertions passed");
