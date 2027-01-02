import { hash } from "node:crypto";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { publicationObjectKey } from "@/features/publications/server/publication-ingestion-keys";
import type { PublicPublicationDetail } from "@/features/publications/server/publication-public-types";
import { readBodyWithinLimit } from "@/lib/api/route-body-limit";
import {
  getCloudflareDocumentConverter,
  getCloudflareR2PublicationsBucket,
} from "@/lib/ports/runtime";

type Revision = Pick<
  PublicPublicationDetail["revision"],
  "bodyText" | "bodyMarkdown" | "objects"
>;
const parser = unified().use(remarkParse);
const maxBytes = 16 * 1024 * 1024;
const maxConvertedCharacters = 16_000;

type DocumentConversionResult =
  | { format: "text" | "markdown"; data: string }
  | { format: "error"; error: string };
type DocumentConversionOptions = {
  conversionOptions: {
    output: { format: "text" };
    pdf: { metadata: false };
  };
};
type DocumentConverter = (
  file: { name: string; blob: Blob },
  options: DocumentConversionOptions,
) => Promise<DocumentConversionResult>;

// An attachment link by itself is not article text. Only accept a single
// revision-bound asset, never dereference a URL from Markdown or a tool.
export function soleDocument(r: Revision) {
  if (r.bodyText?.trim()) return;
  const files = r.objects.filter((o) => o.kind === "asset");
  if (files.length !== 1 || files[0].contentType !== "application/pdf") return;
  const source = r.bodyMarkdown?.trim();
  if (source) {
    if (source.length > 4096) return;
    const { children } = parser.parse(source);
    const first = children[0];
    if (
      children.length !== 1 ||
      first?.type !== "paragraph" ||
      first.children.length !== 1 ||
      first.children[0]?.type !== "link"
    )
      return;
  }
  return files[0];
}

export async function readDocumentText(
  asset: NonNullable<ReturnType<typeof soleDocument>>,
  signal: AbortSignal,
  bucket = getCloudflareR2PublicationsBucket(),
  convert = getCloudflareDocumentConverter() as DocumentConverter | undefined,
) {
  const { size, sha256 } = asset;
  if (
    !bucket ||
    !convert ||
    size > maxBytes ||
    size < 5 ||
    !Number.isSafeInteger(size) ||
    !/^[a-f0-9]{64}$/.test(sha256)
  )
    return;
  signal.throwIfAborted();
  const file = await bucket.get(publicationObjectKey("asset", sha256));
  if (!file || file.size !== size) {
    await file?.body.cancel();
    throw Error("unverified document");
  }
  const bytes = await readBodyWithinLimit(
    { body: new Response(file.body).body, headers: new Headers(), signal },
    size,
  );
  if (
    bytes.length !== size ||
    hash("sha256", bytes, "hex") !== sha256 ||
    new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-"
  )
    throw Error("unverified document");
  signal.throwIfAborted();
  const fileInput = {
    name: "source.pdf",
    blob: new Blob([bytes], { type: "application/pdf" }),
  };
  let result: DocumentConversionResult;
  try {
    result = await convert(fileInput, {
      conversionOptions: {
        pdf: { metadata: false },
        output: { format: "text" },
      },
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw Error("document conversion", { cause: error });
  }
  signal.throwIfAborted();
  if (result.format !== "text") return { documentId: sha256, scanned: true };
  // Do not treat converter-generated scaffolding as an OCR transcript.
  const text = result.data.trim();
  if (text.length < 32) return { documentId: sha256, scanned: true };
  return {
    body: text.slice(0, maxConvertedCharacters),
    documentId: sha256,
    truncated: text.length > maxConvertedCharacters,
  };
}
