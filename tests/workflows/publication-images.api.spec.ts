import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const ingestionHeaders = {
  "X-Publication-Ingestion-Secret": "local-publication-workflow",
};
const batches = "/api/ingestion/publications/batches";
const onePixelPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNY5KIAAAKSAQdM4segAAAAAElFTkSuQmCC",
  "base64",
);

function sha256(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

test("archive a publication image, revalidate it and remove it in a new revision", async ({
  request,
}) => {
  const runId = randomUUID();
  const host = "publication-workflow.example";
  const sourceId = "publication-image-workflow";
  const canonicalUrl = `https://${host}/news/${runId}`;
  const imageUrl = `https://${host}/Photos/${runId}.PNG?version=1`;
  const hash = sha256(imageUrl);
  const imagePath = `/api/publications/images/${hash}`;
  const archivePath = `/api/ingestion/publications/images/${hash}`;
  const markdown = Buffer.from(
    `Verified article body.\n\n![Campus photo](${imagePath})`,
  );
  const files = [
    { kind: "body_markdown", contentType: "text/markdown", bytes: markdown },
    {
      kind: "asset",
      contentType: "text/plain",
      bytes: Buffer.from(`second ${runId}`),
      sortOrder: 2,
      filename: "second.txt",
    },
    {
      kind: "asset",
      contentType: "text/plain",
      bytes: Buffer.from(`first ${runId}`),
      sortOrder: 1,
      filename: "first.txt",
    },
  ];
  const manifest = files.map(({ bytes, ...object }) => ({
    ...object,
    sha256: sha256(bytes),
    size: bytes.length,
  }));
  const batch = {
    protocolVersion: "1",
    producerVersion: "playwright",
    clientRunId: runId,
    sources: [
      {
        id: sourceId,
        name: "Publication image workflow",
        allowedHosts: [host],
      },
    ],
  };
  const publication = {
    sourceId,
    canonicalUrl,
    publicationType: "news",
    title: `Publication with an archived image ${runId}`,
    publishedAt: "2025-01-01",
  };
  const firstDate = "2025-01-01T12:00:00Z";
  const firstBatchId = `${runId}-first`;
  const siblingUrl = `https://${host}/reprints/${runId}`;
  const created = await request.post(batches, {
    headers: ingestionHeaders,
    data: {
      ...batch,
      batchId: firstBatchId,
      observedAt: firstDate,
      items: [
        {
          ...publication,
          revisionHash: sha256(`${runId}-first`),
          observedAt: firstDate,
          imageSources: { [hash]: imageUrl },
          imageMetadata: {
            [hash]: { altText: "Campus photo", caption: "Campus caption" },
          },
          bodyText: "Plain-text article fallback",
          rawMetadata: { note: "Internal fixture metadata" },
          objects: manifest,
        },
        {
          ...publication,
          canonicalUrl: siblingUrl,
          revisionHash: sha256(`${runId}-sibling`),
          observedAt: firstDate,
          objects: manifest.filter(({ kind }) => kind === "asset"),
        },
        {
          ...publication,
          canonicalUrl: `https://${host}/hidden/${runId}`,
          publicationType: "other",
          revisionHash: sha256(`${runId}-hidden`),
          observedAt: firstDate,
        },
      ],
    },
  });
  await expect(created).toBeOK();
  const { results } = await created.json();
  expect(results.map(({ status }: { status: string }) => status)).toEqual([
    "created",
    "created",
    "created",
  ]);
  const [article, sibling, hidden] = results;
  const detailPath = `/api/publications/${article.publicationId}`;
  await test.step("read only verified article content and authorized reprints", async () => {
    const pending = await request.get(detailPath);
    await expect(pending).toBeOK();
    expect(await pending.json()).toMatchObject({
      renderedBodyHtml: "",
      revision: {
        bodyText: "Plain-text article fallback",
        bodyMarkdown: null,
        objects: [],
      },
    });

    const plan = await request.post(
      "/api/ingestion/publications/objects/plan",
      {
        headers: ingestionHeaders,
        data: {
          batchId: firstBatchId,
          objects: manifest.map(({ kind, sha256 }) => ({ kind, sha256 })),
        },
      },
    );
    await expect(plan).toBeOK();
    const { objects } = await plan.json();
    expect(objects).toHaveLength(files.length);
    for (const file of files) {
      const planned = objects.find(
        ({ kind, sha256: digest }: { kind: string; sha256: string }) =>
          kind === file.kind && digest === sha256(file.bytes),
      );
      expect(planned).toMatchObject({
        status: "upload_required",
        uploadUrl: expect.any(String),
      });
      await expect(
        await request.put(planned.uploadUrl, {
          data: file.bytes,
          headers: { ...ingestionHeaders, ...planned.requiredHeaders },
        }),
      ).toBeOK();
    }

    const read = await request.get(detailPath);
    await expect(read).toBeOK();
    const detail = await read.json();
    expect(detail).toMatchObject({
      id: article.publicationId,
      source: { id: sourceId, name: "Publication image workflow" },
      revision: {
        bodyText: "Plain-text article fallback",
        bodyMarkdown: markdown.toString(),
        images: [
          {
            id: hash,
            url: imagePath,
            altText: "Campus photo",
            caption: "Campus caption",
          },
        ],
      },
      alsoPublishedIn: [
        { id: sibling.publicationId, canonicalUrl: siblingUrl },
      ],
    });
    expect(detail.renderedBodyHtml).toContain("<p>Verified article body.</p>");
    expect(detail.revision).not.toHaveProperty("rawMetadata");
    expect(
      detail.revision.objects.map(
        ({ filename }: { filename: string | null }) => filename,
      ),
    ).toEqual(["first.txt", "second.txt", null]);
    const web = await request.get(`/news/${article.publicationId}`);
    await expect(web).toBeOK();
    const html = await web.text();
    expect(html).toContain("<p>Verified article body.</p>");
    expect(html).not.toContain("Plain-text article fallback");
    expect(
      (await request.get(`/api/publications/${hidden.publicationId}`)).status(),
    ).toBe(404);
  });

  const upload = {
    headers: {
      ...ingestionHeaders,
      "Content-Type": "image/png",
      "Content-Length": String(onePixelPng.length),
      "X-Content-SHA256": sha256(onePixelPng),
    },
    data: onePixelPng,
  };
  const nonRaster = Buffer.from("invalid image contents");
  const invalid = await request.put(archivePath, {
    headers: {
      ...upload.headers,
      "Content-Length": String(nonRaster.length),
      "X-Content-SHA256": sha256(nonRaster),
    },
    data: nonRaster,
  });
  expect(invalid.status()).toBe(400);
  expect(await invalid.json()).toMatchObject({ code: "invalid_image" });

  const large = Buffer.alloc(10 * 1024 * 1024 + 1);
  onePixelPng.copy(large);
  const oversized = await request.put(archivePath, {
    headers: {
      ...upload.headers,
      "Content-Length": String(large.length),
      "X-Content-SHA256": sha256(large),
    },
    data: large,
  });
  expect(oversized.status()).toBe(400);
  expect(await oversized.json()).toMatchObject({ code: "response_too_large" });

  const archived = await request.put(archivePath, upload);
  await expect(archived).toBeOK();
  expect(await archived.json()).toEqual({ status: "archived" });
  const duplicate = await request.put(archivePath, upload);
  await expect(duplicate).toBeOK();
  expect(await duplicate.json()).toEqual({ status: "already_archived" });

  const image = await request.get(imagePath);
  await expect(image).toBeOK();
  expect(image.headers()["content-type"]).toBe("image/png");
  expect(image.headers()["cache-control"]).toMatch(/\bmax-age=\d+/);
  expect(image.headers()["cache-control"]).not.toContain("immutable");
  expect(await image.body()).toEqual(onePixelPng);
  const etag = image.headers().etag;
  expect(etag).toBeTruthy();
  const conditional = { headers: { "If-None-Match": etag } };
  const revalidated = await request.get(imagePath, conditional);
  expect(revalidated.status()).toBe(304);
  expect(revalidated.headers().etag).toBe(etag);

  const secondDate = "2025-01-02T12:00:00Z";
  const updated = await request.post(batches, {
    headers: ingestionHeaders,
    data: {
      ...batch,
      batchId: `${runId}-second`,
      observedAt: secondDate,
      items: [
        {
          ...publication,
          revisionHash: sha256(`${runId}-second`),
          observedAt: secondDate,
          imageSources: {},
        },
      ],
    },
  });
  await expect(updated).toBeOK();
  expect(await updated.json()).toMatchObject({
    results: [{ status: "updated" }],
  });
  const current = await request.get(detailPath);
  await expect(current).toBeOK();
  expect(await current.json()).toMatchObject({
    renderedBodyHtml: "",
    revision: { bodyMarkdown: null, images: [], objects: [] },
  });

  const removed = await request.get(imagePath);
  expect(removed.status()).toBe(404);
  const removedConditional = await request.get(imagePath, conditional);
  expect(removedConditional.status()).toBe(404);
  expect(removedConditional.headers()["cache-control"]).toBe("no-store");
});
