import { buildContentDisposition } from "@/features/uploads/lib/upload-utils";
import type { PublicationObjectKind } from "@/generated/prisma/enums";
import type { PublicPublicationObject } from "./publication-public-read-service";

const office = "application/vnd.openxmlformats-officedocument.";
const extensions = new Map([
  ["application/pdf", ".pdf"],
  ["text/plain", ".txt"],
  ["text/csv", ".csv"],
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["image/gif", ".gif"],
  ["video/mp4", ".mp4"],
  ["audio/mpeg", ".mp3"],
  ["application/msword", ".doc"],
  ["application/vnd.ms-excel", ".xls"],
  ["application/vnd.ms-powerpoint", ".ppt"],
  [`${office}wordprocessingml.document`, ".docx"],
  [`${office}spreadsheetml.sheet`, ".xlsx"],
  [`${office}presentationml.presentation`, ".pptx"],
  ["application/rtf", ".rtf"],
  ["application/zip", ".zip"],
  ["application/vnd.rar", ".rar"],
  ["application/x-rar-compressed", ".rar"],
]);

const legacyLabels = new Set([
  "text/plain",
  "application/octet-stream",
  "application/pdf",
  "application/msword",
  "application/vnd.ms-excel",
  "application/vnd.ms-powerpoint",
]);

// These facts belong to immutable bytes. They contain no article names,
// source URLs or access decisions.
const inspectedExtensions = new Map<string, string>();

export function publicationExtension(asset: PublicPublicationObject) {
  const { contentType, filename, sourceUrl } = asset;
  const inspected = inspectedExtensions.get(asset.sha256);
  if (inspected !== undefined) return inspected;
  // A manifest can carry a corrected suffix while the immutable object's
  // original MIME label is still stale. Downloads independently probe bytes.
  if (filename && legacyLabels.has(contentType)) {
    const corrected = /^[a-f0-9]{64}(\.(?:docx|xlsx|pptx|rtf|mp4))$/i.exec(
      filename,
    );
    if (corrected) return corrected[1].toLowerCase();
  }
  const extension = extensions.get(contentType);
  // If a legacy probe was unavailable, the source may still name the newer format.
  if (
    sourceUrl &&
    extension &&
    [".doc", ".xls", ".ppt"].includes(extension) &&
    URL.parse(sourceUrl)?.pathname.toLowerCase().endsWith(`${extension}x`)
  )
    return `${extension}x`;
  return extension ?? "";
}

const zipHeader = "PK\x03\x04";

function officeExtension(data: string, fallback: string) {
  // Match names in ZIP local headers. A substring in compressed data or an
  // arbitrary ZIP is not enough to select an Office application.
  const formats = new Set<string>();
  let packaged = false;
  for (
    let i = 0;
    i >= 0 && i + 30 <= data.length;
    i = data.indexOf(zipHeader, i + 30)
  ) {
    const length = data.charCodeAt(i + 26) | (data.charCodeAt(i + 27) << 8);
    if (i + 30 + length > data.length) break;
    const name = data.slice(i + 30, i + 30 + length);
    if (name === "[Content_Types].xml" || name.startsWith("docProps/")) {
      packaged = true;
    }
    if (name.startsWith("word/")) formats.add(".docx");
    if (name.startsWith("xl/")) formats.add(".xlsx");
    if (name.startsWith("ppt/")) formats.add(".pptx");
  }
  const [format] = formats;
  if (formats.size === 1 && (packaged || format === `${fallback}x`)) {
    return format;
  }
  return fallback;
}

// A WPS export can put the allocation table first. Check its directory
// entry and the referenced Word header within the same bounded prefix.
const wordStream = Array.from("WordDocument\0", (c) => `${c}\0`).join("");
function hasWordStream(data: string, bytes: Uint8Array) {
  if (data.length < 1024 || !data.startsWith("\x03\x00", 26)) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sectorOffset = (at: number) => (view.getUint32(at, true) + 1) * 512;
  const directory = sectorOffset(48);
  if (directory + 512 > data.length || view.getUint8(directory + 66) !== 5)
    return false;
  // Inspect only the first directory sector. Do not follow chains or
  // interpret mini-stream addresses as regular sector numbers.
  for (let i = directory + 128; i < directory + 512; i += 128) {
    if (
      view.getUint8(i + 66) !== 2 ||
      view.getUint16(i + 64, true) !== wordStream.length ||
      !data.startsWith(wordStream, i) ||
      view.getUint32(i + 120, true) < 4096
    )
      continue;
    const start = sectorOffset(i + 116);
    return start !== directory && data.startsWith("\xec\xa5", start);
  }
  return false;
}

// Keep the canonical Content-Type. Only the generated suffix can be refined.
function documentExtension(bytes: Uint8Array, fallback: string) {
  // Preserve byte offsets even if the binary prefix contains a UTF-8 sequence.
  const data = String.fromCharCode(...bytes);
  if (data.startsWith(zipHeader)) return officeExtension(data, fallback);
  if (data.startsWith("{\\rtf1")) return ".rtf";
  // A compound file header and a Word file information block.
  if (
    data.startsWith("\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1") &&
    data.startsWith("\xfe\xff\x09\x00", 28) &&
    (data.startsWith("\xec\xa5", 512) ||
      (!fallback && hasWordStream(data, bytes)))
  ) {
    return ".doc";
  }
  if (data.startsWith("ftypisom", 4)) {
    const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
    if (size >= 20 && size <= data.length && size % 4 === 0) {
      for (let i = 16; i < size; i += 4) {
        if (data.startsWith("avc1", i)) return ".mp4";
      }
    }
  }
  return fallback;
}

async function prefix(stream: ReadableStream<Uint8Array>) {
  const bytes = new Uint8Array(8192);
  const reader = stream.getReader();
  let used = 0;
  try {
    while (used < bytes.length) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const part = chunk.value.subarray(0, bytes.length - used);
      bytes.set(part, used);
      used += part.length;
    }
  } finally {
    // Cancelling a tee branch settles only after the response branch closes.
    // Waiting for it here would prevent the first response byte from leaving.
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  return bytes.subarray(0, used);
}

// Keep the number of open range reads bounded. A cold article must resolve
// the same names as a repeat visit, including documents after the first group.
export async function inspectOfficeExtensions(
  objects: PublicPublicationObject[],
  readRange: (
    object: PublicPublicationObject,
    length: number,
  ) => Promise<ReadableStream<Uint8Array> | null>,
) {
  const candidates = objects.filter(
    (object) =>
      object.kind === "asset" &&
      object.size > 0 &&
      legacyLabels.has(object.contentType) &&
      object.contentType !== "application/pdf" &&
      !inspectedExtensions.has(object.sha256) &&
      (object.contentType === "application/msword" ||
        object.contentType.startsWith("application/vnd.ms-") ||
        /\.(?:docx?|xlsx?|pptx?|wps)$/i.test(object.filename ?? "") ||
        /\.(?:docx?|xlsx?|pptx?|wps)$/i.test(
          URL.parse(object.sourceUrl ?? "")?.pathname ?? "",
        )),
  );
  const concurrency = 6;
  for (let start = 0; start < candidates.length; start += concurrency) {
    await Promise.allSettled(
      candidates.slice(start, start + concurrency).map(async (object) => {
        const size = Math.min(8192, object.size);
        const stream = await readRange(object, size);
        if (!stream) return;
        const bytes = await prefix(stream);
        if (bytes.length !== size) return;
        const ext = documentExtension(
          bytes,
          extensions.get(object.contentType) ?? "",
        );
        if (inspectedExtensions.size >= 1024)
          inspectedExtensions.delete(
            inspectedExtensions.keys().next().value as string,
          );
        inspectedExtensions.set(object.sha256, ext);
      }),
    );
  }
}

export async function publicationDownload(
  kind: PublicationObjectKind,
  sha256: string,
  contentType: string,
  stream: ReadableStream<Uint8Array>,
  attachmentStem?: string,
) {
  if (kind === "media" && /^(image|audio|video)\//.test(contentType)) {
    return { body: stream, disposition: "inline" };
  }
  let body = stream;
  let extension = extensions.get(contentType) ?? "";
  if (kind === "asset" && legacyLabels.has(contentType)) {
    const [probe, download] = stream.tee();
    body = download;
    extension = documentExtension(await prefix(probe), extension);
  }
  if (kind === "asset" && attachmentStem) {
    return {
      body,
      disposition: buildContentDisposition(
        attachmentStem + (extension || ".bin"),
      ),
    };
  }
  const name = `publication-${kind}-${sha256.slice(0, 16)}${extension}`;
  return { body, disposition: `attachment; filename="${name}"` };
}
