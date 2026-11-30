import { inflateSync, deflateSync } from "node:zlib";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
} from "pdf-lib";

export interface ExtractedPdfImage {
  pageNumber: number;
  figureIndex: number;
  mimeType: "image/jpeg" | "image/png";
  extension: "jpg" | "png";
  widthPx: number;
  heightPx: number;
  buffer: Buffer;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRawPixelsToPng(
  pixels: Buffer,
  width: number,
  height: number,
  channels: 1 | 3 | 4
): Buffer | null {
  const rowBytes = width * channels;
  if (pixels.length < rowBytes * height) return null;

  const colorType = channels === 1 ? 0 : channels === 3 ? 2 : 6;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rawWithFilters = Buffer.alloc((rowBytes + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const destOffset = y * (rowBytes + 1);
    rawWithFilters[destOffset] = 0; // filter type None
    pixels.copy(
      rawWithFilters,
      destOffset + 1,
      y * rowBytes,
      (y + 1) * rowBytes
    );
  }

  const compressed = deflateSync(rawWithFilters, { level: 6 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", compressed),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function getFilterNames(dict: PDFDict, context: PDFDocument["context"]): string[] {
  const filterVal = dict.get(PDFName.of("Filter"));
  if (!filterVal) return [];
  const resolved = filterVal instanceof PDFRef ? context.lookup(filterVal) : filterVal;
  if (resolved instanceof PDFName) {
    return [resolved.asString().replace(/^\//, "")];
  }
  if (resolved instanceof PDFArray) {
    const out: string[] = [];
    for (let i = 0; i < resolved.size(); i += 1) {
      const item = resolved.lookup(i);
      if (item instanceof PDFName) {
        out.push(item.asString().replace(/^\//, ""));
      }
    }
    return out;
  }
  return [];
}

function resolveNumber(dict: PDFDict, key: string, context: PDFDocument["context"]): number {
  const raw = dict.get(PDFName.of(key));
  const val = raw instanceof PDFRef ? context.lookup(raw) : raw;
  return val instanceof PDFNumber ? val.asNumber() : 0;
}

function getChannelsFromColorSpace(
  dict: PDFDict,
  context: PDFDocument["context"]
): 1 | 3 | null {
  const csRaw = dict.get(PDFName.of("ColorSpace"));
  const cs = csRaw instanceof PDFRef ? context.lookup(csRaw) : csRaw;
  if (cs instanceof PDFName) {
    const name = cs.asString();
    if (name === "/DeviceRGB") return 3;
    if (name === "/DeviceGray") return 1;
    return null;
  }
  if (cs instanceof PDFArray && cs.size() > 0) {
    const first = cs.lookup(0);
    if (first instanceof PDFName && first.asString() === "/ICCBased" && cs.size() > 1) {
      const profile = cs.lookup(1);
      if (profile instanceof PDFRawStream) {
        const n = resolveNumber(profile.dict, "N", context);
        if (n === 3) return 3;
        if (n === 1) return 1;
      }
    }
  }
  return null;
}

/**
 * Extracts original embedded raster figures (JPEG / Flate RGB & Grayscale) directly
 * from PDF XObject streams without re-rendering, distorting, or recoloring illustrations.
 */
export async function extractEmbeddedPdfImages(
  pdfBuffer: Buffer,
  maxFigures = 40
): Promise<ExtractedPdfImage[]> {
  if (maxFigures <= 0) return [];
  const results: ExtractedPdfImage[] = [];

  try {
    const pdfDoc = await PDFDocument.load(pdfBuffer, {
      ignoreEncryption: false,
      updateMetadata: false,
    });
    const pages = pdfDoc.getPages();
    const seenObjectKeys = new Set<string>();

    for (let pageIdx = 0; pageIdx < pages.length; pageIdx += 1) {
      if (results.length >= maxFigures) break;
      const page = pages[pageIdx];
      const resources = page.node.Resources();
      if (!resources) continue;

      const xObjectRaw = resources.get(PDFName.of("XObject"));
      const xObjects =
        xObjectRaw instanceof PDFRef
          ? pdfDoc.context.lookup(xObjectRaw)
          : xObjectRaw;
      if (!(xObjects instanceof PDFDict)) continue;

      let figIdxOnPage = 0;
      for (const [, value] of xObjects.entries()) {
        if (results.length >= maxFigures) break;

        const refKey = value instanceof PDFRef ? value.toString() : null;
        if (refKey && seenObjectKeys.has(refKey)) continue;

        const resolved =
          value instanceof PDFRef ? pdfDoc.context.lookup(value) : value;
        if (!(resolved instanceof PDFRawStream)) continue;

        const dict = resolved.dict;
        const subtypeRaw = dict.get(PDFName.of("Subtype"));
        const subtype =
          subtypeRaw instanceof PDFRef
            ? pdfDoc.context.lookup(subtypeRaw)
            : subtypeRaw;
        if (!(subtype instanceof PDFName) || subtype.asString() !== "/Image") {
          continue;
        }

        const width = resolveNumber(dict, "Width", pdfDoc.context);
        const height = resolveNumber(dict, "Height", pdfDoc.context);
        // Skip tiny decorative icons/bullets/spacers
        if (width < 90 || height < 90 || width > 8000 || height > 8000) {
          continue;
        }

        const filters = getFilterNames(dict, pdfDoc.context);
        const rawBytes = Buffer.from(resolved.contents);
        if (rawBytes.length === 0 || rawBytes.length > 12 * 1024 * 1024) {
          continue;
        }

        // Case 1: Native JPEG stream (DCTDecode) — preserve original bytes directly!
        if (filters.length === 1 && filters[0] === "DCTDecode") {
          if (refKey) seenObjectKeys.add(refKey);
          results.push({
            pageNumber: pageIdx + 1,
            figureIndex: figIdxOnPage,
            mimeType: "image/jpeg",
            extension: "jpg",
            widthPx: width,
            heightPx: height,
            buffer: rawBytes,
          });
          figIdxOnPage += 1;
          continue;
        }

        // Case 2: Uncompressed or FlateDecode 8-bit RGB / Grayscale image -> encode lossless PNG
        const bpc = resolveNumber(dict, "BitsPerComponent", pdfDoc.context) || 8;
        const channels = getChannelsFromColorSpace(dict, pdfDoc.context);
        if (
          bpc === 8 &&
          channels &&
          (filters.length === 0 || (filters.length === 1 && filters[0] === "FlateDecode"))
        ) {
          try {
            const pixels =
              filters.length === 1 ? inflateSync(rawBytes) : rawBytes;
            const png = encodeRawPixelsToPng(pixels, width, height, channels);
            if (png) {
              if (refKey) seenObjectKeys.add(refKey);
              results.push({
                pageNumber: pageIdx + 1,
                figureIndex: figIdxOnPage,
                mimeType: "image/png",
                extension: "png",
                widthPx: width,
                heightPx: height,
                buffer: png,
              });
              figIdxOnPage += 1;
            }
          } catch {
            // Skip malformed or predictor-encoded Flate streams safely
          }
        }
      }
    }
  } catch {
    // Non-fatal: text processing continues even if embedded image extraction fails
  }

  return results;
}
