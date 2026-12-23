import { createHash, randomUUID } from "node:crypto";
import { type APIResponse, expect, test } from "@playwright/test";
import { Client } from "pg";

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

function paddedPngSha256(size: number) {
  const digest = createHash("sha256").update(onePixelPng);
  const zeros = Buffer.alloc(64 * 1024);
  for (let remaining = size - onePixelPng.length; remaining > 0; ) {
    const length = Math.min(zeros.length, remaining);
    digest.update(zeros.subarray(0, length));
    remaining -= length;
  }
  return digest.digest("hex");
}

test("restore matching table spans from a verified HTML archive up to 1 MiB", async ({
  request,
}) => {
  const runId = randomUUID();
  const host = "publication-table-archive.example";
  const observedAt = "2026-12-22T02:00:00Z";
  const markdown = [
    "| Group | Plan |",
    "| --- | --- |",
    "| Shared | First |",
    "| Second | |",
  ].join("\n");
  const head = `<!-- ${runId} `;
  const table = `--><table><thead><tr><th>Group</th><th>Plan</th></tr></thead><tbody>
    <tr><td rowspan="2">Shared</td><td>First</td></tr><tr><td>Second</td></tr></tbody></table>`;
  const limit = 1024 * 1024;
  const markdownObject = {
    kind: "body_markdown",
    contentType: "text/markdown",
    bytes: Buffer.from(markdown),
  };
  const files = [
    markdownObject,
    ...[512 * 1024 + 1, limit, limit + 1].map((size) => ({
      kind: "body_html",
      contentType: "text/html",
      bytes: Buffer.from(
        head + " ".repeat(size - head.length - table.length) + table,
      ),
    })),
  ].map(({ bytes, ...object }) => ({
    bytes,
    manifest: { ...object, sha256: sha256(bytes), size: bytes.length },
  }));
  const [body, ...archives] = files;
  const batch = await request.post(batches, {
    headers: ingestionHeaders,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: runId,
      batchId: runId,
      observedAt,
      sources: [{ id: runId, name: "Table archives", allowedHosts: [host] }],
      items: archives.map(({ manifest }) => ({
        sourceId: runId,
        canonicalUrl: `https://${host}/${runId}/${manifest.size}`,
        publicationType: "notice",
        title: `Archived table ${manifest.size}`,
        observedAt,
        revisionHash: manifest.sha256,
        objects: [body.manifest, manifest],
      })),
    },
  });
  await expect(batch).toBeOK();
  const { results } = await batch.json();
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers: ingestionHeaders,
    data: {
      batchId: runId,
      objects: files.map(({ manifest: { kind, sha256 } }) => ({
        kind,
        sha256,
      })),
    },
  });
  await expect(plan).toBeOK();
  for (const upload of (await plan.json()).objects) {
    if (upload.status === "already_present") continue;
    const file = files.find(
      ({ manifest }) => manifest.sha256 === upload.sha256,
    );
    if (!file) throw new Error("Unexpected upload");
    await expect(
      await request.put(upload.uploadUrl, {
        headers: { ...ingestionHeaders, ...upload.requiredHeaders },
        data: file.bytes,
      }),
    ).toBeOK();
  }

  for (const [index, { manifest }] of archives.entries()) {
    await test.step(`read public detail with a ${manifest.size}-byte archive`, async () => {
      const read = await request.get(
        `/api/publications/${results[index].publicationId}`,
      );
      await expect(read).toBeOK();
      const { renderedBodyHtml, revision } = await read.json();
      expect(revision.bodyMarkdown).toBe(markdown);
      expect(revision.objects).toContainEqual(
        expect.objectContaining(manifest),
      );
      if (manifest.size <= limit) {
        expect(renderedBodyHtml).toContain('<td rowspan="2">Shared</td>');
        expect(renderedBodyHtml).toMatch(/<tr>\s*<td>Second<\/td>\s*<\/tr>/);
      } else {
        expect(renderedBodyHtml).toContain("<td>Shared</td>");
        expect(renderedBodyHtml).toMatch(
          /<tr>\s*<td>Second<\/td>\s*<td><\/td>\s*<\/tr>/,
        );
      }
    });
  }
});

test("download archived attachments with safe extensions and unchanged content types", async ({
  request,
}) => {
  const runId = randomUUID();
  const host = "publication-download.example";
  const sourceId = "publication-download-workflow";
  function entry(name: string) {
    const header = Buffer.alloc(30);
    header.write("PK\x03\x04");
    header.writeUInt16LE(name.length, 26);
    return header.toString("latin1") + name;
  }
  const prefix = entry("[Content_Types].xml");
  const compound = `${"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1".padEnd(28, "\0")}\xfe\xff\x09\x00`;
  const word = `${compound.padEnd(512, "\0")}\xec\xa5`;
  // A WPS-exported Word document starts with a FAT sector. Its first
  // directory sector points to a WordDocument stream in sector seven.
  function compoundStream(name: string, sector: number, type = 2, size = 4096) {
    const file = Buffer.alloc(8192);
    file.write(compound, "latin1");
    file.writeUInt16LE(3, 26);
    file.writeUInt32LE(1, 48);
    file.write("Root Entry", 1024, "utf16le");
    file[1024 + 66] = 5;
    const entry = 1024 + 3 * 128;
    file.write(name, entry, "utf16le");
    file.writeUInt16LE(2 * (name.length + 1), entry + 64);
    file[entry + 66] = type;
    file.writeUInt32LE(sector, entry + 116);
    file.writeUInt32LE(size, entry + 120);
    file.writeUInt16LE(0xa5ec, 4096);
    return file.toString("latin1");
  }
  const wps = compoundStream("WordDocument", 7);
  const wpsUrl = `https://${host}/${sha256(runId)}.wps`;
  const mp4 = "\x00\x00\x00\x20ftypisom\x00\x00\x02\x00isomiso2avc1mp41";
  const office = "application/vnd.openxmlformats-officedocument.";
  const files = [
    [
      "application/msword",
      entry("docProps/app.xml") + entry("word/document.xml"),
      ".docx",
    ],
    ["text/plain", prefix + entry("word/document.xml"), ".docx"],
    ["application/vnd.ms-excel", entry("xl/workbook.xml"), ".xlsx"],
    [
      "application/octet-stream",
      prefix + entry("ppt/presentation.xml"),
      ".pptx",
    ],
    [`${office}spreadsheetml.sheet`, "workbook", ".xlsx"],
    ["text/plain", prefix + entry("word/") + entry("xl/"), ".txt"],
    ["text/plain", `${prefix}word/document.xml`, ".txt"],
    ["application/octet-stream", entry("random.zip"), ""],
    ["application/octet-stream", compound, ""],
    ["application/octet-stream", word, ".doc"],
    ["application/octet-stream", wps, ".doc"],
    ["application/octet-stream", compoundStream("WordDocument", 8), ""],
    [
      "application/octet-stream",
      compoundStream("WordDocument", 0xffffffff),
      "",
    ],
    ["application/octet-stream", compoundStream("WordDocument", 7, 1), ""],
    ["application/octet-stream", compoundStream("WordDocument", 7, 2, 32), ""],
    ["application/octet-stream", wps.slice(0, 1408), ""],
    ["application/octet-stream", compoundStream("Workbook", 7), ""],
    ["application/msword", "{\\rtf1\\ansi}", ".rtf"],
    ["application/pdf", mp4, ".mp4"],
    ["application/pdf", "\x00\x00\x00\x10ftypisom1234avc1", ".pdf"],
    ["application/pdf", "\x00\x00\x10\x20ftypisom1234avc1", ".pdf"],
    ["application/pdf", `%PDF-${"x".repeat(96 * 1024)}`, ".pdf"],
    ["text/plain", "ordinary word/document.xml", ".txt"],
    ["application/vnd.rar", "Rar!\x1a\x07\x01\x00", ".rar"],
    ["application/x-rar-compressed", "Rar!\x1a\x07\x00", ".rar"],
    // A cold detail request must cover multiple groups of legacy files,
    // even when the immutable MIME labels say .doc.
    ...Array.from({ length: 13 }, (_, index) => [
      "application/msword",
      prefix + entry("word/document.xml") + index,
      ".docx",
    ]),
  ].map(([contentType, start, extension]) => {
    const bytes = Buffer.from(start + runId, "latin1");
    return {
      bytes,
      extension,
      manifest: {
        kind: "asset",
        sha256: sha256(bytes),
        size: bytes.length,
        contentType,
        filename:
          start === wps ? "offer\u202ecod.doc" : 'unsafe"; name="reader.html',
        ...(start === wps && { sourceUrl: wpsUrl }),
      },
    };
  });
  // Two different Word forms share a label. Only one source URL reveals
  // the correct extension before the detail reader inspects their bytes.
  const forms = files.slice(-2);
  const observedAt = "2025-03-01T12:00:00Z";
  const batchId = randomUUID();
  const response = await request.post(batches, {
    headers: ingestionHeaders,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: runId,
      batchId,
      observedAt,
      sources: [{ id: sourceId, name: "Downloads", allowedHosts: [host] }],
      items: [
        {
          sourceId,
          canonicalUrl: `https://${host}/${runId}`,
          publicationType: "notice",
          title: "Publication\u200b attachments",
          observedAt,
          revisionHash: sha256(runId),
          imageSources: {},
          objects: files.map((file) => {
            const index = forms.indexOf(file);
            if (index < 0) return file.manifest;
            return {
              ...file.manifest,
              sortOrder: index + 1,
              filename: "复试承诺书.doc",
              sourceUrl: `https://${host}/${runId}/${index}.doc${index === 0 ? "x" : ""}`,
            };
          }),
        },
      ],
    },
  });
  await expect(response).toBeOK();
  const [{ publicationId }] = (await response.json()).results;
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers: ingestionHeaders,
    data: {
      batchId,
      objects: files.map(({ manifest: { kind, sha256 } }) => ({
        kind,
        sha256,
      })),
    },
  });
  await expect(plan).toBeOK();
  for (const upload of (await plan.json()).objects) {
    const file = files.find(
      ({ manifest }) => manifest.sha256 === upload.sha256,
    );
    if (!file) throw new Error("Unexpected upload");
    await expect(
      await request.put(upload.uploadUrl, {
        headers: { ...ingestionHeaders, ...upload.requiredHeaders },
        data: file.bytes,
      }),
    ).toBeOK();
  }
  const second = forms[1];
  const direct = await request.get(
    `/api/publications/objects/asset/${second.manifest.sha256}?publication=${publicationId}`,
  );
  await expect(direct).toBeOK();
  expect(
    decodeURIComponent(
      direct.headers()["content-disposition"].split("filename*=UTF-8''")[1],
    ),
  ).toBe("复试承诺书 (2).docx");
  expect(await direct.body()).toEqual(second.bytes);
  const detail = await request.get(`/api/publications/${publicationId}`);
  await expect(detail).toBeOK();
  const { revision } = await detail.json();
  expect(revision.title).toBe("Publication\u200b attachments");
  expect(revision.objects).toContainEqual(
    expect.objectContaining({
      sourceUrl: wpsUrl,
      filename: expect.stringMatching(/^Publication attachments - \d+\.doc$/),
    }),
  );
  for (const { manifest, extension, bytes } of files) {
    const path = `/api/publications/objects/asset/${manifest.sha256}`;
    const download = await request.get(path);
    await expect(download).toBeOK();
    expect(download.headers()).toMatchObject({
      "content-type": manifest.contentType,
      "content-disposition": `attachment; filename="publication-asset-${manifest.sha256.slice(0, 16)}${extension}"`,
      "x-content-type-options": "nosniff",
    });
    expect(await download.body()).toEqual(bytes);
    const scoped = await request.get(`${path}?publication=${publicationId}`);
    await expect(scoped).toBeOK();
    const disposition = scoped.headers()["content-disposition"];
    const form = forms.findIndex((file) => file.manifest === manifest);
    if (form < 0) {
      expect(disposition).toContain(
        "filename*=UTF-8''Publication%20attachments",
      );
    } else {
      expect(
        decodeURIComponent(disposition.split("filename*=UTF-8''")[1]),
      ).toBe(form === 0 ? "复试承诺书.docx" : "复试承诺书 (2).docx");
    }
    expect(disposition).not.toMatch(/unsafe|reader|html/);
    expect(disposition.endsWith(extension || ".bin")).toBe(true);
    if (
      manifest.contentType === "application/msword" &&
      extension === ".docx"
    ) {
      const filename = decodeURIComponent(
        disposition.split("filename*=UTF-8''")[1],
      );
      expect(revision.objects).toContainEqual(
        expect.objectContaining({ sha256: manifest.sha256, filename }),
      );
    }
    expect(await scoped.body()).toEqual(bytes);
  }
});

test("retry an image import after a conflicting URL without leaking the rejected batch", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const clientRunId = randomUUID();
  const sourceId = `images-${clientRunId}`;
  const host = "photo-workflow.example";
  const observedAt = "2026-09-01";
  const url = `https://${host}/讲座/${clientRunId}?q=a%2Bb&caption=下午`;
  const id = sha256(url);
  const otherUrl = `${url}&page=2`;
  const otherId = sha256(otherUrl);
  const item = {
    sourceId,
    canonicalUrl: `https://${host}/notice`,
    title: "Open lecture",
    publicationType: "notice",
    observedAt,
    revisionHash: sha256(clientRunId),
    imageSources: { [id]: url, [otherId]: otherUrl },
    imageMetadata: {
      [id]: { altText: "A student’s notes", caption: "图 1\n第二行" },
    },
  };
  const data = {
    protocolVersion: "1",
    producerVersion: "playwright",
    clientRunId,
    observedAt,
    batchId: randomUUID(),
    sources: [{ id: sourceId, name: "Lecture photos", allowedHosts: [host] }],
    items: [item],
  };

  await db.connect();
  try {
    const invalid = await request.post(batches, {
      headers: ingestionHeaders,
      data: {
        ...data,
        items: [
          {
            ...item,
            imageSources: {
              ...item.imageSources,
              [id]: url.replaceAll("%2B", "+"),
            },
          },
        ],
      },
    });
    expect(invalid.status()).toBe(400);
    expect(await invalid.json()).toEqual({
      error: `Image source key does not match its URL: ${id}`,
    });

    // One conflicting row must roll back the article, receipt and other new URL.
    await db.query(
      'INSERT INTO "PublicationImageSource" (id, url, "updatedAt") VALUES ($1,$2,now())',
      [id, `${url}&wrong`],
    );
    const rejected = await request.post(batches, {
      headers: ingestionHeaders,
      data,
    });
    expect(rejected.status()).toBe(400);
    expect(await rejected.json()).toEqual({
      error: `Image source ${id} does not match its stored URL`,
    });
    const remaining = await db.query(
      `SELECT 1 FROM "PublicationSource" WHERE id = $1
       UNION ALL SELECT 1 FROM "IngestionRun" WHERE "clientRunId" = $2
       UNION ALL SELECT 1 FROM "PublicationImageSource" WHERE id = $3`,
      [sourceId, clientRunId, otherId],
    );
    expect(remaining.rows).toEqual([]);
    await db.query('DELETE FROM "PublicationImageSource" WHERE id = $1', [id]);

    const accepted = await request.post(batches, {
      headers: ingestionHeaders,
      data,
    });
    await expect(accepted).toBeOK();
    const {
      results: [created],
    } = await accepted.json();
    expect(created.status).toBe("created");
    const again = await request.post(batches, {
      headers: ingestionHeaders,
      data: { ...data, batchId: randomUUID() },
    });
    await expect(again).toBeOK();
    expect((await again.json()).results).toMatchObject([
      { status: "unchanged", revisionId: created.revisionId },
    ]);
    const refs = await db.query(
      `SELECT s.url, r."altText", r.title, r.caption FROM "PublicationRevisionImageSource" r
       JOIN "PublicationImageSource" s ON s.id = r."imageSourceId"
       WHERE r."revisionId" = $1 ORDER BY s.url`,
      [created.revisionId],
    );
    expect(refs.rows).toEqual([
      { url, ...item.imageMetadata[id], title: null },
      { url: otherUrl, altText: null, title: null, caption: null },
    ]);
  } finally {
    try {
      await db.query(
        `DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN
         (SELECT id FROM "Publication" WHERE "sourceId" = $1)`,
        [sourceId],
      );
      await db.query('DELETE FROM "PublicationSource" WHERE id = $1', [
        sourceId,
      ]);
      await db.query('DELETE FROM "IngestionRun" WHERE "clientRunId" = $1', [
        clientRunId,
      ]);
      await db.query(
        'DELETE FROM "PublicationImageSource" WHERE id IN ($1,$2)',
        [id, otherId],
      );
    } finally {
      await db.end();
    }
  }
});

test("complete a partial JPEG only from a verified extension of the public archive", async ({
  request,
}) => {
  const runId = randomUUID();
  const host = "photo-archive.example";
  const sourceId = "jpeg-archive-workflow";
  const url = `https://${host}/${runId}.jpg`;
  const hash = sha256(url);
  const path = `/api/publications/images/${hash}`;
  const archive = `/api/ingestion/publications/images/${hash}`;
  const observedAt = "2026-12-01";
  // A progressive JPEG with multiple scans and an escaped FF in the image data.
  const jpeg = Buffer.from(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wgALCAACAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAABf/aAAgBAQAAAAET/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABBQJ//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAGPwJ//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPyF//9oACAEBAAAAEP8A/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxB//9k=",
    "base64",
  );
  // The thumbnail's end marker in APP1 does not finish the main image.
  const complete = Buffer.concat([
    jpeg.subarray(0, 2),
    Buffer.from([0xff, 0xe1, 0, 6, 0xff, 0xd8, 0xff, 0xd9]),
    jpeg.subarray(2),
    Buffer.alloc(24),
  ]);
  const prefix = complete.subarray(0, -45);
  const put = (data: Buffer, digest = sha256(data)) =>
    request.put(archive, {
      headers: {
        ...ingestionHeaders,
        "Content-Type": "image/jpeg",
        "Content-Length": String(data.length),
        "X-Content-SHA256": digest,
      },
      data,
    });
  expect((await put(complete)).status()).toBe(404);
  const registration = await request.post(batches, {
    headers: ingestionHeaders,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: runId,
      batchId: randomUUID(),
      observedAt,
      sources: [{ id: sourceId, name: "Team photos", allowedHosts: [host] }],
      items: [
        {
          sourceId,
          canonicalUrl: `https://${host}/news/${runId}`,
          title: "Team photo",
          publicationType: "news",
          observedAt,
          revisionHash: sha256(runId),
          imageSources: { [hash]: url },
        },
      ],
    },
  });
  await expect(registration).toBeOK();

  const { getPlatformProxy } = await import("wrangler");
  const worker = await getPlatformProxy<Cloudflare.Env>({
    configPath: "wrangler.dev.jsonc",
    remoteBindings: false,
    persist: { path: ".agent-work/playwright/v3" },
  });
  const bucket = worker.env.R2_PUBLICATIONS;
  const key = `publications/images/url-sha256/${hash}`;
  try {
    expect((await put(prefix)).status()).toBe(400);
    expect(await bucket.head(key)).toBeNull();

    // Reproduce an older R2 object whose signature and label were verified.
    await bucket.put(key, prefix, {
      httpMetadata: { contentType: "image/jpeg" },
      customMetadata: { verifiedRasterType: "image/jpeg" },
    });
    const before = await request.get(path);
    await expect(before).toBeOK();
    expect(await before.body()).toEqual(prefix);
    const etag = before.headers().etag;
    expect(etag).toBeTruthy();
    expect((await put(complete, sha256(prefix))).status()).toBe(400);
    expect((await put(complete.subarray(0, -26))).status()).toBe(400);
    const changed = Buffer.from(complete);
    changed[10 + 9] ^= 1;
    expect(await (await put(changed)).json()).toEqual({
      status: "already_archived",
    });
    expect(await (await put(jpeg)).json()).toEqual({
      status: "already_archived",
    });
    expect(await (await request.get(path)).body()).toEqual(prefix);

    const uploads = await Promise.all([put(complete), put(complete)]);
    const results = await Promise.all(
      uploads.map(async (res) => (await res.json()).status),
    );
    expect(results.sort()).toEqual(["already_archived", "archived"]);
    const repaired = await request.get(path, {
      headers: { "If-None-Match": etag },
    });
    expect(repaired.status()).toBe(200);
    expect(repaired.headers().etag).not.toBe(etag);
    expect(await repaired.body()).toEqual(complete);
    const padded = Buffer.concat([complete, Buffer.alloc(64)]);
    expect(await (await put(padded)).json()).toEqual({
      status: "already_archived",
    });
    expect(await (await request.get(path)).body()).toEqual(complete);
  } finally {
    await worker.dispose();
  }
});

test("stream publication images through the authenticated 64 MiB archive limit", async ({
  request,
}) => {
  const runId = randomUUID();
  const host = "large-publication-image.example";
  const observedAt = "2026-12-20";
  const limit = 64 * 1024 * 1024;
  const proxyLimit = 10 * 1024 * 1024;
  const ids = [
    "boundary",
    "rejected",
    "direct",
    "repair",
    "shared",
    "copy",
    "chain",
  ].map((name) => {
    const url = `https://${host}/${runId}/${name}.png`;
    return { url, hash: sha256(url) };
  });
  const registration = await request.post(batches, {
    headers: ingestionHeaders,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: runId,
      batchId: runId,
      observedAt,
      sources: [{ id: runId, name: "Image archives", allowedHosts: [host] }],
      items: [
        {
          sourceId: runId,
          canonicalUrl: `https://${host}/${runId}`,
          title: "Large archived images",
          publicationType: "news",
          observedAt,
          revisionHash: sha256(runId),
          imageSources: Object.fromEntries(
            ids.map(({ hash, url }) => [hash, url]),
          ),
        },
      ],
    },
  });
  await expect(registration).toBeOK();
  const [
    { hash: boundary },
    { hash: rejected },
    { hash: direct },
    { hash: repair },
    { hash: shared },
    { hash: copy },
    { hash: chain },
  ] = ids;
  const zeros = Buffer.alloc(64 * 1024);
  function payloadHash(size: number, first: Buffer) {
    const hash = createHash("sha256").update(first);
    for (let left = size - first.length; left > 0; left -= zeros.length)
      hash.update(zeros.subarray(0, left));
    return hash.digest("hex");
  }
  function upload(hash: string, size: number, first: Buffer, checksum: string) {
    let remaining = size;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (!remaining) return controller.close();
        const part = remaining === size ? first : zeros.subarray(0, remaining);
        remaining -= part.length;
        controller.enqueue(part);
      },
    });
    const init = {
      method: "PUT",
      headers: {
        ...ingestionHeaders,
        "Content-Type": "image/png",
        "Content-Length": String(size),
        "X-Content-SHA256": checksum,
      },
      body,
      duplex: "half",
    };
    return fetch(
      new URL(`/api/ingestion/publications/images/${hash}`, registration.url()),
      init,
    );
  }
  const path = (hash: string) => `/api/publications/images/${hash}`;
  const objects = "/api/ingestion/publications/images";
  async function archived(hash: string) {
    const after = (BigInt(`0x${hash}`) - 1n).toString(16).padStart(64, "0");
    const response = await request.get(objects, {
      headers: ingestionHeaders,
      params: { after, limit: 1 },
    });
    await expect(response).toBeOK();
    const listing = await response.json();
    expect(listing.images[0]).toMatchObject({ hash });
    return listing.images[0].archived;
  }

  async function expectImageBytes(
    response: Response,
    size: number,
    checksum: string,
  ) {
    const length = response.headers.get("Content-Length");
    const encoding = response.headers.get("Content-Encoding");
    // Preview can stream the response without a length. Fetch also decodes
    // encoded responses, so verify the bytes independently of HTTP framing.
    if (length !== null && (!encoding || encoding === "identity"))
      expect(length).toBe(String(size));
    const received = createHash("sha256");
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Missing image stream");
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      received.update(value);
    }
    expect(bytes).toBe(size);
    expect(received.digest("hex")).toBe(checksum);
  }

  const checksum = payloadHash(limit, onePixelPng);
  const saved = await upload(boundary, limit, onePixelPng, checksum);
  expect(saved.status).toBe(200);
  expect(await saved.json()).toEqual({ status: "archived" });
  expect(await archived(boundary)).toBe(true);
  const read = await fetch(new URL(path(boundary), registration.url()));
  expect(read.status).toBe(200);
  expect(read.headers.get("Content-Type")).toBe("image/png");
  await expectImageBytes(read, limit, checksum);
  const etag = read.headers.get("ETag");
  expect(etag).toBeTruthy();
  expect(
    (
      await request.get(path(boundary), {
        headers: { "If-None-Match": etag ?? "" },
      })
    ).status(),
  ).toBe(304);

  const oversized = await upload(rejected, limit + 1, onePixelPng, checksum);
  expect(oversized.status).toBe(400);
  expect(await oversized.json()).toMatchObject({ code: "response_too_large" });
  const wrongChecksum = await upload(
    rejected,
    proxyLimit + 1,
    onePixelPng,
    checksum,
  );
  expect(wrongChecksum.status).toBe(400);
  expect(await wrongChecksum.json()).toMatchObject({ code: "invalid_image" });
  // The JPEG signature alone cannot archive a large body without its frame.
  const incomplete = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 2]);
  const broken = await upload(
    rejected,
    proxyLimit + 1,
    incomplete,
    payloadHash(proxyLimit + 1, incomplete),
  );
  expect(broken.status).toBe(400);
  expect(await broken.json()).toMatchObject({ code: "invalid_image" });
  expect(await archived(rejected)).toBe(false);

  const { getPlatformProxy } = await import("wrangler");
  const worker = await getPlatformProxy<Cloudflare.Env>({
    configPath: "wrangler.dev.jsonc",
    remoteBindings: false,
    persist: { path: ".agent-work/playwright/v3" },
  });
  try {
    const bucket = worker.env.R2_PUBLICATIONS;
    const key = (id: string) => `publications/images/url-sha256/${id}`;
    const encoded = Buffer.from(
      "UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAdQoooWpP+BiOh/AAA=",
      "base64",
    );
    const metadata = {
      transform: "webp-lossless-v1",
      "original-sha256": sha256(onePixelPng),
      "original-content-type": "image/png",
      "original-size": String(onePixelPng.length),
      "original-width": "1",
      "original-height": "1",
      "original-orientation": "1",
      "stored-sha256": sha256(encoded),
      "stored-content-type": "image/webp",
      "stored-size": String(encoded.length),
      "stored-width": "1",
      "stored-height": "1",
    };
    const target = await bucket.put(key(shared), encoded, {
      httpMetadata: { contentType: "image/webp" },
      customMetadata: metadata,
    });
    const reference = (id: string, to: string, etag: string, overrides = {}) =>
      bucket.put(key(id), to, {
        httpMetadata: {
          contentType: "application/vnd.life-ustc.image-reference",
        },
        customMetadata: {
          ...metadata,
          "image-ref": to,
          "target-etag": etag,
          ...overrides,
        },
      });
    const marker = await reference(copy, shared, target.etag);
    expect(await archived(copy)).toBe(true);
    const sharedResponse = await request.get(path(copy));
    await expect(sharedResponse).toBeOK();
    expect(await sharedResponse.body()).toEqual(encoded);
    expect(sharedResponse.headers()["content-type"]).toBe("image/webp");
    expect(sharedResponse.headers().etag).toBe(`"${target.etag}"`);
    expect(
      (
        await request.get(path(copy), {
          headers: { "If-None-Match": sharedResponse.headers().etag },
        })
      ).status(),
    ).toBe(304);
    const keep = await request.post(`${objects}/${copy}`, {
      headers: ingestionHeaders,
    });
    await expect(keep).toBeOK();
    expect(await keep.json()).toMatchObject({ status: "already_archived" });
    await reference(chain, copy, marker.etag);
    expect(await archived(chain)).toBe(false);
    for (const mismatch of [
      { "original-sha256": sha256("other") },
      { "stored-sha256": sha256("other") },
      { "image-ref": "../other" },
      { "target-etag": "stale" },
    ]) {
      await reference(chain, shared, target.etag, mismatch);
      expect(await archived(chain)).toBe(false);
    }
    await bucket.delete(key(shared));
    expect(await archived(copy)).toBe(false);

    const body = Buffer.alloc(proxyLimit + 1);
    onePixelPng.copy(body);
    await worker.env.R2_PUBLICATIONS.put(
      `publications/images/url-sha256/${direct}`,
      body,
      {
        httpMetadata: { contentType: "image/png" },
      },
    );
    expect(await archived(direct)).toBe(true);
    const unmarked = await fetch(new URL(path(direct), registration.url()));
    expect(unmarked.status).toBe(200);
    expect(unmarked.headers.get("Content-Type")).toBe("image/png");
    await expectImageBytes(unmarked, body.length, sha256(body));
    const token = unmarked.headers.get("ETag");
    expect(token).toBeTruthy();
    expect(
      (
        await request.get(path(direct), {
          headers: { "If-None-Match": token ?? "" },
        })
      ).status(),
    ).toBe(304);

    const partial = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 4, 0x01, 0x02]);
    await worker.env.R2_PUBLICATIONS.put(
      `publications/images/url-sha256/${repair}`,
      partial,
      {
        httpMetadata: { contentType: "image/jpeg" },
        customMetadata: { verifiedRasterType: "image/jpeg" },
      },
    );
    const beforeRepair = await request.get(path(repair));
    await expect(beforeRepair).toBeOK();
    // A JPEG with complete frame and scan headers but a different APP prefix.
    const differentJpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe1, 0, 4, 0x01, 0x03, 0xff, 0xc0, 0, 11, 8, 0, 1, 0,
      1, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 0xff, 0xd9,
    ]);
    const wrongPrefix = await upload(
      repair,
      proxyLimit + 1,
      differentJpeg,
      payloadHash(proxyLimit + 1, differentJpeg),
    );
    expect(wrongPrefix.status).toBe(200);
    expect(await wrongPrefix.json()).toEqual({ status: "already_archived" });
    const afterRepair = await request.get(path(repair));
    expect(afterRepair.headers().etag).toBe(beforeRepair.headers().etag);
    expect(await afterRepair.body()).toEqual(partial);
  } finally {
    await worker.dispose();
  }
});

test("serve pinned image targets and recheck the live media and URL links", async ({
  request,
}) => {
  const runId = randomUUID();
  const host = "pinned-archive-image.example";
  const managedUrl = `https://${host}/${runId}/managed.png`;
  const mediaUrl = `https://${host}/${runId}/media.png`;
  const managedHash = sha256(managedUrl);
  const mediaHash = sha256(mediaUrl);
  const imagePath = (hash: string) => `/api/publications/images/${hash}`;
  const archivePath = "/api/ingestion/publications/images";
  const archiveKey = (hash: string) => `publications/images/url-sha256/${hash}`;
  const bytes = Buffer.concat([onePixelPng, Buffer.from(runId)]);
  const digest = sha256(bytes);
  const managedKey = `publications/images/sha256/${digest.slice(0, 2)}/${digest}`;
  const mediaKey = `publications/media/sha256/${digest.slice(0, 2)}/${digest}`;
  const contentType = "image/png";
  const manifest = {
    kind: "media",
    sha256: digest,
    size: bytes.length,
    contentType,
  };
  const batch = {
    protocolVersion: "1",
    producerVersion: "playwright",
    clientRunId: runId,
    sources: [
      { id: runId, name: "Pinned publication images", allowedHosts: [host] },
    ],
  };
  const publication = {
    sourceId: runId,
    publicationType: "news",
    title: "Pinned archive workflow",
    observedAt: "2026-12-20T00:00:00Z",
  };
  const imageArticle = {
    ...publication,
    canonicalUrl: `https://${host}/${runId}/images`,
    revisionHash: sha256(`${runId}-images`),
  };
  const mediaArticle = {
    ...publication,
    canonicalUrl: `https://${host}/${runId}/media`,
    revisionHash: sha256(`${runId}-media`),
  };
  await expect(
    await request.post(batches, {
      headers: ingestionHeaders,
      data: {
        ...batch,
        batchId: runId,
        observedAt: publication.observedAt,
        items: [
          {
            ...imageArticle,
            imageSources: { [managedHash]: managedUrl, [mediaHash]: mediaUrl },
          },
          { ...mediaArticle, objects: [manifest] },
        ],
      },
    }),
  ).toBeOK();

  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers: ingestionHeaders,
    data: { batchId: runId, objects: [{ kind: "media", sha256: digest }] },
  });
  await expect(plan).toBeOK();
  const [upload] = (await plan.json()).objects;
  await expect(
    await request.put(upload.uploadUrl, {
      headers: { ...ingestionHeaders, ...upload.requiredHeaders },
      data: bytes,
    }),
  ).toBeOK();

  const { getPlatformProxy } = await import("wrangler");
  const worker = await getPlatformProxy<Cloudflare.Env>({
    configPath: "wrangler.dev.jsonc",
    remoteBindings: false,
    persist: { path: ".agent-work/playwright/v3" },
  });
  const bucket = worker.env.R2_PUBLICATIONS;
  const referenceType = "application/vnd.life-ustc.image-reference";
  function putReference(
    hash: string,
    kind: string,
    etag: string,
    overrides = {},
    body = digest,
  ) {
    return bucket.put(archiveKey(hash), body, {
      httpMetadata: { contentType: referenceType },
      customMetadata: {
        "image-ref": digest,
        "target-kind": kind,
        "target-etag": etag,
        "original-sha256": digest,
        "stored-sha256": digest,
        "stored-content-type": contentType,
        "stored-size": String(bytes.length),
        ...overrides,
      },
    });
  }
  async function expectArchived(hash: string, archived: boolean) {
    const after = (BigInt(`0x${hash}`) - 1n).toString(16).padStart(64, "0");
    const response = await request.get(archivePath, {
      headers: ingestionHeaders,
      params: { after, limit: 1 },
    });
    await expect(response).toBeOK();
    expect((await response.json()).images[0]).toMatchObject({ hash, archived });
  }
  async function replaceArticle(
    article: typeof imageArticle,
    observedAt: string,
  ) {
    await expect(
      await request.post(batches, {
        headers: ingestionHeaders,
        data: {
          ...batch,
          batchId: randomUUID(),
          observedAt,
          items: [
            {
              ...article,
              observedAt,
              revisionHash: sha256(article.revisionHash + observedAt),
            },
          ],
        },
      }),
    ).toBeOK();
  }
  try {
    const managed = await bucket.put(managedKey, bytes, {
      httpMetadata: { contentType },
      customMetadata: { kind: "image", sha256: digest },
      sha256: digest,
    });
    const media = await bucket.head(mediaKey);
    expect(media).not.toBeNull();
    const mediaEtag = media?.etag ?? "";
    const probe = await request.get(imagePath(sha256(randomUUID())), {
      params: { probe: randomUUID() },
      headers: { "Cache-Control": "no-cache" },
    });
    expect(probe.status()).toBe(404);
    expect(probe.headers()).toMatchObject({
      "x-publication-image-references": "sha256-v2",
      "cache-control": "no-store",
    });

    const marker = await putReference(managedHash, "image", managed.etag);
    await putReference(mediaHash, "media", mediaEtag);
    for (const [hash, etag] of [
      [managedHash, managed.etag],
      [mediaHash, mediaEtag],
    ]) {
      await expectArchived(hash, true);
      const response = await request.get(imagePath(hash));
      await expect(response).toBeOK();
      expect(await response.body()).toEqual(bytes);
      expect(response.headers()).toMatchObject({
        "content-type": contentType,
        "x-publication-image-references": "sha256-v2",
        etag: `"${etag}"`,
      });
      if (hash === mediaHash)
        expect(response.headers()["cloudflare-cdn-cache-control"]).toBe(
          "no-store",
        );
      const conditional = await request.get(imagePath(hash), {
        headers: { "If-None-Match": `"${etag}"` },
      });
      expect(conditional.status()).toBe(304);
      const prewarm = await request.post(`${archivePath}/${hash}`, {
        headers: ingestionHeaders,
      });
      await expect(prewarm).toBeOK();
      expect(await prewarm.json()).toEqual({ status: "already_archived" });
    }
    const markerValidator = await request.get(imagePath(managedHash), {
      headers: { "If-None-Match": `"${marker.etag}"` },
    });
    await expect(markerValidator).toBeOK();
    expect(await markerValidator.body()).toEqual(bytes);

    for (const [overrides, body] of [
      [{ "target-kind": "asset" }, digest],
      [{ "image-ref": `../${digest.slice(3)}` }, digest],
      [{ "stored-size": `0${bytes.length}` }, digest],
      [{ "stored-content-type": "image/gif" }, digest],
      [{ "target-etag": "0".repeat(32) }, digest],
      [{ "stored-sha256": sha256("different") }, digest],
      [{}, sha256("different")],
    ] as const) {
      await putReference(managedHash, "image", managed.etag, overrides, body);
      await expectArchived(managedHash, false);
      expect((await request.get(imagePath(managedHash))).status()).toBe(404);
    }
    const wrongBytes = Buffer.from(bytes);
    wrongBytes[bytes.length - 1] ^= 1;
    const wrongTarget = await bucket.put(managedKey, wrongBytes, {
      httpMetadata: { contentType },
      customMetadata: { kind: "image", sha256: digest },
    });
    await putReference(managedHash, "image", wrongTarget.etag);
    expect(
      (
        await request.get(imagePath(managedHash), {
          headers: { "If-None-Match": `"${wrongTarget.etag}"` },
        })
      ).status(),
    ).toBe(404);
    await bucket.delete(managedKey);
    await expectArchived(managedHash, false);
    expect(
      (
        await request.post(`${archivePath}/${managedHash}`, {
          headers: ingestionHeaders,
        })
      ).status(),
    ).toBe(503);
    expect(
      (await bucket.head(archiveKey(managedHash)))?.httpMetadata?.contentType,
    ).toBe(referenceType);

    await replaceArticle(mediaArticle, "2026-12-21T00:00:00Z");
    await expectArchived(mediaHash, false);
    const revoked = await request.get(imagePath(mediaHash), {
      headers: { "If-None-Match": `"${mediaEtag}"` },
    });
    expect(revoked.status()).toBe(404);
    expect(revoked.headers()["cache-control"]).toBe("no-store");
    expect(await bucket.head(mediaKey)).not.toBeNull();

    await bucket.put(managedKey, bytes, {
      httpMetadata: { contentType },
      customMetadata: { kind: "image", sha256: digest },
    });
    await putReference(managedHash, "image", managed.etag);
    await expect(await request.get(imagePath(managedHash))).toBeOK();
    await replaceArticle(imageArticle, "2026-12-22T00:00:00Z");
    expect(
      (
        await request.get(imagePath(managedHash), {
          headers: { "If-None-Match": `"${managed.etag}"` },
        })
      ).status(),
    ).toBe(404);
  } finally {
    await bucket.delete([
      archiveKey(managedHash),
      archiveKey(mediaHash),
      managedKey,
      mediaKey,
    ]);
    await worker.dispose();
  }
});

test("serve bounded direct R2 image archives without replacing oversized objects", async ({
  request,
}) => {
  const runId = randomUUID();
  const host = "direct-r2-publication-image.example";
  const sourceId = `direct-r2-${runId}`;
  const canonicalUrl = `https://${host}/news/${runId}`;
  const registered = ["within", "over-limit"].map((name) => {
    const url = `https://${host}/images/${runId}/${name}.png`;
    return { hash: sha256(url), url };
  });
  const registration = await request.post(batches, {
    headers: ingestionHeaders,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: runId,
      batchId: `${runId}-initial`,
      observedAt: "2026-12-20T00:00:00Z",
      sources: [
        { id: sourceId, name: "Direct R2 images", allowedHosts: [host] },
      ],
      items: [
        {
          sourceId,
          canonicalUrl,
          publicationType: "news",
          title: `Direct R2 image limits ${runId}`,
          observedAt: "2026-12-20T00:00:00Z",
          revisionHash: sha256(`${runId}-initial`),
          imageSources: Object.fromEntries(
            registered.map(({ hash, url }) => [hash, url]),
          ),
        },
      ],
    },
  });
  await expect(registration).toBeOK();

  const { getPlatformProxy } = await import("wrangler");
  const worker = await getPlatformProxy<Cloudflare.Env>({
    configPath: "wrangler.dev.jsonc",
    remoteBindings: false,
    persist: { path: ".agent-work/playwright/v3" },
  });
  const bucket = worker.env.R2_PUBLICATIONS;
  const imagePath = (hash: string) => `/api/publications/images/${hash}`;
  const archivePath = (hash: string) =>
    `/api/ingestion/publications/images/${hash}`;
  const archiveKey = (hash: string) => `publications/images/url-sha256/${hash}`;
  const maximum = 192 * 1024 * 1024;
  const largeSize = maximum;
  const [large, overLimit] = registered;

  async function expectArchived(hash: string, expected: boolean) {
    const after = (BigInt(`0x${hash}`) - 1n).toString(16).padStart(64, "0");
    const response = await request.get("/api/ingestion/publications/images", {
      headers: ingestionHeaders,
      params: { after, limit: 1 },
    });
    await expect(response).toBeOK();
    const result = await response.json();
    expect(result.images[0]).toMatchObject({ hash, archived: expected });
  }

  // A proxy stream has no declared length. Seed the same R2 object in
  // fixed-size parts so the test runner never buffers the full image.
  async function putPaddedPng(hash: string, size: number, verified = false) {
    const upload = await bucket.createMultipartUpload(archiveKey(hash), {
      httpMetadata: { contentType: "image/png" },
      ...(verified && { customMetadata: { verifiedRasterType: "image/png" } }),
    });
    try {
      const parts = [];
      const chunk = new Uint8Array(8 * 1024 * 1024);
      chunk.set(onePixelPng);
      for (let offset = 0; offset < size; offset += chunk.length) {
        const length = Math.min(chunk.length, size - offset);
        parts.push(
          await upload.uploadPart(parts.length + 1, chunk.subarray(0, length)),
        );
        if (offset === 0) chunk.fill(0, 0, onePixelPng.length);
      }
      await upload.complete(parts);
    } catch (error) {
      await upload.abort().catch(() => undefined);
      throw error;
    }
  }

  try {
    await putPaddedPng(large.hash, largeSize);
    await expectArchived(large.hash, true);

    const publicRead = await fetch(
      new URL(imagePath(large.hash), registration.url()),
    );
    expect(publicRead.status).toBe(200);
    expect(publicRead.headers.get("Content-Type")).toBe("image/png");
    // Local R2 can stream multipart responses without Content-Length.
    // Count and hash the bytes delivered to the public reader below.
    const length = publicRead.headers.get("Content-Length");
    if (length !== null) expect(Number(length)).toBe(largeSize);
    const responseHash = createHash("sha256");
    const reader = publicRead.body?.getReader();
    if (!reader) throw new Error("Missing direct R2 image stream");
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      responseHash.update(value);
    }
    expect(received).toBe(largeSize);
    expect(responseHash.digest("hex")).toBe(paddedPngSha256(largeSize));
    const etag = publicRead.headers.get("ETag");
    expect(etag).toBeTruthy();
    expect(
      (
        await request.get(imagePath(large.hash), {
          headers: { "If-None-Match": etag ?? "" },
        })
      ).status(),
    ).toBe(304);

    await putPaddedPng(overLimit.hash, maximum + 1, true);
    await expectArchived(overLimit.hash, false);
    const tooLarge = await request.get(imagePath(overLimit.hash));
    expect(tooLarge.status()).toBe(404);
    expect(tooLarge.headers()["cache-control"]).toContain("no-store");

    const smallUpload = await request.put(archivePath(overLimit.hash), {
      headers: {
        ...ingestionHeaders,
        "Content-Type": "image/png",
        "Content-Length": String(onePixelPng.length),
        "X-Content-SHA256": sha256(onePixelPng),
      },
      data: onePixelPng,
    });
    expect(smallUpload.status()).toBe(422);
    expect(await smallUpload.json()).toMatchObject({
      code: "response_too_large",
    });
    const refresh = await request.post(archivePath(overLimit.hash), {
      headers: ingestionHeaders,
    });
    expect(refresh.status()).toBe(422);
    expect(await refresh.json()).toMatchObject({ code: "response_too_large" });
    expect((await bucket.head(archiveKey(overLimit.hash)))?.size).toBe(
      maximum + 1,
    );

    const withdrawal = await request.post(batches, {
      headers: ingestionHeaders,
      data: {
        protocolVersion: "1",
        producerVersion: "playwright",
        clientRunId: runId,
        batchId: `${runId}-withdrawal`,
        observedAt: "2026-12-21T00:00:00Z",
        sources: [
          { id: sourceId, name: "Direct R2 images", allowedHosts: [host] },
        ],
        items: [
          {
            sourceId,
            canonicalUrl,
            publicationType: "news",
            title: `Direct R2 image limits ${runId}`,
            observedAt: "2026-12-21T00:00:00Z",
            revisionHash: sha256(`${runId}-withdrawn`),
            imageSources: {},
          },
        ],
      },
    });
    await expect(withdrawal).toBeOK();
    const withdrawn = await request.get(imagePath(large.hash), {
      headers: { "If-None-Match": etag ?? "" },
    });
    expect(withdrawn.status()).toBe(404);
  } finally {
    await Promise.all(
      registered.map(({ hash }) => bucket.delete(archiveKey(hash))),
    );
    await worker.dispose();
  }
});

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
  const firstAsset = Buffer.from(`first ${runId}`);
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
      bytes: firstAsset,
      sortOrder: 1,
      filename: "first.txt",
    },
  ];
  const manifest = files.map(({ bytes, ...object }) => ({
    ...object,
    sha256: sha256(bytes),
    size: bytes.length,
  }));
  const assets = manifest.filter(({ kind }) => kind === "asset");
  const assetDigest = sha256(firstAsset);
  const assetPath = `/api/publications/objects/asset/${assetDigest}`;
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
  const firstArticle = {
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
  };
  const created = await request.post(batches, {
    headers: ingestionHeaders,
    data: {
      ...batch,
      batchId: firstBatchId,
      observedAt: firstDate,
      items: [
        firstArticle,
        {
          ...publication,
          canonicalUrl: siblingUrl,
          revisionHash: sha256(`${runId}-sibling`),
          observedAt: firstDate,
          objects: assets,
        },
        {
          ...publication,
          canonicalUrl: `https://${host}/hidden/${runId}`,
          publicationType: "other",
          revisionHash: sha256(`${runId}-hidden`),
          observedAt: firstDate,
          objects: assets,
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
    expect((await request.get(assetPath)).status()).toBe(404);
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

    const planPath = "/api/ingestion/publications/objects/plan";
    const plan = await request.post(planPath, {
      headers: ingestionHeaders,
      data: {
        batchId: firstBatchId,
        objects: manifest.map(({ kind, sha256 }) => ({ kind, sha256 })),
      },
    });
    await expect(plan).toBeOK();
    const { objects } = await plan.json();
    expect(objects).toHaveLength(files.length);
    const [, attachment, delivered] = files.map((file) => {
      const planned = objects.find(
        ({ kind, sha256: digest }: { kind: string; sha256: string }) =>
          kind === file.kind && digest === sha256(file.bytes),
      );
      expect(planned).toMatchObject({
        status: "upload_required",
        uploadUrl: expect.any(String),
      });
      return [
        planned.uploadUrl,
        {
          data: file.bytes,
          headers: { ...ingestionHeaders, ...planned.requiredHeaders },
        },
      ] as const;
    });
    await expect(await request.put(...delivered)).toBeOK();
    const retry = {
      ...batch,
      batchId: randomUUID(),
      observedAt: firstDate,
      items: [firstArticle],
    };
    const redelivery = await request.post(batches, {
      headers: ingestionHeaders,
      data: retry,
    });
    await expect(redelivery).toBeOK();
    const missing = manifest
      .slice(0, 2)
      .map(({ kind, sha256 }) => ({ kind, sha256 }));
    expect(await redelivery.json()).toMatchObject({
      results: [
        {
          status: "unchanged",
          revisionId: article.revisionId,
          objectsNeedingUpload: missing,
        },
      ],
    });

    const resume = await request.post(planPath, {
      headers: ingestionHeaders,
      data: { batchId: retry.batchId, objects: [missing[0]] },
    });
    await expect(resume).toBeOK();
    const [body] = (await resume.json()).objects;
    expect(body).toMatchObject({
      ...missing[0],
      status: "upload_required",
      uploadUrl: expect.stringContaining(`/${retry.batchId}/`),
    });

    await test.step("check crawler claims and keep concurrent uploads visible", async () => {
      const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
      if (!connectionString)
        throw new Error("Missing isolated workflow database");
      const db = new Client({ connectionString });
      const inFlight: Promise<APIResponse>[] = [];
      let replies: APIResponse[];
      // The first writer holds the tuple lock while waiting for our transaction.
      // A second writer queues for that same tuple after comparing both R2 objects.
      const writers = async () => {
        const result = await db.query(
          `SELECT count(*)::int AS writers FROM pg_locks
           WHERE locktype = 'tuple' AND relation = '"PublicationObject"'::regclass
             AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
        );
        return result.rows[0].writers;
      };
      await db.connect();
      try {
        const claims = await db.query(
          `SELECT b."batchId", b."principalKey" AS "batchKey", b."principalId" AS "batchUser",
                  r."principalKey" AS "runKey", r."principalId" AS "runUser", u.id AS "serviceUser",
                  ARRAY(SELECT c."expectedSha256" FROM "IngestionBatchObject" c
                        WHERE c."batchId" = b.id ORDER BY c."expectedSha256" COLLATE "C") AS hashes
           FROM "IngestionRun" r
           JOIN "IngestionBatch" b ON b."runId" = r.id
           LEFT JOIN "User" u ON u.id = r."principalKey"
           WHERE r."clientRunId" = $1`,
          [runId],
        );
        const crawler = "service:publication-crawler";
        const hashes = manifest.map((object) => object.sha256).sort();
        expect(claims.rows).toHaveLength(2);
        for (const batchId of [firstBatchId, retry.batchId]) {
          expect(claims.rows).toContainEqual({
            batchId,
            batchKey: crawler,
            runKey: crawler,
            batchUser: null,
            runUser: null,
            serviceUser: null,
            hashes,
          });
        }

        await db.query("BEGIN");
        await db.query(
          `SELECT id FROM "PublicationObject" WHERE kind = 'asset' AND sha256 = $1 FOR UPDATE`,
          [missing[1].sha256],
        );
        inFlight.push(request.put(...attachment));
        await expect.poll(writers).toBe(1);
        inFlight.push(
          request.post(planPath, {
            headers: ingestionHeaders,
            data: { batchId: retry.batchId, objects: missing },
          }),
        );
        await expect.poll(writers).toBe(2);
        await expect(
          await request.put(body.uploadUrl, {
            headers: { ...ingestionHeaders, ...body.requiredHeaders },
            data: markdown,
          }),
        ).toBeOK();
        const during = await request.get(detailPath);
        await expect(during).toBeOK();
        expect((await during.json()).revision.bodyMarkdown).toBe(
          markdown.toString(),
        );
      } finally {
        // Disconnecting releases the row lock even if the assertion failed.
        await db.end();
        replies = await Promise.all(inFlight);
      }
      for (const response of replies) await expect(response).toBeOK();
    });

    const final = await request.post(batches, {
      headers: ingestionHeaders,
      data: { ...retry, batchId: randomUUID() },
    });
    await expect(final).toBeOK();
    const { results } = await final.json();
    expect(results[0]).toMatchObject({
      status: "unchanged",
      revisionId: article.revisionId,
    });
    expect(results[0]).not.toHaveProperty("objectsNeedingUpload");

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
    await test.step("revalidate a warm article against the current stored bytes", async () => {
      const { getPlatformProxy } = await import("wrangler");
      const worker = await getPlatformProxy<Cloudflare.Env>({
        configPath: "wrangler.dev.jsonc",
        remoteBindings: false,
        persist: { path: ".agent-work/playwright/v3" },
      });
      const bucket = worker.env.R2_PUBLICATIONS;
      const digest = sha256(markdown);
      const key = `publications/body_markdown/sha256/${digest.slice(0, 2)}/${digest}`;
      const original = await bucket.head(key);
      const metadata = {
        httpMetadata: original?.httpMetadata,
        customMetadata: original?.customMetadata,
      };
      try {
        expect(original?.size).toBe(markdown.length);
        const objectPath = `/api/publications/objects/body_markdown/${digest}`;
        const recheck = {
          headers: { "If-None-Match": `"older", W/${original?.httpEtag}` },
        };
        expect((await request.get(objectPath, recheck)).status()).toBe(304);
        for (const change of ["type", "size", "bytes", "missing"]) {
          if (change === "type") {
            // Identical bytes and ETag with changed metadata.
            await bucket.put(key, markdown, {
              httpMetadata: { contentType: "text/plain" },
            });
          } else if (change === "size") {
            await bucket.put(key, markdown.subarray(1), metadata);
          } else if (change === "bytes") {
            await bucket.put(key, Buffer.alloc(markdown.length, 65), metadata);
          } else {
            await bucket.delete(key);
          }
          const unavailable = await request.get(detailPath);
          await expect(unavailable).toBeOK();
          expect(await unavailable.json(), change).toMatchObject({
            renderedBodyHtml: "",
            revision: { bodyMarkdown: null },
          });
          if (change !== "bytes") {
            const invalid = await request.get(objectPath, recheck);
            expect(invalid.status()).toBe(404);
            expect(invalid.headers()["cache-control"]).toContain("no-store");
          }
          await bucket.put(key, markdown, metadata);
          const recovered = await request.get(detailPath);
          await expect(recovered).toBeOK();
          expect((await recovered.json()).revision.bodyMarkdown).toBe(
            markdown.toString(),
          );
        }
      } finally {
        await bucket.put(key, markdown, metadata);
        await worker.dispose();
      }
    });
    const listed = await request.get("/api/publications", {
      params: { source: sourceId, query: canonicalUrl, fold: "1" },
    });
    await expect(listed).toBeOK();
    const page = await listed.json();
    expect(page).toMatchObject({
      pagination: { total: 1 },
      data: [
        {
          id: article.publicationId,
          source: detail.source,
          revision: { id: article.revisionId, title: publication.title },
          objects: [
            { filename: "first.txt", sha256: assetDigest, sortOrder: 1 },
            { filename: "second.txt", sortOrder: 2 },
            { kind: "body_markdown", sortOrder: null },
          ],
        },
      ],
    });
    expect(page.data[0].revision).not.toHaveProperty("bodyText");
    expect(
      detail.revision.objects.map(
        ({ filename }: { filename: string | null }) => filename,
      ),
    ).toEqual(["first.txt", "second.txt", null]);
    const namedPath = `${assetPath}?publication=${article.publicationId}`;
    expect(detail.revision.objects[0].url).toBe(namedPath);
    const named = await request.get(`${namedPath}&filename=unsafe.html`);
    await expect(named).toBeOK();
    expect(named.headers()["content-disposition"]).toBe(
      `attachment; filename="first.txt"; filename*=UTF-8''first.txt`,
    );
    expect(await named.body()).toEqual(firstAsset);
    expect(
      (
        await request.get(`${assetPath}?publication=${hidden.publicationId}`)
      ).status(),
    ).toBe(404);
    const web = await request.get(`/news/${article.publicationId}`);
    await expect(web).toBeOK();
    const html = await web.text();
    expect(html).toContain("<p>Verified article body.</p>");
    expect(html).not.toContain("Plain-text article fallback");
    expect(
      (await request.get(`/api/publications/${hidden.publicationId}`)).status(),
    ).toBe(404);
  });

  const cachePolicy = {
    "cache-control": "public, no-cache, no-transform",
    "cloudflare-cdn-cache-control": "no-store",
  };
  const attachment = await request.get(assetPath);
  expect(attachment.status()).toBe(200);
  expect(attachment.headers()).toMatchObject({
    ...cachePolicy,
    "content-disposition": `attachment; filename="publication-asset-${assetDigest.slice(0, 16)}.txt"`,
    "content-type": "text/plain",
    "x-content-type-options": "nosniff",
    etag: expect.any(String),
  });
  expect(await attachment.body()).toEqual(firstAsset);
  for (const condition of ["*", `W/${attachment.headers().etag}`]) {
    const match = await request.get(assetPath, {
      headers: { "If-None-Match": condition },
    });
    expect(match.status()).toBe(304);
    expect(await match.body()).toHaveLength(0);
  }
  const stale = await request.get(assetPath, {
    headers: { "If-None-Match": '"older"' },
  });
  await expect(stale).toBeOK();
  expect(await stale.body()).toEqual(firstAsset);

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

  // A valid but incorrect declaration must not override the PNG signature.
  const archived = await request.put(archivePath, {
    ...upload,
    headers: { ...upload.headers, "Content-Type": "image/jpeg" },
  });
  await expect(archived).toBeOK();
  expect(await archived.json()).toEqual({ status: "archived" });
  const inventory = await request.get("/api/ingestion/publications/images", {
    headers: ingestionHeaders,
  });
  await expect(inventory).toBeOK();
  expect((await inventory.json()).images).toContainEqual({
    hash,
    host,
    archived: true,
  });

  const duplicate = await request.put(archivePath, upload);
  await expect(duplicate).toBeOK();
  expect(await duplicate.json()).toEqual({ status: "already_archived" });

  // An eligible upload above the proxy's 10 MiB limit also keeps the first archive.
  const large = Buffer.alloc(10 * 1024 * 1024 + 1);
  onePixelPng.copy(large);
  const largerDuplicate = await request.put(archivePath, {
    headers: {
      ...upload.headers,
      "Content-Length": String(large.length),
      "X-Content-SHA256": sha256(large),
    },
    data: large,
  });
  await expect(largerDuplicate).toBeOK();
  expect(await largerDuplicate.json()).toEqual({ status: "already_archived" });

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
  expect(revalidated.headers()["content-type"]).toBe("image/png");
  for (const condition of ["*", `"older", W/${etag}`]) {
    const unchanged = await request.get(imagePath, {
      headers: { "If-None-Match": condition },
    });
    expect(unchanged.status()).toBe(304);
    expect(unchanged.headers().etag).toBe(etag);
  }
  const replaced = await request.get(imagePath, {
    headers: { "If-None-Match": '"older"' },
  });
  await expect(replaced).toBeOK();
  expect(await replaced.body()).toEqual(onePixelPng);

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

  await test.step("a shared attachment needs a current public article even with a matching ETag", async () => {
    const etag = attachment.headers().etag;
    const recheck = { headers: { "If-None-Match": etag } };
    for (const options of [undefined, recheck]) {
      const removed = await request.get(
        `${assetPath}?publication=${article.publicationId}`,
        options,
      );
      expect(removed.status()).toBe(404);
      expect(removed.headers()["cache-control"]).toContain("no-store");
    }
    const sharedNamed = await request.get(
      `${assetPath}?publication=${sibling.publicationId}`,
      recheck,
    );
    expect(sharedNamed.status()).toBe(304);
    const shared = await request.get(assetPath, recheck);
    expect(shared.status()).toBe(304);
    expect(shared.headers()).toMatchObject({ ...cachePolicy, etag });
    expect(await shared.body()).toHaveLength(0);

    const observedAt = "2025-01-03T12:00:00Z";
    const withdrawn = await request.post(batches, {
      headers: ingestionHeaders,
      data: {
        ...batch,
        batchId: `${runId}-withdrawn`,
        observedAt,
        items: [
          {
            sourceId,
            canonicalUrl: siblingUrl,
            observedAt,
            revisionHash: sha256(`${runId}-withdrawn`),
            tombstone: true,
          },
        ],
      },
    });
    await expect(withdrawn).toBeOK();
    expect(await withdrawn.json()).toMatchObject({
      results: [{ status: "updated", publicationId: sibling.publicationId }],
    });
    for (const options of [undefined, recheck]) {
      const denied = await request.get(assetPath, options);
      expect(denied.status()).toBe(404);
      expect(denied.headers()["cache-control"]).toContain("no-store");
      expect(denied.headers().etag).toBeUndefined();
    }
  });
});
