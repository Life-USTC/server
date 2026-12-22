import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const ingestionHeaders = {
  "X-Publication-Ingestion-Secret": "local-publication-workflow",
};
const batches = "/api/ingestion/publications/batches";
const planPath = "/api/ingestion/publications/objects/plan";
const chunkSize = 16 * 1024 * 1024;

function sha256(...values: (Buffer | string)[]) {
  const hash = createHash("sha256");
  for (const value of values) hash.update(value);
  return hash.digest("hex");
}

function publicationBatch(
  batchId: string,
  objects: {
    kind: string;
    contentType: string;
    sha256: string;
    size: number;
  }[],
) {
  const host = "publication-chunked-objects.example";
  const observedAt = "2026-12-22T02:00:00Z";
  return {
    protocolVersion: "1",
    producerVersion: "playwright",
    clientRunId: batchId,
    batchId,
    observedAt,
    sources: [{ id: batchId, name: "Chunked objects", allowedHosts: [host] }],
    items: [
      {
        sourceId: batchId,
        canonicalUrl: `https://${host}/${batchId}`,
        publicationType: "notice",
        title: "Publication object upload",
        bodyText: "Fixture publication",
        observedAt,
        revisionHash: sha256(batchId),
        objects,
      },
    ],
  };
}

test("publication object size limits allow large assets and media only", async ({
  request,
}) => {
  const limits = [
    { kind: "asset", contentType: "application/pdf", size: 2 ** 31 - 1 },
    { kind: "media", contentType: "video/mp4", size: 2 ** 31 - 1 },
    { kind: "body_html", contentType: "text/html", size: 2 * chunkSize },
    {
      kind: "body_markdown",
      contentType: "text/markdown",
      size: 2 * chunkSize,
    },
    { kind: "raw_page", contentType: "text/html", size: 2 * chunkSize },
  ].map((object) => ({ ...object, sha256: sha256(randomUUID()) }));
  const accepted = await request.post(batches, {
    headers: ingestionHeaders,
    data: publicationBatch(randomUUID(), limits),
  });
  await expect(accepted).toBeOK();
  expect(await accepted.json()).toMatchObject({
    results: [{ status: "created" }],
  });
  for (const object of limits) {
    const rejected = await request.post(batches, {
      headers: ingestionHeaders,
      data: publicationBatch(randomUUID(), [
        { ...object, size: object.size + 1 },
      ]),
    });
    expect(rejected.status(), object.kind).toBe(400);
  }
});

test("an object of exactly 32 MiB still links with a single PUT", async ({
  request,
}) => {
  const batchId = randomUUID();
  const bytes = Buffer.alloc(2 * chunkSize, 0x3a);
  bytes.write(batchId);
  const claim = { kind: "asset", sha256: sha256(bytes) };
  const batch = await request.post(batches, {
    headers: ingestionHeaders,
    data: publicationBatch(batchId, [
      { ...claim, contentType: "application/pdf", size: bytes.length },
    ]),
  });
  await expect(batch).toBeOK();

  const plan = await request.post(planPath, {
    headers: ingestionHeaders,
    data: { batchId, objects: [claim] },
  });
  await expect(plan).toBeOK();
  const [upload] = (await plan.json()).objects;
  const response = await request.put(upload.uploadUrl, {
    data: bytes,
    headers: { ...ingestionHeaders, ...upload.requiredHeaders },
  });
  await expect(response).toBeOK();
  expect(await response.json()).toEqual({
    batchId,
    ...claim,
    status: "linked",
  });
});

test("a large publication asset resumes sequentially and links only verified bytes", async ({
  request,
}) => {
  test.setTimeout(90_000);
  const batchId = randomUUID();
  const bytes = [
    Buffer.alloc(chunkSize, 0x5a),
    Buffer.alloc(chunkSize, 0x6b),
    Buffer.from(`end-${batchId}`),
  ];
  const claim = { kind: "asset", sha256: sha256(...bytes) };
  const size = 2 * chunkSize + bytes[2].length;
  const contentType = "application/pdf";
  const batch = await request.post(batches, {
    headers: ingestionHeaders,
    data: publicationBatch(batchId, [{ ...claim, contentType, size }]),
  });
  await expect(batch).toBeOK();
  expect(await batch.json()).toMatchObject({
    results: [{ status: "created" }],
  });
  const plan = () =>
    request.post(planPath, {
      headers: ingestionHeaders,
      data: { batchId, objects: [claim] },
    });
  const firstPlan = await plan();
  await expect(firstPlan).toBeOK();
  const [upload] = (await firstPlan.json()).objects;
  expect(upload).toMatchObject({
    ...claim,
    status: "upload_required",
    uploadUrl: expect.any(String),
    requiredHeaders: { "Content-Type": contentType },
  });

  const publicPath = `/api/publications/objects/asset/${claim.sha256}`;
  const acknowledgment = { batchId, ...claim };
  const partial = (nextOffset: number) => ({
    ...acknowledgment,
    status: "partial",
    nextOffset,
  });
  const linked = { ...acknowledgment, status: "linked" };

  function chunkHeaders(index: number, part: Buffer) {
    const start = index * chunkSize;
    return {
      ...upload.requiredHeaders,
      "Content-Range": `bytes ${start}-${start + part.length - 1}/${size}`,
      "Content-Length": String(part.length),
      "X-Publication-Chunk-Sha256": sha256(part),
    };
  }

  function put(
    index: number,
    data = bytes[index],
    headers: Record<string, string> = {},
  ) {
    return request.put(upload.uploadUrl, {
      data,
      headers: {
        ...ingestionHeaders,
        ...chunkHeaders(index, data),
        ...headers,
      },
    });
  }

  await test.step("reject missing authority, wrong MIME, malformed ranges and bad bytes", async () => {
    expect(
      (
        await request.put(upload.uploadUrl, {
          headers: chunkHeaders(2, bytes[2]),
          data: bytes[2],
        })
      ).status(),
    ).toBe(401);
    const otherBatchId = randomUUID();
    const otherBatch = await request.post(batches, {
      headers: ingestionHeaders,
      data: publicationBatch(otherBatchId, []),
    });
    await expect(otherBatch).toBeOK();
    expect(
      (
        await request.put(upload.uploadUrl.replace(batchId, otherBatchId), {
          headers: { ...ingestionHeaders, ...chunkHeaders(2, bytes[2]) },
          data: bytes[2],
        })
      ).status(),
    ).toBe(404);
    expect(
      (await put(2, bytes[2], { "Content-Type": "text/plain" })).status(),
    ).toBe(400);
    expect(
      (
        await put(2, bytes[2], { "Content-Range": `bytes 0-0/${size}` })
      ).status(),
    ).toBe(400);
    expect(
      (
        await put(2, bytes[2], { "X-Publication-Chunk-Sha256": "A".repeat(64) })
      ).status(),
    ).toBe(400);
    expect(
      (
        await put(2, bytes[2], { "X-Publication-Chunk-Sha256": "0".repeat(64) })
      ).status(),
    ).toBe(400);
    expect(
      (
        await request.put(upload.uploadUrl, {
          headers: { ...ingestionHeaders, ...upload.requiredHeaders },
          data: bytes[2],
        })
      ).status(),
    ).toBe(400);
    expect((await put(2)).status()).toBe(400);
  });

  await test.step("stage and replay a partial prefix without exposing it", async () => {
    for (const index of [0, 0, 1]) {
      const response = await put(index);
      expect(response.status()).toBe(202);
      expect(await response.json()).toEqual(partial((index + 1) * chunkSize));
    }
    expect((await put(0, Buffer.alloc(chunkSize, 0x7c))).status()).toBe(400);
    expect((await request.get(publicPath)).status()).toBe(404);
  });

  await test.step("discard a complete prefix after a whole-object checksum failure", async () => {
    expect((await put(2, Buffer.alloc(bytes[2].length, 0x8d))).status()).toBe(
      400,
    );
    expect((await request.get(publicPath)).status()).toBe(404);
    expect((await put(2)).status()).toBe(400);
    await expect(await put(0)).toBeOK();
    await expect(await put(1)).toBeOK();
  });

  const complete = await Promise.all([put(2), put(2)]);
  for (const response of complete) {
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual(linked);
  }

  const download = await request.get(publicPath);
  await expect(download).toBeOK();
  expect(download.headers()["content-type"]).toBe(contentType);
  const downloaded = await download.body();
  expect(downloaded.length).toBe(size);
  expect(sha256(downloaded)).toBe(claim.sha256);

  const repeatedPart = await put(0);
  await expect(repeatedPart).toBeOK();
  expect(await repeatedPart.json()).toEqual(partial(chunkSize));
  const repeatedFinal = await put(2);
  await expect(repeatedFinal).toBeOK();
  expect(await repeatedFinal.json()).toEqual(linked);
  const plannedAgain = await plan();
  await expect(plannedAgain).toBeOK();
  expect(await plannedAgain.json()).toMatchObject({
    objects: [{ ...claim, status: "already_present" }],
  });
});
