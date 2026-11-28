#!/usr/bin/env node
/**
 * Generate top-bar pixel-art icons to match settings style.
 * Settings icons are: 42x42, transparent bg, 3-color palette, simple silhouette.
 * This script generates 14×14 logical grids scaled 3× to 42×42.
 */
import { writeFile, mkdir } from "fs/promises";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { deflateSync } from "zlib";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "public", "ui", "icons");

// Palette
const PALETTE_INACTIVE = {
  // X = darkest shadow
  X: { r: 0x7a, g: 0x5c, b: 0x4f },
  // + = mid shadow
  "+": { r: 0x9c, g: 0x78, b: 0x6b },
  // # = light beige
  "#": { r: 0xc3, g: 0xac, b: 0x90 },
};
const PALETTE_ACTIVE = {
  X: { r: 0x8a, g: 0x5a, b: 0x32 },
  "+": { r: 0xb5, g: 0x75, b: 0x4d },
  "#": { r: 0xda, g: 0xa4, b: 0x63 },
};

// Map char to color (or null for transparent)
function charToColor(ch, palette) {
  if (ch === "." || ch === " ") return null;
  return palette[ch] || null;
}

// Write PNG (RGBA, truecolor with alpha)
function writePNG(width, height, rgba, outPath) {
  // PNG signature
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type);
    const crcData = Buffer.concat([t, data]);
    // CRC32 (use simple implementation requiring zlib? Use crc module? We'll compute manually)
    // Minimal CRC32 implementation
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // IDAT: each scanline prefixed with filter byte 0
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = deflateSync(raw);

  const out = Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", compressed), chunk("IEND", Buffer.alloc(0))]);
  return writeFile(outPath, out);
}

// Generate from 14x14 grid
async function generateIcon(name, grid, palette, scale = 3) {
  const logicalW = grid[0].length;
  const logicalH = grid.length;
  const W = logicalW * scale;
  const H = logicalH * scale;
  // Create 42x42 canvas with transparent background
  const CANVAS = 42;
  const rgba = Buffer.alloc(CANVAS * CANVAS * 4, 0); // transparent
  // Center logical grid in canvas
  const offX = Math.floor((CANVAS - W) / 2);
  const offY = Math.floor((CANVAS - H) / 2);
  for (let ly = 0; ly < logicalH; ly++) {
    const row = grid[ly];
    for (let lx = 0; lx < logicalW; lx++) {
      const ch = row[lx];
      const col = charToColor(ch, palette);
      if (!col) continue;
      // Fill scale x scale block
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

// --- Grid definitions (14x14, '.' transparent, '#'=light, '+'=mid, 'X'=dark shadow) ---

// Tasks: checklist with 3 items, checkmarks
const GRID_TASKS = [
  "..............",
  "..............",
  "..#+...######.",
  "..##...######.",
  "..#+...######.",
  "..............",
  "..#+...######.",
  "..##...######.",
  "..#+...######.",
  "..............",
  "..#+...######.",
  "..##...######.",
  "..#+...######.",
  "..............",
];

// Documents: hollow notepad with 3 lines - wider (8) to match settings weight
const GRID_DOCUMENTS = [
  "..............",
  "...########...",
  "...#......#...",
  "...#.++++.#...",
  "...#......#...",
  "...#.++++.#...",
  "...#......#...",
  "...#.++++.#...",
  "...#.++++.#...",
  "...#......#...",
  "...########...",
  "...#XXXXXX#...",
  "..............",
  "..............",
];

// Music: speaker + waves
const GRID_MUSIC = [
  "..............",
  "..............",
  "...##.....#+..",
  "..####...#.+..",
  ".######.#...+.",
  ".######.#.#+..",
  ".######..#.+..",
  ".######.#.#+..",
  ".######.#...+.",
  "..####...#.+..",
  "...##.....#+..",
  "..............",
  "..............",
  "..............",
];

// Music muted: same speaker with X slash
const GRID_MUSIC_MUTED = [
  "..............",
  "..#........#..",
  "...##.....#+..",
  "..####...#+#+.",
  ".######.#.#+#+",
  ".######.#.#+#+",
  ".######..#+#+.",
  ".######.#.#+#+",
  ".######.#.#+#+",
  "..####...#+#+.",
  "...##.....#+..",
  "..#........#..",
  "..............",
  "..............",
];

// Connection: plug/link - uses # for nodes, + for cable
const GRID_CONNECTION = [
  "..............",
  "..............",
  "..####....####",
  ".##++##..##++#",
  ".##++##..##++#",
  "..####....####",
  ".....++++.....",
  ".....++++.....",
  "..####....####",
  ".##++##..##++#",
  ".##++##..##++#",
  "..####....####",
  "..............",
  "..............",
];

// Chat: single bubble with dots - dots use + for depth
const GRID_CHAT = [
  "..............",
  "..##########..",
  ".##++++++++##.",
  ".##........##.",
  ".##..#+.#+.##.",
  ".##..#+.#+.##.",
  ".##........##.",
  ".##++++++++##.",
  "..##########..",
  "...##XX.......",
  "....##XX......",
  ".....#XX......",
  "..............",
  "..............",
];

// Conversations: two overlapping bubbles - second bubble offset, + for inner
const GRID_CONVERSATIONS = [
  "..............",
  ".######......",
  "##++++##.....",
  "##....##.....",
  "##.##.##.....",
  "##....##.....",
  "##++++##.....",
  ".######......",
  ".....######..",
  "....##++++##.",
  "....##....##.",
  "....##.##.##.",
  "....##++++##.",
  ".....######..",
];

// Workers: grouped persons - head #, body +, shadow X
const GRID_WORKERS = [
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
  "..............",
];

// Inspector: person silhouette (same as workers but single)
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

// --- Generate all ---
await mkdir(OUT_DIR, { recursive: true });

const icons = [
  { name: "icon-tasks", grid: GRID_TASKS },
  { name: "icon-tasks-active", grid: GRID_TASKS, active: true },
  { name: "icon-documents", grid: GRID_DOCUMENTS },
  { name: "icon-documents-active", grid: GRID_DOCUMENTS, active: true },
  { name: "icon-music", grid: GRID_MUSIC },
  { name: "icon-music-active", grid: GRID_MUSIC, active: true },
  { name: "icon-music-muted", grid: GRID_MUSIC_MUTED },
  { name: "icon-music-muted-active", grid: GRID_MUSIC_MUTED, active: true },
  { name: "icon-connection", grid: GRID_CONNECTION },
  { name: "icon-connection-active", grid: GRID_CONNECTION, active: true },
  { name: "icon-chat", grid: GRID_CHAT },
  { name: "icon-chat-active", grid: GRID_CHAT, active: true },
  { name: "icon-conversations", grid: GRID_CONVERSATIONS },
  { name: "icon-conversations-active", grid: GRID_CONVERSATIONS, active: true },
  { name: "icon-workers", grid: GRID_WORKERS },
  { name: "icon-workers-active", grid: GRID_WORKERS, active: true },
  { name: "icon-inspector", grid: GRID_INSPECTOR },
  { name: "icon-inspector-active", grid: GRID_INSPECTOR, active: true },
];

// But we only have 14x14 grids, need to ensure proper mapping for muted active etc.
// For active, use PALETTE_ACTIVE, for inactive PALETTE_INACTIVE.
// For music-muted-active, use active palette too but same grid.

for (const icon of icons) {
  const palette = icon.active ? PALETTE_ACTIVE : PALETTE_INACTIVE;
  // music-muted should always use inactive palette? But we want muted to be inactive palette as well.
  // For active worker etc, use active.
  await generateIcon(icon.name, icon.grid, palette);
}

// Also ensure we have icon-music-muted.png (without -active) - already done.
// The previous icon list includes music-muted-active which is not used in code, but we generate for completeness.
// Code uses icon-music-muted.png only when volume 0, not active variant. Keep both.

console.log("done");
