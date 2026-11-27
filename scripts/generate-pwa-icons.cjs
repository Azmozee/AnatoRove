"use strict";
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const OUT_DIR = path.join(process.cwd(), "public", "icons");
fs.mkdirSync(OUT_DIR, { recursive: true });

// anatoRove AR Paw Monogram geometry (100x100 normalized viewBox)
const TOES = [
  { cx: 16.5, cy: 40.5, rx: 6.8, ry: 9.8, rot: -24 },
  { cx: 37.8, cy: 23.5, rx: 7.4, ry: 10.8, rot: -8 },
  { cx: 62.2, cy: 23.5, rx: 7.4, ry: 10.8, rot: 8 },
  { cx: 83.5, cy: 40.5, rx: 6.8, ry: 9.8, rot: 24 },
];

const PAD_OUTER =
  "M 49.5 39.5 " +
  "C 59.8 39.5 67.6 45.8 68.0 54.4 " +
  "C 68.3 60.2 65.8 64.2 63.0 66.4 " +
  "C 61.6 67.5 61.8 68.3 63.4 69.2 " +
  "C 69.6 72.6 74.8 77.0 77.6 82.0 " +
  "C 79.8 86.0 76.6 90.5 71.0 90.5 " +
  "C 67.0 90.5 64.2 88.2 61.4 84.2 " +
  "C 57.6 78.8 54.0 75.8 48.5 75.8 " +
  "C 42.8 75.8 39.0 78.8 35.0 84.2 " +
  "C 32.2 88.2 29.4 90.5 25.4 90.5 " +
  "C 19.6 90.5 16.8 85.4 19.4 79.8 " +
  "C 24.8 68.0 32.8 52.0 40.6 43.8 " +
  "C 43.2 41.0 46.0 39.5 49.5 39.5 Z";

const PAD_COUNTER =
  "M 48.6 50.2 " +
  "C 52.0 50.2 56.2 53.6 56.0 58.0 " +
  "C 55.8 61.6 53.0 63.6 48.6 63.6 " +
  "L 42.4 63.6 " +
  "C 39.2 63.6 38.0 61.4 39.6 58.4 " +
  "C 41.2 55.4 43.4 52.6 45.2 51.2 " +
  "C 46.2 50.4 47.4 50.2 48.6 50.2 Z";

// Write crisp SVG app icon with the AR Paw Monogram centered on brand teal #0f766e
const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" rx="112" fill="#0f766e"/>
  <g transform="translate(66 66) scale(3.8)" fill="#ffffff">
    <ellipse cx="16.5" cy="40.5" rx="6.8" ry="9.8" transform="rotate(-24 16.5 40.5)"/>
    <ellipse cx="37.8" cy="23.5" rx="7.4" ry="10.8" transform="rotate(-8 37.8 23.5)"/>
    <ellipse cx="62.2" cy="23.5" rx="7.4" ry="10.8" transform="rotate(8 62.2 23.5)"/>
    <ellipse cx="83.5" cy="40.5" rx="6.8" ry="9.8" transform="rotate(24 83.5 40.5)"/>
    <path fill-rule="evenodd" clip-rule="evenodd" d="M49.5 39.5C59.8 39.5 67.6 45.8 68 54.4C68.3 60.2 65.8 64.2 63 66.4C61.6 67.5 61.8 68.3 63.4 69.2C69.6 72.6 74.8 77 77.6 82C79.8 86 76.6 90.5 71 90.5C67 90.5 64.2 88.2 61.4 84.2C57.6 78.8 54 75.8 48.5 75.8C42.8 75.8 39 78.8 35 84.2C32.2 88.2 29.4 90.5 25.4 90.5C19.6 90.5 16.8 85.4 19.4 79.8C24.8 68 32.8 52 40.6 43.8C43.2 41 46 39.5 49.5 39.5ZM48.6 50.2C47.4 50.2 46.2 50.4 45.2 51.2C43.4 52.6 41.2 55.4 39.6 58.4C38 61.4 39.2 63.6 42.4 63.6H48.6C53 63.6 55.8 61.6 56 58C56.2 53.6 52 50.2 48.6 50.2Z"/>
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

function samplePath(d, steps = 32) {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)/g) || [];
  let i = 0;
  const polys = [];
  let cur = [];
  let x = 0,
    y = 0,
    sx = 0,
    sy = 0;
  let cmd = "";
  const num = () => parseFloat(tokens[i++]);

  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) {
      cmd = tokens[i++];
    }
    if (cmd === "M") {
      if (cur.length > 2) polys.push(cur);
      x = num();
      y = num();
      sx = x;
      sy = y;
      cur = [[x, y]];
      cmd = "L";
    } else if (cmd === "L") {
      x = num();
      y = num();
      cur.push([x, y]);
    } else if (cmd === "C") {
      const x1 = num(),
        y1 = num(),
        x2 = num(),
        y2 = num(),
        x3 = num(),
        y3 = num();
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const u = 1 - t;
        const px =
          u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
        const py =
          u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
        cur.push([px, py]);
      }
      x = x3;
      y = y3;
    } else if (cmd === "Z" || cmd === "z") {
      if (cur.length > 2) polys.push(cur);
      cur = [];
      x = sx;
      y = sy;
      cmd = "";
    }
  }
  if (cur.length > 2) polys.push(cur);
  return polys;
}

function makeEllipsePoly(cx, cy, rx, ry, angleDeg, steps = 48) {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const poly = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const lx = rx * Math.cos(a);
    const ly = ry * Math.sin(a);
    poly.push([cx + lx * cos - ly * sin, cy + lx * sin + ly * cos]);
  }
  return poly;
}

function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0],
      yi = poly[i][1];
    const xj = poly[j][0],
      yj = poly[j][1];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

const SHAPES = [
  ...TOES.map((t) => ({ polys: [makeEllipsePoly(t.cx, t.cy, t.rx, t.ry, t.rot)] })),
  { polys: [...samplePath(PAD_OUTER, 36), ...samplePath(PAD_COUNTER, 28)] },
];

function pointInMark(u, v) {
  for (let s = 0; s < SHAPES.length; s++) {
    const polys = SHAPES[s].polys;
    let count = 0;
    for (let p = 0; p < polys.length; p++) {
      if (pointInPoly(u, v, polys[p])) count++;
    }
    if (count % 2 === 1) return true;
  }
  return false;
}

function renderIcon(size, maskable) {
  const buf = Buffer.alloc(size * size * 4);
  const bgR = 15,
    bgG = 118,
    bgB = 110; // #0f766e
  const fgR = 255,
    fgG = 255,
    fgB = 255; // #ffffff
  const pad = maskable ? 0.2 : 0.13;
  const radius = maskable ? 0 : size * 0.21875; // 112 / 512
  const scale = 1 - pad * 2;
  const samples = 4;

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

      let fg = 0;
      if (alphaBg > 0) {
        let hits = 0;
        for (let sy = 0; sy < samples; sy++) {
          const py = (y + (sy + 0.5) / samples) / size;
          const v = ((py - pad) / scale) * 100;
          if (v < 8 || v > 95) continue;
          for (let sx = 0; sx < samples; sx++) {
            const px = (x + (sx + 0.5) / samples) / size;
            const u = ((px - pad) / scale) * 100;
            if (u < 6 || u > 94) continue;
            if (pointInMark(u, v)) hits++;
          }
        }
        fg = hits / (samples * samples);
      }

      const r = Math.round(bgR * (1 - fg) + fgR * fg);
      const g = Math.round(bgG * (1 - fg) + fgG * fg);
      const b = Math.round(bgB * (1 - fg) + fgB * fg);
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
console.log(
  "Generated PWA icons in public/icons/: icon.svg, icon-192.png, icon-512.png, icon-maskable-512.png"
);
