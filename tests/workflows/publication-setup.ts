import { createHash } from "node:crypto";
import { type APIRequestContext, expect } from "@playwright/test";
import type { Client } from "pg";

export const publicationIngestionHeaders = {
  "X-Publication-Ingestion-Secret": "local-publication-workflow",
};
const ingestion = "/api/ingestion/publications";

export function publicationDigest(data: Buffer | string) {
  return createHash("sha256").update(data).digest("hex");
}

type File = {
  kind: string;
  contentType: string;
  bytes: Buffer | string;
  sourceUrl?: string;
  filename?: string;
};

export function publicationObject({ bytes, ...file }: File) {
  return {
    ...file,
    sha256: publicationDigest(bytes),
    size: Buffer.byteLength(bytes),
  };
}

type Article = {
  canonicalUrl: string;
  title: string;
  publicationType: string;
  revisionHash?: string;
  sourcePageUrl?: string;
  summary?: string;
  bodyText?: string;
  publishedAt?: string | null;
  imageSources?: Record<string, string>;
  rawMetadata?: Record<string, unknown>;
  objects?: ReturnType<typeof publicationObject>[];
};

type Source = { id: string; name: string; allowedHosts?: string[] };

export async function registerPublicationBatch(
  request: APIRequestContext,
  data: {
    batchId: string;
    clientRunId?: string;
    observedAt: string;
    sources: Source[];
    items: (Article & { sourceId: string; observedAt: string })[];
  },
) {
  const response = await request.post(`${ingestion}/batches`, {
    headers: publicationIngestionHeaders,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: data.batchId,
      ...data,
    },
  });
  await expect(response).toBeOK();
  const { results }: { results: { publicationId: string }[] } =
    await response.json();
  return results;
}

export function registerPublications(
  request: APIRequestContext,
  batchId: string,
  source: Source,
  observedAt: string,
  articles: Article[],
) {
  return registerPublicationBatch(request, {
    batchId,
    observedAt,
    sources: [source],
    items: articles.map((article) => ({
      sourceId: source.id,
      observedAt,
      revisionHash: publicationDigest(article.canonicalUrl),
      ...article,
    })),
  });
}

export async function removePublicationRun(
  db: Client,
  clientRunId: string,
  sourceIds: string[],
) {
  await db.query(
    `DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN
     (SELECT id FROM "Publication" WHERE "sourceId" = ANY($1::text[]))`,
    [sourceIds],
  );
  await db.query('DELETE FROM "PublicationSource" WHERE id = ANY($1::text[])', [
    sourceIds,
  ]);
  await db.query('DELETE FROM "IngestionRun" WHERE "clientRunId" = $1', [
    clientRunId,
  ]);
}

export async function uploadPublicationObjects(
  request: APIRequestContext,
  batchId: string,
  files: readonly File[],
) {
  const bodies = new Map<string, Buffer | string>();
  const objects = files.map(({ kind, bytes }) => {
    const sha256 = publicationDigest(bytes);
    bodies.set(sha256, bytes);
    return { kind, sha256 };
  });
  const plan = await request.post(`${ingestion}/objects/plan`, {
    headers: publicationIngestionHeaders,
    data: { batchId, objects },
  });
  await expect(plan).toBeOK();
  const {
    objects: uploads,
  }: {
    objects: {
      sha256: string;
      status: string;
      uploadUrl: string;
      requiredHeaders: Record<string, string>;
    }[];
  } = await plan.json();
  for (const upload of uploads) {
    if (upload.status === "already_present") continue;
    const data = bodies.get(upload.sha256);
    if (data === undefined) throw new Error("Unexpected publication upload");
    await expect(
      await request.put(upload.uploadUrl, {
        headers: { ...publicationIngestionHeaders, ...upload.requiredHeaders },
        data,
      }),
    ).toBeOK();
  }
}

export function publicationBody(
  kind: "body_markdown" | "body_html",
  bytes: Buffer | string,
) {
  return {
    kind,
    contentType: kind === "body_html" ? "text/html" : "text/markdown",
    bytes,
  };
}

export const gif = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
  "base64",
);

export async function archivePublicationImage(
  request: APIRequestContext,
  hash: string,
  contentType: string,
  bytes: Buffer,
) {
  await expect(
    await request.put(`${ingestion}/images/${hash}`, {
      headers: {
        ...publicationIngestionHeaders,
        "Content-Type": contentType,
        "Content-Length": String(bytes.length),
        "X-Content-SHA256": publicationDigest(bytes),
      },
      data: bytes,
    }),
  ).toBeOK();
}

export async function openPublicationBindings() {
  const { getPlatformProxy } = await import("wrangler");
  return getPlatformProxy<Cloudflare.Env>({
    configPath: "wrangler.dev.jsonc",
    remoteBindings: false,
    persist: { path: ".agent-work/playwright/v3" },
  });
}
