#!/usr/bin/env node
/**
 * Generate inspector icon for Agent Inspector panel.
 * A magnifying glass over a person silhouette.
 */
import { writeFile, mkdir } from "fs/promises";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { deflateSync } from "zlib";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "public", "ui", "icons");

const PALETTE_INACTIVE = {
  X: { r: 0x7a, g: 0x5c, b: 0x4f },
  "+": { r: 0x9c, g: 0x78, b: 0x6b },
  "#": { r: 0xc3, g: 0xac, b: 0x90 },
};
const PALETTE_ACTIVE = {
  X: { r: 0x8a, g: 0x5a, b: 0x32 },
  "+": { r: 0xb5, g: 0x75, b: 0x4d },
  "#": { r: 0xda, g: 0xa4, b: 0x63 },
};

function charToColor(ch, palette) {
  if (ch === "." || ch === " ") return null;
  return palette[ch] || null;
}

function writePNG(width, height, rgba, outPath) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type);
    const crcData = Buffer.concat([t, data]);
    let crc = 0xffffffff;
    for (let i = 0; i < crcData.length; i++) {
      crc ^= crcData[i];
      for (let j = 0; j < 8; j++) {
        crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
      }
    }
    crc = (crc ^ 0xffffffff) >>> 0;
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc, 0);
    return Buffer.concat([len, t, data, crcBuf]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = deflateSync(raw);
  const out = Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", compressed), chunk("IEND", Buffer.alloc(0))]);
  return writeFile(outPath, out);
}

async function generateIcon(name, grid, palette, scale = 3) {
  const logicalW = grid[0].length;
  const logicalH = grid.length;
  const W = logicalW * scale;
  const H = logicalH * scale;
  const CANVAS = 42;
  const rgba = Buffer.alloc(CANVAS * CANVAS * 4, 0);
  const offX = Math.floor((CANVAS - W) / 2);
  const offY = Math.floor((CANVAS - H) / 2);
  for (let ly = 0; ly < logicalH; ly++) {
    const row = grid[ly];
    for (let lx = 0; lx < logicalW; lx++) {
      const ch = row[lx];
      const col = charToColor(ch, palette);
      if (!col) continue;
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          const px = offX + lx * scale + sx;
          const py = offY + ly * scale + sy;
          const idx = (py * CANVAS + px) * 4;
          rgba[idx] = col.r;
          rgba[idx + 1] = col.g;
          rgba[idx + 2] = col.b;
          rgba[idx + 3] = 0xff;
        }
      }
    }
  }
  const outPath = join(OUT_DIR, `${name}.png`);
  await writePNG(CANVAS, CANVAS, rgba, outPath);
  console.log(`wrote ${name}.png`);
}

// Inspector: magnifying glass over person (head + shoulders)
const GRID_INSPECTOR = [
  "..............",
  "....####......",
  "...##++##.....",
  "...##++##.....",
  "....####......",
  "..##++++##....",
  ".##++++++##...",
  ".##++++++##...",
  "..##XXXX##....",
  "..##....##....",
  ".##++..++##...",
  ".##++..++##...",
  "..##....##....",
  "....####......",
];

const GRID_INSPECTOR_ACTIVE = [
  "..............",
  "....####......",
  "...##++##.....",
  "...##++##.....",
  "....####......",
  "..##++++##....",
  ".##++++++##...",
  ".##++++++##...",
  "..##XXXX##....",
  "..##....##....",
  ".##++..++##...",
  ".##++..++##...",
  "..##....##....",
  "....####......",
];

await mkdir(OUT_DIR, { recursive: true });

await generateIcon("icon-inspector", GRID_INSPECTOR, PALETTE_INACTIVE);
await generateIcon("icon-inspector-active", GRID_INSPECTOR_ACTIVE, PALETTE_ACTIVE);

console.log("done");