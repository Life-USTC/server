// Return the byte after the first main image's EOI. A photo may have a
// thumbnail inside an APP segment, several progressive scans and a trailer.
// This checks framing, not the compressed pixel data.
export function publicationJpegEnd(bytes: Uint8Array): number | undefined {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return;
  let pos = 2;
  let inScan = false;
  let sawFrame = false;
  let sawScan = false;
  while (pos < bytes.length) {
    if (inScan) {
      pos = bytes.indexOf(0xff, pos);
      if (pos < 0) return;
    }
    if (bytes[pos] !== 0xff) return;
    while (bytes[pos] === 0xff) pos++;
    const marker = bytes[pos++];
    // Escaped FF and restart markers are part of the scan.
    if (inScan && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7)))
      continue;
    if (marker === 0xd9) return sawScan ? pos : undefined;
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd8)) return;
    if (pos + 2 > bytes.length) return;
    const length = bytes[pos] * 256 + bytes[pos + 1];
    if (length < 2 || pos + length > bytes.length) return;
    if (
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      if (length < 11 || length !== 8 + 3 * bytes[pos + 7]) return;
      sawFrame = true;
    }
    inScan = marker === 0xda;
    if (inScan) {
      if (!sawFrame || length < 8 || length !== 6 + 2 * bytes[pos + 2]) return;
      sawScan = true;
    }
    pos += length;
  }
}
