import { hash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const ingestionHeaders = {
  "X-Publication-Ingestion-Secret": "local-publication-workflow",
};
const capability = { "x-publication-media-image-references": "sha256-v2" };
const noCache = { "cache-control": "private, no-store" };
const batches = "/api/ingestion/publications/batches";
const sha256 = (value: Buffer | string) => hash("sha256", value, "hex");

for (const declared of ["image/png", "image/jpeg"])
  test(`read a managed PNG through an independently authorized ${declared} media object`, async ({
    request,
  }) => {
    const id = randomUUID();
    const host = "publication-media-references.example";
    const canonicalUrl = `https://${host}/${id}`;
    const observedAt = "2026-12-23T02:00:00Z";
    const bytes = Buffer.concat([
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNY5KIAAAKSAQdM4segAAAAAElFTkSuQmCC",
        "base64",
      ),
      Buffer.from(id),
    ]);
    const digest = sha256(bytes);
    const contentType = "image/png";
    const claim = { kind: "media", sha256: digest };
    const path = `/api/publications/objects/media/${digest}`;
    const suffix = `sha256/${digest.slice(0, 2)}/${digest}`;
    const mediaKey = `publications/media/${suffix}`;
    const imageKey = `publications/images/${suffix}`;
    const batch = {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: id,
      sources: [{ id, name: "Media image references", allowedHosts: [host] }],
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
            title: "Publication with a shared image",
            observedAt,
            revisionHash: sha256(id),
            objects: [{ ...claim, contentType: declared, size: bytes.length }],
          },
        ],
      },
    });
    await expect(created).toBeOK();
    const [{ publicationId }] = (await created.json()).results;
    expect(publicationId).toEqual(expect.any(String));
    const plan = () =>
      request.post("/api/ingestion/publications/objects/plan", {
        headers: ingestionHeaders,
        data: { batchId: id, objects: [claim] },
      });
    const probe = await request.get(
      `/api/publications/objects/media/${sha256(randomUUID())}`,
    );
    expect(probe.status()).toBe(404);
    expect(probe.headers()).toMatchObject({ ...capability, ...noCache });

    const { getPlatformProxy } = await import("wrangler");
    const worker = await getPlatformProxy<Cloudflare.Env>({
      configPath: "wrangler.dev.jsonc",
      remoteBindings: false,
      persist: { path: ".agent-work/playwright/v3" },
    });
    const bucket = worker.env.R2_PUBLICATIONS;
    try {
      const imageOptions = {
        httpMetadata: { contentType },
        customMetadata: { kind: "image", sha256: digest },
      };
      const target = await bucket.put(imageKey, bytes, imageOptions);
      const referenceOptions = {
        httpMetadata: {
          contentType: "application/vnd.life-ustc.image-reference",
        },
        customMetadata: {
          ...(declared === contentType
            ? {}
            : { "original-content-type": declared }),
          "image-ref": digest,
          "target-kind": "image",
          "target-etag": target.etag,
          "original-sha256": digest,
          "stored-sha256": digest,
          "stored-content-type": contentType,
          "stored-size": String(bytes.length),
        },
      };
      await bucket.put(mediaKey, "0".repeat(64), referenceOptions);
      const incomplete = await plan();
      await expect(incomplete).toBeOK();
      const [upload] = (await incomplete.json()).objects;
      expect(upload).toMatchObject({ status: "upload_required" });

      if (declared !== contentType) {
        const unbound = { ...referenceOptions.customMetadata };
        Reflect.deleteProperty(unbound, "original-content-type");
        await bucket.put(mediaKey, digest, {
          ...referenceOptions,
          customMetadata: unbound,
        });
        expect((await (await plan()).json()).objects[0].status).toBe(
          "upload_required",
        );
      }
      const marker = await bucket.put(mediaKey, digest, referenceOptions);
      expect((await request.get(path)).status()).toBe(404);
      const verified = await plan();
      await expect(verified).toBeOK();
      expect(await verified.json()).toMatchObject({
        objects: [{ status: "already_present", uploadUrl: null }],
      });
      expect(await bucket.head(mediaKey)).toMatchObject({
        etag: marker.etag,
        size: 64,
      });
      const full = await request.get(path, { headers: { Range: "bytes=0-1" } });
      expect(full.status()).toBe(200);
      expect(full.headers()).toMatchObject({
        ...capability,
        "cache-control": "public, no-cache, no-transform",
        "cloudflare-cdn-cache-control": "no-store",
        "content-type": contentType,
        "content-disposition": "inline",
        "x-content-type-options": "nosniff",
        etag: target.httpEtag,
      });
      expect(full.headers()).not.toHaveProperty("accept-ranges");
      expect(full.headers()).not.toHaveProperty("content-range");
      expect(await full.body()).toEqual(bytes);

      for (const validator of [target.httpEtag, `W/${target.httpEtag}`, "*"]) {
        const unchanged = await request.get(path, {
          headers: { "If-None-Match": validator },
        });
        expect(unchanged.status(), validator).toBe(304);
        expect(unchanged.headers()).toMatchObject({
          ...capability,
          etag: target.httpEtag,
        });
        expect(await unchanged.body()).toHaveLength(0);
      }
      const markerEtag = await request.get(path, {
        headers: { "If-None-Match": marker.httpEtag },
      });
      expect(markerEtag.status()).toBe(200);
      expect(await markerEtag.body()).toEqual(bytes);

      await test.step("reject inconsistent markers and managed objects before a 304", async () => {
        const conditional = {
          headers: { "If-None-Match": target.httpEtag },
        };
        for (const change of [
          { "original-content-type": "image/gif" },
          { "target-kind": "media" },
          { "stored-size": String(10 * 1024 * 1024 + 1) },
          { "stored-content-type": "image/jpeg" },
          { "target-etag": "0".repeat(32) },
          { "image-ref": sha256("unrelated image") },
        ]) {
          await bucket.put(mediaKey, digest, {
            ...referenceOptions,
            customMetadata: { ...referenceOptions.customMetadata, ...change },
          });
          const inconsistent = await request.get(path, conditional);
          expect(inconsistent.status(), JSON.stringify(change)).toBe(404);
          expect(inconsistent.headers()).toMatchObject({
            ...capability,
            ...noCache,
          });
        }
        await bucket.put(mediaKey, digest, referenceOptions);
        await bucket.delete(imageKey);
        expect((await request.get(path, conditional)).status()).toBe(404);

        const chained = await bucket.put(imageKey, digest, referenceOptions);
        await bucket.put(mediaKey, digest, {
          ...referenceOptions,
          customMetadata: {
            ...referenceOptions.customMetadata,
            "target-etag": chained.etag,
          },
        });
        expect((await request.get(path, conditional)).status()).toBe(404);

        const changedBytes = Buffer.from(bytes);
        changedBytes[changedBytes.length - 1] ^= 1;
        const wrong = await bucket.put(imageKey, changedBytes, imageOptions);
        await bucket.put(mediaKey, digest, {
          ...referenceOptions,
          customMetadata: {
            ...referenceOptions.customMetadata,
            "target-etag": wrong.etag,
          },
        });
        const corrupted = await request.get(path, {
          headers: { "If-None-Match": wrong.httpEtag },
        });
        expect(corrupted.status()).toBe(404);
        expect(corrupted.headers()).toMatchObject(noCache);
      });

      const reuploaded = await request.put(upload.uploadUrl, {
        headers: { ...ingestionHeaders, ...upload.requiredHeaders },
        data: bytes,
      });
      await expect(reuploaded).toBeOK();
      expect(await reuploaded.json()).toMatchObject({ status: "linked" });
      const direct = await request.get(path);
      await expect(direct).toBeOK();
      expect(direct.headers()).toMatchObject({
        ...capability,
        etag: target.httpEtag,
      });
      expect(await direct.body()).toEqual(bytes);
      await bucket.put(imageKey, bytes, imageOptions);
      await bucket.put(mediaKey, digest, referenceOptions);

      const withdrawnAt = "2026-12-23T03:00:00Z";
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
      const unpublished = await request.get(path, {
        headers: { "If-None-Match": target.httpEtag },
      });
      expect(unpublished.status()).toBe(404);
      expect(unpublished.headers()).toMatchObject({
        ...capability,
        ...noCache,
      });
      expect(unpublished.headers()).not.toHaveProperty("etag");
    } finally {
      await bucket.delete([mediaKey, imageKey]);
      await worker.dispose();
    }
  });
