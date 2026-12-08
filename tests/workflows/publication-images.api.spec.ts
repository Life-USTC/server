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
    title: "Publication with an archived image",
    publishedAt: "2025-01-01",
  };
  const firstDate = "2025-01-01T12:00:00Z";
  const created = await request.post(batches, {
    headers: ingestionHeaders,
    data: {
      ...batch,
      batchId: `${runId}-first`,
      observedAt: firstDate,
      items: [
        {
          ...publication,
          revisionHash: sha256(`${runId}-first`),
          observedAt: firstDate,
          imageSources: { [hash]: imageUrl },
        },
      ],
    },
  });
  await expect(created).toBeOK();
  expect(await created.json()).toMatchObject({
    results: [{ status: "created" }],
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

  const removed = await request.get(imagePath);
  expect(removed.status()).toBe(404);
  const removedConditional = await request.get(imagePath, conditional);
  expect(removedConditional.status()).toBe(404);
  expect(removedConditional.headers()["cache-control"]).toBe("no-store");
});
