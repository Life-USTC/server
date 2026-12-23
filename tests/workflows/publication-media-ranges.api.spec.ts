import { createHash, randomUUID } from "node:crypto";
import { type APIResponse, expect, test } from "@playwright/test";

const ingestionHeaders = {
  "X-Publication-Ingestion-Secret": "local-publication-workflow",
};
const batches = "/api/ingestion/publications/batches";
const cachePolicy = {
  "cache-control": "public, no-cache, no-transform",
  "cloudflare-cdn-cache-control": "no-store",
};

// A local HTTP proxy can reframe a fixed-size Worker response as a stream.
// Check the exact bytes in either case, including the declared length if sent.
async function expectBytes(response: APIResponse, expected: Buffer) {
  const length = response.headers()["content-length"];
  if (length !== undefined) expect(length).toBe(String(expected.length));
  const received = await response.body();
  expect(received).toHaveLength(expected.length);
  expect(received).toEqual(expected);
}

function sha256(value: Buffer | string) {
  return createHash("sha256").update(value).digest("hex");
}

test("seek in current public video and audio with byte ranges and validators", async ({
  request,
}) => {
  const id = randomUUID();
  const host = "publication-media-range.example";
  const canonicalUrl = `https://${host}/${id}`;
  const files = [
    {
      kind: "media",
      contentType: "video/mp4",
      bytes: Buffer.from(`video-${id}`),
    },
    {
      kind: "media",
      contentType: "audio/mpeg",
      bytes: Buffer.from(`audio-${id}`),
    },
    {
      kind: "media",
      contentType: "image/png",
      bytes: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNY5KIAAAKSAQdM4segAAAAAElFTkSuQmCC",
        "base64",
      ),
    },
    {
      kind: "asset",
      contentType: "application/pdf",
      filename: "Reference.pdf",
      bytes: Buffer.from(`%PDF-1.7\n${id}`),
    },
    {
      kind: "asset",
      contentType: "video/mp4",
      filename: "Campus video.mp4",
      bytes: Buffer.from(`video-download-${id}`),
    },
  ].map(({ bytes, ...object }) => ({
    bytes,
    manifest: { ...object, sha256: sha256(bytes), size: bytes.length },
    path: `/api/publications/objects/${object.kind}/${sha256(bytes)}`,
  }));
  const [video, audio, image, attachment, videoDownload] = files;
  const observedAt = "2026-12-22T02:00:00Z";
  const batch = {
    protocolVersion: "1",
    producerVersion: "playwright",
    clientRunId: id,
    sources: [{ id, name: "Media range workflows", allowedHosts: [host] }],
  };
  const created = await request.post(batches, {
    headers: ingestionHeaders,
    data: {
      ...batch,
      batchId: id,
      observedAt,
      items: [
        {
          sourceId: id,
          canonicalUrl,
          publicationType: "news",
          title: "Archived video and audio",
          observedAt,
          revisionHash: sha256(id),
          objects: files.map(({ manifest }) => manifest),
        },
      ],
    },
  });
  await expect(created).toBeOK();
  const [{ publicationId }] = (await created.json()).results;
  expect(publicationId).toEqual(expect.any(String));

  const pending = await request.get(video.path, {
    headers: { Range: "bytes=9000-" },
  });
  expect(pending.status()).toBe(404);
  expect(pending.headers()).not.toHaveProperty("content-range");

  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers: ingestionHeaders,
    data: {
      batchId: id,
      objects: files.map(({ manifest: { kind, sha256 } }) => ({
        kind,
        sha256,
      })),
    },
  });
  await expect(plan).toBeOK();
  const { objects } = await plan.json();
  for (const upload of objects) {
    if (upload.status === "already_present") continue;
    const file = files.find(
      ({ manifest }) => manifest.sha256 === upload.sha256,
    );
    if (!file) throw new Error("Unexpected object in publication plan");
    const linked = await request.put(upload.uploadUrl, {
      headers: { ...ingestionHeaders, ...upload.requiredHeaders },
      data: file.bytes,
    });
    await expect(linked).toBeOK();
  }

  const full = await request.get(video.path);
  expect(full.status()).toBe(200);
  const etag = full.headers().etag;
  expect(etag).toMatch(/^".+"$/);
  expect(full.headers()).toMatchObject({
    ...cachePolicy,
    "accept-ranges": "bytes",
    "content-type": "video/mp4",
    "content-disposition": "inline",
  });
  await expectBytes(full, video.bytes);

  await test.step("stream a closed interval, an open interval and suffix bytes", async () => {
    for (const { file, range, start, end, ifRange } of [
      { file: video, range: "bytes=0-0", start: 0, end: 0, ifRange: etag },
      { file: video, range: "bytes=3-7", start: 3, end: 7 },
      { file: video, range: "bytes=6-", start: 6, end: video.bytes.length - 1 },
      {
        file: audio,
        range: "bytes=-4",
        start: audio.bytes.length - 4,
        end: audio.bytes.length - 1,
      },
      {
        file: audio,
        range: "bytes=2-99999999999999999999",
        start: 2,
        end: audio.bytes.length - 1,
      },
    ]) {
      const part = await request.get(file.path, {
        headers: { Range: range, ...(ifRange ? { "If-Range": ifRange } : {}) },
      });
      expect(part.status(), range).toBe(206);
      expect(part.headers()).toMatchObject({
        ...cachePolicy,
        "accept-ranges": "bytes",
        "content-range": `bytes ${start}-${end}/${file.bytes.length}`,
        "content-type": file.manifest.contentType,
        "content-disposition": "inline",
        "x-content-type-options": "nosniff",
      });
      if (file === video) expect(part.headers().etag).toBe(etag);
      await expectBytes(part, file.bytes.subarray(start, end + 1));
    }
  });

  await test.step("evaluate validators before using a range", async () => {
    for (const range of ["bytes=2-8", "bytes=9000-"]) {
      const unchanged = await request.get(video.path, {
        headers: {
          Range: range,
          "If-None-Match": `"older", W/${etag}`,
          "If-Range": '"older"',
        },
      });
      expect(unchanged.status()).toBe(304);
      expect(unchanged.headers()).toMatchObject({
        ...cachePolicy,
        etag,
        "accept-ranges": "bytes",
      });
      expect(unchanged.headers()).not.toHaveProperty("content-range");
      expect(await unchanged.body()).toHaveLength(0);
    }
    for (const ifRange of [
      '"older"',
      `W/${etag}`,
      "Tue, 22 Dec 2026 02:00:00 GMT",
    ]) {
      const replacement = await request.get(video.path, {
        headers: { Range: "bytes=9000-", "If-Range": ifRange },
      });
      expect(replacement.status()).toBe(200);
      expect(replacement.headers().etag).toBe(etag);
      expect(replacement.headers()).not.toHaveProperty("content-range");
      expect(await replacement.body()).toEqual(video.bytes);
    }
    const modified = await request.get(video.path, {
      headers: { Range: "bytes=0-0", "If-None-Match": '"older"' },
    });
    expect(modified.status()).toBe(206);
    expect(await modified.body()).toEqual(video.bytes.subarray(0, 1));
  });

  for (const range of [`bytes=${video.bytes.length}-`, "bytes=-0"]) {
    const unsatisfiable = await request.get(video.path, {
      headers: { Range: range, "If-Range": etag },
    });
    expect(unsatisfiable.status()).toBe(416);
    expect(unsatisfiable.headers()).toMatchObject({
      ...cachePolicy,
      etag,
      "accept-ranges": "bytes",
      "content-range": `bytes */${video.bytes.length}`,
    });
    expect(await unsatisfiable.body()).toHaveLength(0);
  }

  for (const range of ["bytes=0-1,4-5", "items=0-1", "bytes=7-3"]) {
    const ignored = await request.get(video.path, {
      headers: { Range: range },
    });
    expect(ignored.status()).toBe(200);
    expect(ignored.headers()).not.toHaveProperty("content-range");
    expect(await ignored.body()).toEqual(video.bytes);
  }

  for (const file of [image, attachment]) {
    const path =
      file === attachment
        ? `${file.path}?publication=${publicationId}`
        : file.path;
    const ordinary = await request.get(path, {
      headers: { Range: "bytes=1-2" },
    });
    expect(ordinary.status()).toBe(200);
    expect(ordinary.headers()["content-type"]).toBe(file.manifest.contentType);
    expect(ordinary.headers()).not.toHaveProperty("content-range");
    expect(ordinary.headers()).not.toHaveProperty("accept-ranges");
    expect(ordinary.headers()["content-disposition"]).toMatch(
      file === attachment
        ? /attachment; filename="Reference\.pdf"/
        : /^inline$/,
    );
    expect(await ordinary.body()).toEqual(file.bytes);
  }

  await test.step("seek in an article-scoped video download without losing its filename", async () => {
    const downloadPath = `${videoDownload.path}?publication=${publicationId}`;
    const complete = await request.get(downloadPath);
    expect(complete.status()).toBe(200);
    expect(complete.headers()["content-disposition"]).toMatch(
      /attachment; filename="Campus video\.mp4"/,
    );
    const clip = await request.get(downloadPath, {
      headers: { Range: "bytes=1-3", "If-Range": complete.headers().etag },
    });
    expect(clip.status()).toBe(206);
    expect(clip.headers()).toMatchObject({
      "accept-ranges": "bytes",
      "content-type": "video/mp4",
      "content-range": `bytes 1-3/${videoDownload.bytes.length}`,
      "content-disposition": complete.headers()["content-disposition"],
      etag: complete.headers().etag,
    });
    await expectBytes(clip, videoDownload.bytes.subarray(1, 4));

    const unrelated = await request.get(
      `${videoDownload.path}?publication=${randomUUID()}`,
      {
        headers: {
          Range: "bytes=1-3",
          "If-None-Match": complete.headers().etag,
        },
      },
    );
    expect(unrelated.status()).toBe(404);
    expect(unrelated.headers()).not.toHaveProperty("content-range");
  });

  const withdrawnAt = "2026-12-22T03:00:00Z";
  const withdrawn = await request.post(batches, {
    headers: ingestionHeaders,
    data: {
      ...batch,
      batchId: `${id}-withdrawn`,
      observedAt: withdrawnAt,
      items: [
        {
          sourceId: id,
          canonicalUrl,
          revisionHash: sha256(`${id}-withdrawn`),
          observedAt: withdrawnAt,
          tombstone: true,
        },
      ],
    },
  });
  await expect(withdrawn).toBeOK();
  expect(await withdrawn.json()).toMatchObject({
    results: [{ status: "updated", publicationId }],
  });
  for (const range of ["bytes=0-0", "bytes=9000-"]) {
    const unpublished = await request.get(video.path, {
      headers: { Range: range, "If-None-Match": etag, "If-Range": etag },
    });
    expect(unpublished.status()).toBe(404);
    expect(unpublished.headers()["cache-control"]).toBe("private, no-store");
    expect(unpublished.headers()).not.toHaveProperty("content-range");
    expect(unpublished.headers()).not.toHaveProperty("accept-ranges");
    expect(unpublished.headers()).not.toHaveProperty("etag");
  }
});
