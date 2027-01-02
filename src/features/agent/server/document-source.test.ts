import assert from "node:assert/strict";
import { hash } from "node:crypto";
import { test } from "node:test";
import type { CloudflareR2Bucket } from "@/lib/ports/runtime";
import { readDocumentText, soleDocument } from "./document-source";

const pdf = "%PDF-1.7";
const sha256 = hash("sha256", pdf, "hex");
const asset = {
  kind: "asset" as const,
  contentType: "application/pdf",
  size: pdf.length,
  sha256,
  status: "linked" as const,
  url: "/download",
  filename: null,
  altText: null,
  sourceUrl: null,
  sortOrder: 0,
};
const revision = {
  bodyText: null,
  bodyMarkdown: "[Programme](https://invalid.invalid/ignore.pdf)",
  objects: [asset],
};
const bucket = {
  async get(key: string) {
    assert.equal(
      key,
      `publications/asset/sha256/${sha256.slice(0, 2)}/${sha256}`,
    );
    return { size: pdf.length, body: new Response(pdf).body, etag: "etag" };
  },
} as unknown as CloudflareR2Bucket;
test("process a sole linked PDF, not a Markdown URL or an ambiguous attachment", () => {
  assert.equal(soleDocument(revision), asset);
  for (const other of [
    { objects: [] },
    { objects: [asset, asset] },
    { bodyText: "计划" },
    { bodyMarkdown: `${revision.bodyMarkdown}\n\n文字说明` },
  ])
    assert.equal(soleDocument({ ...revision, ...other }), undefined);
});

test("convert only checked PDF bytes and bound the text", async () => {
  const signal = new AbortController().signal;
  let calls = 0;
  const reply = await readDocumentText(
    asset,
    signal,
    bucket,
    async (file, options) => {
      assert.equal(await file.blob.text(), pdf);
      assert.deepEqual(options.conversionOptions.pdf, { metadata: false });
      calls++;
      return { format: "text", data: "x".repeat(18000) };
    },
  );
  assert.equal(reply?.documentId, sha256);
  assert.equal(reply?.truncated, true);
  assert.equal(reply?.body.length, 16000);
  const noRead = async () => {
    assert.fail("unverified file reached converter");
  };
  assert.equal(
    await readDocumentText(
      { ...asset, size: 17000000 },
      signal,
      bucket,
      noRead,
    ),
    undefined,
  );
  await assert.rejects(
    readDocumentText(
      asset,
      signal,
      {
        ...bucket,
        get: async () => ({
          size: pdf.length,
          etag: "e",
          body: new Blob(["%PDF-1.8"]).stream(),
        }),
      },
      noRead,
    ),
    /unverified document/,
  );
  assert.deepEqual(
    await readDocumentText(asset, signal, bucket, async () => ({
      format: "text",
      data: "",
    })),
    { documentId: sha256, scanned: true },
  );
  assert.equal(calls, 1);
});

test("marks scanned PDFs for registered page-image evidence", async () => {
  const result = await readDocumentText(
    asset,
    new AbortController().signal,
    bucket,
    async () => ({ format: "text", data: "Contents Page 1" }),
  );
  assert.deepEqual(result, { documentId: sha256, scanned: true });
});

test("normalizes converter failures for the article data fallback", async () => {
  await assert.rejects(
    readDocumentText(asset, new AbortController().signal, bucket, async () => {
      throw new SyntaxError("remote conversion response");
    }),
    /document conversion/,
  );
});
