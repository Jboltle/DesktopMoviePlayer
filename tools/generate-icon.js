'use strict';

/*
 * Generates build/icon.png with zero external dependencies.
 * Draws an on-brand "cinema" mark (amber play triangle inside a film-reel
 * sprocket ring on a near-black background) into a raw RGBA buffer and encodes
 * it as a PNG by hand (IHDR/IDAT/IEND chunks + CRC32, deflate via zlib core).
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 1024;
const SAMPLES_PER_AXIS = 3; // 3x3 supersampling for smooth edges

const BACKGROUND = [0x0b, 0x0c, 0x0f];
const AMBER = [0xe3, 0xa9, 0x4b];

const CENTER = SIZE / 2;
const RING_OUTER = 420;
const RING_INNER = 320;
const SPROCKET_COUNT = 8;
const SPROCKET_RING_RADIUS = (RING_OUTER + RING_INNER) / 2;
const SPROCKET_RADIUS = 34;
const HUB_RADIUS = 250;

const TRIANGLE = [
  [CENTER - 96, CENTER - 132],
  [CENTER - 96, CENTER + 132],
  [CENTER + 150, CENTER],
];

function distance(x, y, cx, cy) {
  return Math.hypot(x - cx, y - cy);
}

function inSprocketHole(x, y) {
  for (let i = 0; i < SPROCKET_COUNT; i += 1) {
    const angle = (i / SPROCKET_COUNT) * Math.PI * 2;
    const cx = CENTER + Math.cos(angle) * SPROCKET_RING_RADIUS;
    const cy = CENTER + Math.sin(angle) * SPROCKET_RING_RADIUS;
    if (distance(x, y, cx, cy) <= SPROCKET_RADIUS) {
      return true;
    }
  }
  return false;
}

function inRing(x, y) {
  const r = distance(x, y, CENTER, CENTER);
  if (r > RING_OUTER || r < RING_INNER) {
    return false;
  }
  return !inSprocketHole(x, y);
}

function sign(ax, ay, bx, by, cx, cy) {
  return (ax - cx) * (by - cy) - (bx - cx) * (ay - cy);
}

function inTriangle(x, y) {
  const [a, b, c] = TRIANGLE;
  const d1 = sign(x, y, a[0], a[1], b[0], b[1]);
  const d2 = sign(x, y, b[0], b[1], c[0], c[1]);
  const d3 = sign(x, y, c[0], c[1], a[0], a[1]);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

function inHub(x, y) {
  return distance(x, y, CENTER, CENTER) <= HUB_RADIUS;
}

function isAmber(x, y) {
  if (inTriangle(x, y)) {
    return true;
  }
  if (inHub(x, y)) {
    return false;
  }
  return inRing(x, y);
}

function buildRgbaBuffer() {
  const buffer = Buffer.alloc(SIZE * SIZE * 4);
  const step = 1 / SAMPLES_PER_AXIS;
  const totalSamples = SAMPLES_PER_AXIS * SAMPLES_PER_AXIS;

  for (let py = 0; py < SIZE; py += 1) {
    for (let px = 0; px < SIZE; px += 1) {
      let amberHits = 0;
      for (let sy = 0; sy < SAMPLES_PER_AXIS; sy += 1) {
        for (let sx = 0; sx < SAMPLES_PER_AXIS; sx += 1) {
          const x = px + (sx + 0.5) * step;
          const y = py + (sy + 0.5) * step;
          if (isAmber(x, y)) {
            amberHits += 1;
          }
        }
      }
      const t = amberHits / totalSamples;
      const offset = (py * SIZE + px) * 4;
      buffer[offset] = Math.round(BACKGROUND[0] + (AMBER[0] - BACKGROUND[0]) * t);
      buffer[offset + 1] = Math.round(BACKGROUND[1] + (AMBER[1] - BACKGROUND[1]) * t);
      buffer[offset + 2] = Math.round(BACKGROUND[2] + (AMBER[2] - BACKGROUND[2]) * t);
      buffer[offset + 3] = 0xff;
    }
  }
  return buffer;
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
  for (let y = 0; y < SIZE; y += 1) {
    const rawRowStart = y * (SIZE * 4 + 1);
    raw[rawRowStart] = 0; // filter type: none
    rgba.copy(raw, rawRowStart + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function main() {
  const outDir = path.join(__dirname, '..', 'build');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'icon.png');
  const png = encodePng(buildRgbaBuffer());
  fs.writeFileSync(outPath, png);
  process.stdout.write(`Wrote ${outPath} (${SIZE}x${SIZE}, ${png.length} bytes)\n`);
}

main();
