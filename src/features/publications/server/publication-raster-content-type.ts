const rasterSignatures = [
  {
    contentType: "image/png",
    signature: [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10],
  },
  { contentType: "image/jpeg", signature: [0xff, 0xd8, 0xff] },
  { contentType: "image/gif", signature: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] },
  { contentType: "image/gif", signature: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] },
  { contentType: "image/bmp", signature: [0x42, 0x4d] },
  { contentType: "image/tiff", signature: [0x49, 0x49, 42, 0] },
  { contentType: "image/tiff", signature: [0x4d, 0x4d, 0, 42] },
  { contentType: "image/tiff", signature: [0x49, 0x49, 43, 0, 8, 0, 0, 0] },
  { contentType: "image/tiff", signature: [0x4d, 0x4d, 0, 43, 0, 8, 0, 0] },
] as const;

function matchesAscii(bytes: Uint8Array, offset: number, text: string) {
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.charCodeAt(index)) return false;
  }
  return true;
}

function isAvif(bytes: Uint8Array) {
  if (bytes.length < 16 || !matchesAscii(bytes, 4, "ftyp")) return false;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = view.getUint32(0);
  let majorBrand = 8;
  if (end === 1) {
    if (bytes.length < 24 || view.getUint32(8) !== 0) return false;
    end = view.getUint32(12);
    majorBrand = 16;
  }
  if (end < majorBrand + 8 || end > bytes.length) return false;

  if (
    matchesAscii(bytes, majorBrand, "avif") ||
    matchesAscii(bytes, majorBrand, "avis")
  )
    return true;
  // The four bytes after the major brand are the version field.
  for (let offset = majorBrand + 8; offset + 4 <= end; offset += 4) {
    if (
      matchesAscii(bytes, offset, "avif") ||
      matchesAscii(bytes, offset, "avis")
    )
      return true;
  }
  return false;
}

export function detectRasterContentType(bytes: Uint8Array) {
  for (const { contentType, signature } of rasterSignatures) {
    if (signature.every((value, index) => bytes[index] === value)) {
      return contentType;
    }
  }
  if (matchesAscii(bytes, 0, "RIFF") && matchesAscii(bytes, 8, "WEBPVP")) {
    return "image/webp";
  }
  if (isAvif(bytes)) return "image/avif";
  return undefined;
}
