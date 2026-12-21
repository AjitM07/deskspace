import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const size = 256;
const raw = Buffer.alloc(size * (size * 4 + 1));

function setPixel(x, y, r, g, b, a) {
  if (x < 0 || x >= size || y < 0 || y >= size) return;
  const rowOffset = y * (size * 4 + 1) + 1;
  const idx = rowOffset + x * 4;
  raw[idx] = r;
  raw[idx + 1] = g;
  raw[idx + 2] = b;
  raw[idx + 3] = a;
}

function roundedRectSdf(px, py, cx, cy, hw, hh, r) {
  const dx = Math.max(Math.abs(px - cx) - hw + r, 0);
  const dy = Math.max(Math.abs(py - cy) - hh + r, 0);
  return Math.hypot(dx, dy) - r;
}

for (let y = 0; y < size; y++) {
  raw[y * (size * 4 + 1)] = 0; // filter byte
  for (let x = 0; x < size; x++) {
    const sdf = roundedRectSdf(x, y, 128, 128, 114, 114, 48);
    if (sdf > 1) {
      setPixel(x, y, 0, 0, 0, 0);
      continue;
    }
    const alpha = sdf < 0 ? 255 : Math.round((1 - sdf) * 255);
    const t = (x + y) / (size * 2);
    // Deep obsidian to violet glass gradient
    let r = Math.round(14 + t * 28);
    let g = Math.round(16 + t * 18);
    let b = Math.round(30 + t * 56);

    // Subtle glass border
    if (sdf > -4) {
      r = Math.min(255, r + 55);
      g = Math.min(255, g + 55);
      b = Math.min(255, b + 80);
    }

    // Inner widget bento glyph (3 translucent tiles)
    const tile1 = roundedRectSdf(x, y, 92, 92, 34, 34, 12);
    const tile2 = roundedRectSdf(x, y, 166, 92, 30, 34, 12);
    const tile3 = roundedRectSdf(x, y, 128, 166, 68, 30, 12);

    if (tile1 <= 0) {
      r = 139;
      g = 92;
      b = 246;
    } else if (tile2 <= 0) {
      r = 72;
      g = 80;
      b = 120;
    } else if (tile3 <= 0) {
      r = 225;
      g = 232;
      b = 248;
    }

    setPixel(x, y, r, g, b, alpha);
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([tBuf, data])), 0);
  return Buffer.concat([len, tBuf, data, crcBuf]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(size, 0);
ihdr.writeUInt32BE(size, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const idat = zlib.deflateSync(raw);
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  pngChunk('IHDR', ihdr),
  pngChunk('IDAT', idat),
  pngChunk('IEND', Buffer.alloc(0)),
]);

// Wrap PNG inside a standard Windows ICO container (Vista+ supports PNG-compressed 256x256 icon dir entries)
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0); // reserved
icoHeader.writeUInt16LE(1, 2); // type = 1 (ICO)
icoHeader.writeUInt16LE(1, 4); // count = 1

const icoEntry = Buffer.alloc(16);
icoEntry[0] = 0; // 256px width
icoEntry[1] = 0; // 256px height
icoEntry[2] = 0;
icoEntry[3] = 0;
icoEntry.writeUInt16LE(1, 4); // planes
icoEntry.writeUInt16LE(32, 6); // bpp
icoEntry.writeUInt32LE(png.length, 8);
icoEntry.writeUInt32LE(22, 12); // offset

const ico = Buffer.concat([icoHeader, icoEntry, png]);

fs.mkdirSync('resources', { recursive: true });
fs.writeFileSync(path.join('resources', 'icon.png'), png);
fs.writeFileSync(path.join('resources', 'icon.ico'), ico);
console.log('Generated resources/icon.png and resources/icon.ico');
