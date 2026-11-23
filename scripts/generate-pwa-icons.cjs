"use strict";
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const OUT_DIR = path.join(process.cwd(), "public", "icons");
fs.mkdirSync(OUT_DIR, { recursive: true });

// Write crisp SVG matching Figma's anatoRove teal botanical/anatomical mark
const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" rx="112" fill="#0f766e"/>
  <g fill="none" stroke="#ffffff" stroke-width="26" stroke-linecap="round" stroke-linejoin="round">
    <path d="M132 380 C142 224 234 134 384 128 C374 274 288 366 132 380 Z"/>
    <path d="M132 380 L344 168"/>
    <path d="M214 298 L214 226"/>
    <path d="M266 246 L336 246"/>
  </g>
</svg>
`;
fs.writeFileSync(path.join(OUT_DIR, "icon.svg"), svgContent, "utf8");

// Pure Node PNG encoder (no native deps)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function renderIcon(size, maskable) {
  const buf = Buffer.alloc(size * size * 4);
  const bgR = 15, bgG = 118, bgB = 110; // #0f766e
  const accentR = 230, accentG = 244, accentB = 241; // #e6f4f1
  const pad = maskable ? 0.16 : 0.0;
  const radius = maskable ? 0 : size * 0.22;

  // Pre-sample leaf curve points in normalized [0, 1] coordinates
  const scale = 1 - pad * 2;
  const mapCoord = (v) => (pad + v * scale) * size;
  const upperArc = [];
  const lowerArc = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    // Cubic Bezier upper edge: (0.26,0.74) -> (0.28,0.44), (0.46,0.26) -> (0.75,0.25)
    const u = 1 - t;
    const ux =
      u * u * u * 0.26 +
      3 * u * u * t * 0.28 +
      3 * u * t * t * 0.46 +
      t * t * t * 0.75;
    const uy =
      u * u * u * 0.74 +
      3 * u * u * t * 0.44 +
      3 * u * t * t * 0.26 +
      t * t * t * 0.25;
    upperArc.push([mapCoord(ux), mapCoord(uy)]);

    // Lower edge: (0.75,0.25) -> (0.73,0.54), (0.56,0.72) -> (0.26,0.74)
    const lx =
      u * u * u * 0.75 +
      3 * u * u * t * 0.73 +
      3 * u * t * t * 0.56 +
      t * t * t * 0.26;
    const ly =
      u * u * u * 0.25 +
      3 * u * u * t * 0.54 +
      3 * u * t * t * 0.72 +
      t * t * t * 0.74;
    lowerArc.push([mapCoord(lx), mapCoord(ly)]);
  }

  const segments = [];
  for (let i = 0; i < upperArc.length - 1; i++) {
    segments.push([...upperArc[i], ...upperArc[i + 1]]);
    segments.push([...lowerArc[i], ...lowerArc[i + 1]]);
  }
  // Central vein & side veins
  segments.push([mapCoord(0.26), mapCoord(0.74), mapCoord(0.68), mapCoord(0.32)]);
  segments.push([mapCoord(0.42), mapCoord(0.58), mapCoord(0.42), mapCoord(0.44)]);
  segments.push([mapCoord(0.52), mapCoord(0.48), mapCoord(0.65), mapCoord(0.48)]);

  const strokeRadius = size * 0.028 * scale;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let alphaBg = 1;
      if (radius > 0) {
        const dx = Math.max(radius - x, 0, x - (size - 1 - radius));
        const dy = Math.max(radius - y, 0, y - (size - 1 - radius));
        const d = Math.hypot(dx, dy);
        if (d > radius + 0.5) alphaBg = 0;
        else if (d > radius - 0.5) alphaBg = radius + 0.5 - d;
      }

      let minDist = Infinity;
      for (let i = 0; i < segments.length; i++) {
        const s = segments[i];
        const d = distToSegment(x + 0.5, y + 0.5, s[0], s[1], s[2], s[3]);
        if (d < minDist) minDist = d;
      }

      let fg = 0;
      if (minDist <= strokeRadius - 0.75) fg = 1;
      else if (minDist < strokeRadius + 0.75) fg = (strokeRadius + 0.75 - minDist) / 1.5;

      const r = Math.round(bgR * (1 - fg) + accentR * fg);
      const g = Math.round(bgG * (1 - fg) + accentG * fg);
      const b = Math.round(bgB * (1 - fg) + accentB * fg);
      const a = Math.round(alphaBg * 255);

      const idx = (y * size + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }

  return encodePng(size, size, buf);
}

fs.writeFileSync(path.join(OUT_DIR, "icon-192.png"), renderIcon(192, false));
fs.writeFileSync(path.join(OUT_DIR, "icon-512.png"), renderIcon(512, false));
fs.writeFileSync(path.join(OUT_DIR, "icon-maskable-512.png"), renderIcon(512, true));
console.log("Generated PWA icons in public/icons/: icon.svg, icon-192.png, icon-512.png, icon-maskable-512.png");
