import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { buildZip, crc32 } from "../zip-writer.js";

assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926, "CRC-32 check value");
const files = [
  { name: "SRC_asset-1.jpg", data: Uint8Array.from({ length: 5000 }, (_, i) => i % 251) },
  { name: "bilgi.csv", data: new TextEncoder().encode("﻿dosya\nçini şadırvanlı") },
  { name: "Şadırvanlı Sofa.txt", data: new Uint8Array(0) }
];
const zipPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "zipt-")), "t.zip");
fs.writeFileSync(zipPath, buildZip(files));
const out = execFileSync("python3", ["-I", "-c",
  "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip());print('|'.join(z.namelist()))", zipPath]).toString().trim().split("\n");
assert.equal(out[0], "None", "python zipfile CRC test");
assert.equal(out[1], files.map((f) => f.name).join("|"));
console.log("zip writer: all assertions passed");
