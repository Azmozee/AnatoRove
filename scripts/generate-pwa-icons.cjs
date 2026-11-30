"use strict";

/**
 * anatoRove Official Mint Light Brand & PWA Icon Generator (Zero Dependencies)
 *
 * Strictly preserves the exact geometry, curves, proportions, negative space,
 * and anti-aliased edges of the original 1024x1024 anatoRove logo PNGs.
 *
 * Official Brand Colors:
 *  - Mint Light App Icon Background: #EAF9E7
 *  - Mint Light App Icon Symbol:     #013237
 *  - Light Mode Transparent Logo:    #013237
 *  - Dark Mode Transparent Logo:     #EAF9E7
 */

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const ROOT = process.cwd();
const ORIGINALS_DIR = path.join(ROOT, "assets", "logo", "originals");
const LOGO_DIR = path.join(ROOT, "assets", "logo");
const PUBLIC_DIR = path.join(ROOT, "public");
const OUT_DIR = path.join(PUBLIC_DIR, "icons");

const SRC_TRANSPARENT = path.join(
  ORIGINALS_DIR,
  "anatorove-logo-light-teal-transparent.png"
);
const SRC_APP_ICON = path.join(ORIGINALS_DIR, "anatorove-logo-app-icon.png");

const MINT_BG = [0xea, 0xf9, 0xe7]; // #EAF9E7
const DEEP_INK = [0x01, 0x32, 0x37]; // #013237

fs.mkdirSync(OUT_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Pure-Node PNG Decoder (8-bit RGBA)
// ---------------------------------------------------------------------------
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== sig[i]) {
      throw new Error(`Invalid PNG signature: ${filePath}`);
    }
  }

  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idats = [];

  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") {
      idats.push(data);
    } else if (type === "IEND") {
      break;
    }
    pos += 12 + len;
  }

  if (bitDepth !== 8 || colorType !== 6) {
    throw new Error(
      `Unsupported PNG format (${bitDepth}-bit, colorType=${colorType}) in ${filePath}`
    );
  }

  const raw = zlib.inflateSync(Buffer.concat(idats));
  const rgba = Buffer.alloc(width * height * 4);
  const stride = width * 4;

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowOff = y * (stride + 1) + 1;
    const outOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowOff + x];
      const a = x >= 4 ? rgba[outOff + x - 4] : 0;
      const b = y > 0 ? rgba[outOff - stride + x] : 0;
      const c = x >= 4 && y > 0 ? rgba[outOff - stride + x - 4] : 0;
      let res = val;
      if (filter === 1) res = (val + a) & 255;
      else if (filter === 2) res = (val + b) & 255;
      else if (filter === 3) res = (val + ((a + b) >> 1)) & 255;
      else if (filter === 4) res = (val + paeth(a, b, c)) & 255;
      rgba[outOff + x] = res;
    }
  }

  return { width, height, rgba };
}

// ---------------------------------------------------------------------------
// Pure-Node PNG Encoder (8-bit RGBA, level 9 deflate)
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Pure-Node Multi-Resolution ICO Encoder (embeds crisp PNG frames)
// ---------------------------------------------------------------------------
function encodeIco(pngFrames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(pngFrames.length, 4);

  const dirEntries = [];
  let offset = 6 + pngFrames.length * 16;

  for (const frame of pngFrames) {
    const entry = Buffer.alloc(16);
    entry[0] = frame.size >= 256 ? 0 : frame.size;
    entry[1] = frame.size >= 256 ? 0 : frame.size;
    entry[2] = 0; // color palette
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(frame.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += frame.png.length;
  }

  return Buffer.concat([
    header,
    ...dirEntries,
    ...pngFrames.map((f) => f.png),
  ]);
}

// ---------------------------------------------------------------------------
// Premultiplied Area-Averaged Resampling (smooth anti-aliased downscaling)
// ---------------------------------------------------------------------------
function resizeRgbaPremultiplied(src, srcW, srcH, dstW, dstH) {
  const dst = Buffer.alloc(dstW * dstH * 4);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  for (let y = 0; y < dstH; y++) {
    const sy0 = y * scaleY;
    const sy1 = (y + 1) * scaleY;
    const iy0 = Math.floor(sy0);
    const iy1 = Math.min(srcH - 1, Math.ceil(sy1) - 1);

    for (let x = 0; x < dstW; x++) {
      const sx0 = x * scaleX;
      const sx1 = (x + 1) * scaleX;
      const ix0 = Math.floor(sx0);
      const ix1 = Math.min(srcW - 1, Math.ceil(sx1) - 1);

      let sumA = 0;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumWeight = 0;

      for (let sy = iy0; sy <= iy1; sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        if (wy <= 0) continue;
        const rowOffset = sy * srcW * 4;

        for (let sx = ix0; sx <= ix1; sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          if (wx <= 0) continue;
          const w = wx * wy;
          const idx = rowOffset + sx * 4;
          const a = src[idx + 3] / 255;
          sumWeight += w;
          sumA += a * w;
          sumR += src[idx] * a * w;
          sumG += src[idx + 1] * a * w;
          sumB += src[idx + 2] * a * w;
        }
      }

      const outIdx = (y * dstW + x) * 4;
      if (sumWeight > 0 && sumA > 1e-6) {
        const outA = sumA / sumWeight;
        dst[outIdx] = Math.min(255, Math.round(sumR / sumA));
        dst[outIdx + 1] = Math.min(255, Math.round(sumG / sumA));
        dst[outIdx + 2] = Math.min(255, Math.round(sumB / sumA));
        dst[outIdx + 3] = Math.min(255, Math.round(outA * 255));
      }
    }
  }

  return dst;
}

/**
 * Recolors a transparent 1024x1024 original symbol PNG while preserving
 * 100% of its original anti-aliased alpha channel.
 */
function recolorTransparent(srcRgba, width, height, rgb) {
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height * 4; i += 4) {
    const a = srcRgba[i + 3];
    if (a > 0) {
      out[i] = rgb[0];
      out[i + 1] = rgb[1];
      out[i + 2] = rgb[2];
      out[i + 3] = a;
    }
  }
  return out;
}

/**
 * Crops the transparent symbol tightly to a centered square with minimal margin
 * so it sits optically aligned beside the navbar wordmark.
 */
function cropSquareSymbol(srcRgba, srcW, srcH, marginRatio = 0.04) {
  let minX = srcW;
  let minY = srcH;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      if (srcRgba[(y * srcW + x) * 4 + 3] > 2) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const maxDim = Math.max(bw, bh);
  const pad = Math.round(maxDim * marginRatio);
  const boxSize = maxDim + pad * 2;
  const out = Buffer.alloc(boxSize * boxSize * 4);

  const offsetX = Math.floor((boxSize - bw) / 2);
  const offsetY = Math.floor((boxSize - bh) / 2);

  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const sIdx = ((minY + y) * srcW + (minX + x)) * 4;
      const dIdx = ((offsetY + y) * boxSize + (offsetX + x)) * 4;
      out[dIdx] = srcRgba[sIdx];
      out[dIdx + 1] = srcRgba[sIdx + 1];
      out[dIdx + 2] = srcRgba[sIdx + 2];
      out[dIdx + 3] = srcRgba[sIdx + 3];
    }
  }

  return { width: boxSize, height: boxSize, rgba: out };
}

/**
 * Recolors the original 1024x1024 app icon directly (preserving exact outer squircle
 * silhouette AND exact inner symbol proportions, curves, and anti-aliasing!).
 * In the original app icon:
 *  - outer background pixels are solid dark teal (~[9, 108, 100])
 *  - inner symbol pixels are solid white ([255, 255, 255])
 *  - anti-aliased inner edge is a linear blend between teal and white
 *  - outer squircle edge uses the PNG alpha channel.
 */
function recolorOriginalAppIconToMintLight(srcRgba, width, height) {
  const out = Buffer.alloc(width * height * 4);
  // Sample exact teal background RGB from interior near top-center (x=512, y=60)
  const sampleIdx = (60 * width + 512) * 4;
  const origBgR = srcRgba[sampleIdx];
  const origBgG = srcRgba[sampleIdx + 1];
  const origBgB = srcRgba[sampleIdx + 2];

  // Distance vector from original teal background to white symbol (255,255,255)
  const dR = 255 - origBgR;
  const dG = 255 - origBgG;
  const dB = 255 - origBgB;
  const dLenSq = dR * dR + dG * dG + dB * dB;

  for (let i = 0; i < width * height * 4; i += 4) {
    const a = srcRgba[i + 3];
    if (a === 0) continue;

    // Project pixel color onto [origBg -> white] to recover exact anti-aliased symbol coverage t in [0, 1]
    const vR = srcRgba[i] - origBgR;
    const vG = srcRgba[i + 1] - origBgG;
    const vB = srcRgba[i + 2] - origBgB;
    let t = (vR * dR + vG * dG + vB * dB) / dLenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;

    out[i] = Math.round(MINT_BG[0] * (1 - t) + DEEP_INK[0] * t);
    out[i + 1] = Math.round(MINT_BG[1] * (1 - t) + DEEP_INK[1] * t);
    out[i + 2] = Math.round(MINT_BG[2] * (1 - t) + DEEP_INK[2] * t);
    out[i + 3] = a;
  }

  return out;
}

/**
 * Composes a full-bleed flat square Mint Light icon (NO baked-in rounded corners!)
 * using the exact original transparent symbol scaled cleanly inside a safe zone.
 */
function composeFullBleedMintIcon(croppedSymbol, size, symbolScale) {
  const targetSymSize = Math.max(1, Math.round(size * symbolScale));
  const scaledSym = resizeRgbaPremultiplied(
    croppedSymbol.rgba,
    croppedSymbol.width,
    croppedSymbol.height,
    targetSymSize,
    targetSymSize
  );

  const out = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size * 4; i += 4) {
    out[i] = MINT_BG[0];
    out[i + 1] = MINT_BG[1];
    out[i + 2] = MINT_BG[2];
    out[i + 3] = 255;
  }

  const offX = Math.floor((size - targetSymSize) / 2);
  const offY = Math.floor((size - targetSymSize) / 2);

  for (let y = 0; y < targetSymSize; y++) {
    for (let x = 0; x < targetSymSize; x++) {
      const sIdx = (y * targetSymSize + x) * 4;
      const t = scaledSym[sIdx + 3] / 255;
      if (t <= 0) continue;
      const dIdx = ((offY + y) * size + (offX + x)) * 4;
      out[dIdx] = Math.round(MINT_BG[0] * (1 - t) + DEEP_INK[0] * t);
      out[dIdx + 1] = Math.round(MINT_BG[1] * (1 - t) + DEEP_INK[1] * t);
      out[dIdx + 2] = Math.round(MINT_BG[2] * (1 - t) + DEEP_INK[2] * t);
      out[dIdx + 3] = 255;
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// Generate All Official Mint Light Brand Assets & PWA Icons
// ---------------------------------------------------------------------------
const origTransparent = decodePng(SRC_TRANSPARENT);
const origAppIcon = decodePng(SRC_APP_ICON);

// 1. High-res 1024x1024 master assets in assets/logo/
const lightMaster1024 = recolorTransparent(
  origTransparent.rgba,
  origTransparent.width,
  origTransparent.height,
  DEEP_INK
);
const darkMaster1024 = recolorTransparent(
  origTransparent.rgba,
  origTransparent.width,
  origTransparent.height,
  MINT_BG
);
const mintAppIcon1024 = recolorOriginalAppIconToMintLight(
  origAppIcon.rgba,
  origAppIcon.width,
  origAppIcon.height
);

fs.writeFileSync(
  path.join(LOGO_DIR, "anatorove-logo-light-transparent.png"),
  encodePng(1024, 1024, lightMaster1024)
);
fs.writeFileSync(
  path.join(LOGO_DIR, "anatorove-logo-dark-transparent.png"),
  encodePng(1024, 1024, darkMaster1024)
);
fs.writeFileSync(
  path.join(LOGO_DIR, "anatorove-logo-mint-light-app-icon.png"),
  encodePng(1024, 1024, mintAppIcon1024)
);

// 2. Crisp Transparent Navigation Logos (256x256 tightly cropped for Retina nav header)
const croppedLight = cropSquareSymbol(lightMaster1024, 1024, 1024, 0.03);
const croppedDark = cropSquareSymbol(darkMaster1024, 1024, 1024, 0.03);

fs.writeFileSync(
  path.join(OUT_DIR, "logo-light.png"),
  encodePng(
    256,
    256,
    resizeRgbaPremultiplied(
      croppedLight.rgba,
      croppedLight.width,
      croppedLight.height,
      256,
      256
    )
  )
);
fs.writeFileSync(
  path.join(OUT_DIR, "logo-dark.png"),
  encodePng(
    256,
    256,
    resizeRgbaPremultiplied(
      croppedDark.rgba,
      croppedDark.width,
      croppedDark.height,
      256,
      256
    )
  )
);

// 3. Standard Mint Light Icons (all required sizes)
// Favicons & "any" PWA icons use exact recolored original squircle app icon;
// Apple Touch Icon (180x180) uses full-bleed Mint Light square (iOS applies its own corner mask).
const standardSizes = [16, 32, 48, 96, 144, 192, 512];
const icoFrames = [];

for (const size of standardSizes) {
  const resized = resizeRgbaPremultiplied(
    mintAppIcon1024,
    1024,
    1024,
    size,
    size
  );
  const png = encodePng(size, size, resized);
  fs.writeFileSync(path.join(OUT_DIR, `icon-${size}.png`), png);
  if (size === 16 || size === 32 || size === 48) {
    icoFrames.push({ size, png });
  }
}

// Apple Touch Icon (180x180, full-bleed flat #EAF9E7 square, 66% centered symbol)
const apple180 = composeFullBleedMintIcon(croppedLight, 180, 0.66);
fs.writeFileSync(path.join(OUT_DIR, "icon-180.png"), encodePng(180, 180, apple180));

// Multi-resolution favicon.ico (16x16, 32x32, 48x48)
fs.writeFileSync(path.join(PUBLIC_DIR, "favicon.ico"), encodeIco(icoFrames));

// 4. Separate Maskable PWA Icons (full-bleed #EAF9E7 square, NO rounded corners, generous 21% safe-area padding -> 58% symbol)
for (const size of [192, 512]) {
  const maskableRgba = composeFullBleedMintIcon(croppedLight, size, 0.58);
  fs.writeFileSync(
    path.join(OUT_DIR, `icon-maskable-${size}.png`),
    encodePng(size, size, maskableRgba)
  );
}

console.log(
  "Generated Mint Light brand assets in assets/logo/, public/favicon.ico, and public/icons/:\n" +
    "  - logo-light.png (#013237 transparent, 256x256)\n" +
    "  - logo-dark.png (#EAF9E7 transparent, 256x256)\n" +
    "  - icon-16, 32, 48, 96, 144, 180 (apple), 192, 512 (.png)\n" +
    "  - icon-maskable-192.png, icon-maskable-512.png (full-bleed safe-area)\n" +
    "  - public/favicon.ico (16/32/48 multi-res)"
);
