import type {
  CloudflareR2Bucket,
  CloudflareR2Object,
} from "@/lib/adapters/cloudflare-runtime";
import { prisma } from "@/lib/db/prisma";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { logAppEvent } from "@/lib/log/app-logger";
import {
  getCloudflareR2PublicationsBucket,
  runCloudflareTraceSpan,
} from "@/lib/ports/runtime";
import { detectRasterContentType } from "./publication-raster-content-type";

const PUBLICATION_IMAGE_ORIGIN = "ustc.edu.cn";
const PUBLICATION_IMAGE_R2_PREFIX = "publications/images/url-sha256/";
const PUBLICATION_IMAGE_MAX_REDIRECTS = 5;
const PUBLICATION_IMAGE_FETCH_TIMEOUT_MS = 10_000;

/** Image URLs are mutable upstream resources, so responses use a finite
 * cache lifetime and do not advertise content-addressed immutability. The
 * R2 copy is an archival first successful fetch for this URL hash. */
export const PUBLICATION_IMAGE_CACHE_HEADERS = {
  "Cache-Control":
    "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800, no-transform",
  "Cloudflare-CDN-Cache-Control":
    "public, max-age=86400, stale-while-revalidate=604800, no-transform",
} as const;

export const PUBLICATION_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

const RASTER_CONTENT_TYPES = new Set([
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/tiff",
  "image/webp",
]);

const EXTENSION_CONTENT_TYPES: Record<string, string> = {
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
  ".webp": "image/webp",
};

type PublicationImageSourceOwner = {
  originalUrl: string;
  /** The exact public hostname derived from the trusted registry URL. */
  registeredHost: string;
  publication: {
    source: {
      allowedHosts: string[];
      blockedHosts: string[];
    };
  };
};

export class PublicationImageStorageUnavailableError extends Error {
  readonly code = "publication_image_storage_unavailable";
}

type PublicationImageOriginFailureReason =
  | "response_too_large"
  | "empty_body"
  | "body_read_failed"
  | "fetch_failed"
  | "timeout"
  | "redirect_disallowed"
  | "serial_archive_required"
  | "redirect_limit"
  | "redirect_missing_location"
  | "redirect_invalid"
  | "upstream_status"
  | "content_type";

export class PublicationImageOriginError extends Error {
  readonly code = "publication_image_origin_error";

  constructor(
    readonly reason: PublicationImageOriginFailureReason,
    message: string,
    options?: ErrorOptions & {
      upstreamStatus?: number;
      retryAfterSeconds?: number;
    },
  ) {
    super(message, options);
    this.upstreamStatus = options?.upstreamStatus;
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }

  readonly upstreamStatus: number | undefined;
  readonly retryAfterSeconds: number | undefined;
}

function normalizeHost(value: string) {
  const host = value.trim().toLowerCase().replace(/\.$/, "");
  if (!host || host.includes("/") || host.includes("\\")) return null;
  if (host.startsWith("[") || host.endsWith("]") || host.includes(":")) {
    return null;
  }
  if (isNumericIpv4(host)) return null;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "local" ||
    host.endsWith(".local") ||
    host === "internal" ||
    host.endsWith(".internal") ||
    host === "intranet" ||
    host.endsWith(".intranet") ||
    host === "home.arpa" ||
    host.endsWith(".home.arpa") ||
    host === "lan" ||
    host.endsWith(".lan")
  ) {
    return null;
  }
  return host;
}

function isNumericIpv4(value: string) {
  const parts = value.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d+$/.test(part))) {
    return false;
  }
  return parts.every((part) => Number(part) >= 0 && Number(part) <= 255);
}

function hostMatches(hostname: string, configuredHost: string) {
  const host = normalizeHost(hostname);
  const configured = normalizeHost(configuredHost);
  if (!host || !configured) return false;
  return host === configured || host.endsWith(`.${configured}`);
}

function sourceAllowsHost(
  hostname: string,
  source: PublicationImageSourceOwner["publication"]["source"],
  registeredHost?: string,
) {
  const host = normalizeHost(hostname);
  if (!host) return false;
  if (source.blockedHosts.some((blocked) => hostMatches(host, blocked))) {
    return false;
  }
  const exactRegisteredHost = registeredHost
    ? normalizeHost(registeredHost)
    : null;
  if (exactRegisteredHost && host === exactRegisteredHost) return true;
  if (hostMatches(host, PUBLICATION_IMAGE_ORIGIN)) return true;
  return source.allowedHosts.some((allowed) => hostMatches(host, allowed));
}

/** Validate every URL before it is fetched, including after redirects. */
export function parsePublicationImageOrigin(
  value: string,
  source: PublicationImageSourceOwner["publication"]["source"],
  registeredHost?: string,
) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.port ||
    !sourceAllowsHost(url.hostname, source, registeredHost)
  ) {
    return null;
  }
  return url;
}

function imageUrlHash(value: string) {
  return globalThis.crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(value))
    .then((digest) =>
      Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join(""),
    );
}

async function findImageSource(hash: string) {
  const sources = await withRuntimeDatabaseAdapter("app", async (adapter) => {
    const result = await adapter.queryRaw({
      sql: `
        SELECT image.url, source."allowedHosts", source."blockedHosts"
        FROM "PublicationImageSource" image
        JOIN "PublicationRevisionImageSource" ref ON ref."imageSourceId" = image.id
        JOIN "PublicationRevision" revision ON revision.id = ref."revisionId"
        JOIN "Publication" publication ON publication.id = revision."publicationId"
          AND publication."currentRevisionId" = revision.id
        JOIN "PublicationSource" source ON source.id = publication."sourceId"
        WHERE image.id = $1
          AND NOT revision."isTombstone"
          AND publication."deletedAt" IS NULL
          AND revision."publicationType" IN ('news', 'notice')
          AND publication."publicationType" IN ('news', 'notice')
      `,
      args: [hash],
      argTypes: [{ scalarType: "string", arity: "scalar" }],
    });
    return result.rows as [string, string[], string[]][];
  });
  const source = sources[0];
  if (!source) return null;
  const [url] = source;
  let registeredHost: string | null;
  try {
    registeredHost = normalizeHost(new URL(url).hostname);
  } catch {
    registeredHost = null;
  }
  if (!registeredHost) return null;
  for (const [, allowedHosts, blockedHosts] of sources) {
    const owner = {
      originalUrl: url,
      registeredHost,
      publication: { source: { allowedHosts, blockedHosts } },
    } satisfies PublicationImageSourceOwner;
    if (
      parsePublicationImageOrigin(
        url,
        owner.publication.source,
        owner.registeredHost,
      )
    ) {
      return owner;
    }
  }
  return null;
}

export function publicationImageR2Key(hash: string) {
  return `${PUBLICATION_IMAGE_R2_PREFIX}${hash}`;
}

function normalizeEtag(etag: string) {
  const trimmed = etag.trim();
  if (trimmed.startsWith('W/"') || trimmed.startsWith('"')) return trimmed;
  return `"${trimmed.replaceAll('"', "")}"`;
}

function requestMatchesEtag(request: Request, etag: string) {
  const value = request.headers.get("If-None-Match");
  if (!value) return false;
  return value.split(",").some((candidate) => {
    const normalized = candidate.trim().replace(/^W\//, "");
    return normalized === "*" || normalized === etag;
  });
}

function imageContentTypeFromPath(value: string) {
  const path = value.split("?", 1)[0] ?? value;
  const dot = path.lastIndexOf(".");
  return dot < 0
    ? undefined
    : EXTENSION_CONTENT_TYPES[path.slice(dot).toLowerCase()];
}

function normalizeRasterContentType(value: string | null | undefined) {
  const type = value?.split(";", 1)[0]?.trim().toLowerCase();
  return type && RASTER_CONTENT_TYPES.has(type) ? type : undefined;
}

function imageResponseHeaders(etag?: string) {
  const headers = new Headers(PUBLICATION_IMAGE_CACHE_HEADERS);
  if (etag) headers.set("ETag", etag);
  headers.set("X-Content-Type-Options", "nosniff");
  return headers;
}

async function readLimitedBody(
  response: Request | Response,
  signal: AbortSignal,
) {
  const declaredLength = Number(response.headers.get("Content-Length"));
  if (
    Number.isFinite(declaredLength) &&
    declaredLength >= 0 &&
    declaredLength > PUBLICATION_IMAGE_MAX_BYTES
  ) {
    await response.body?.cancel().catch(() => undefined);
    throw new PublicationImageOriginError(
      "response_too_large",
      `Publication image response exceeds ${PUBLICATION_IMAGE_MAX_BYTES} bytes`,
    );
  }
  if (!response.body) {
    throw new PublicationImageOriginError(
      "empty_body",
      "Publication image origin returned an empty body",
    );
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      total += chunk.value.byteLength;
      if (total > PUBLICATION_IMAGE_MAX_BYTES) {
        await reader.cancel();
        throw new PublicationImageOriginError(
          "response_too_large",
          `Publication image response exceeds ${PUBLICATION_IMAGE_MAX_BYTES} bytes`,
        );
      }
      chunks.push(chunk.value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    if (error instanceof PublicationImageOriginError) throw error;
    throw new PublicationImageOriginError(
      signal.aborted ? "timeout" : "body_read_failed",
      "Failed to read publication image from origin",
      { cause: error },
    );
  }
  if (total === 0) {
    throw new PublicationImageOriginError(
      "empty_body",
      "Publication image origin returned an empty body",
    );
  }

  const first = chunks[0];
  if (chunks.length === 1 && first?.buffer instanceof ArrayBuffer) {
    return new Uint8Array(first.buffer, first.byteOffset, total);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function parseOriginRetryAfter(value: string | null) {
  if (!value) return undefined;
  if (/^[0-9]+$/.test(value)) {
    const seconds = Number(value);
    return Number.isSafeInteger(seconds) ? seconds : undefined;
  }
  // The obsolete asctime form has an implicit UTC timezone.
  const date = value.includes(",") ? value : `${value} GMT`;
  if (!/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?:[a-z]*,| ).+ GMT$/i.test(date))
    return undefined;
  const retryAt = Date.parse(date);
  if (!Number.isFinite(retryAt)) return undefined;
  return Math.ceil((retryAt - Date.now()) / 1000);
}

async function fetchPublicationImage(
  initialUrl: URL,
  source: PublicationImageSourceOwner["publication"]["source"],
  registeredHost: string,
  requiredHost?: string,
) {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    PUBLICATION_IMAGE_FETCH_TIMEOUT_MS,
  );
  let currentUrl = initialUrl;
  try {
    for (
      let redirect = 0;
      redirect <= PUBLICATION_IMAGE_MAX_REDIRECTS;
      redirect += 1
    ) {
      if (
        !parsePublicationImageOrigin(
          currentUrl.toString(),
          source,
          registeredHost,
        )
      ) {
        throw new PublicationImageOriginError(
          "redirect_disallowed",
          "Publication image redirect target is not allowed",
        );
      }
      if (requiredHost && normalizeHost(currentUrl.hostname) !== requiredHost) {
        throw new PublicationImageOriginError(
          "serial_archive_required",
          "Publication image requires a serial origin fetch",
        );
      }
      let response: Response;
      try {
        response = await fetch(currentUrl, {
          redirect: "manual",
          signal: controller.signal,
        });
      } catch (error) {
        throw new PublicationImageOriginError(
          controller.signal.aborted ? "timeout" : "fetch_failed",
          "Failed to fetch publication image from origin",
          { cause: error },
        );
      }

      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel().catch(() => undefined);
        if (redirect === PUBLICATION_IMAGE_MAX_REDIRECTS) {
          throw new PublicationImageOriginError(
            "redirect_limit",
            "Publication image origin redirected too many times",
          );
        }
        const location = response.headers.get("Location");
        if (!location) {
          throw new PublicationImageOriginError(
            "redirect_missing_location",
            "Publication image origin returned a redirect without a location",
          );
        }
        try {
          currentUrl = new URL(location, currentUrl);
        } catch {
          throw new PublicationImageOriginError(
            "redirect_invalid",
            "Publication image origin returned an invalid redirect",
          );
        }
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new PublicationImageOriginError(
          "upstream_status",
          `Publication image origin responded ${response.status}`,
          {
            upstreamStatus: response.status,
            retryAfterSeconds:
              response.status === 429
                ? parseOriginRetryAfter(response.headers.get("Retry-After"))
                : undefined,
          },
        );
      }

      const declaredContentType = response.headers.get("Content-Type");
      const acceptedContentType = declaredContentType
        ? normalizeRasterContentType(declaredContentType)
        : imageContentTypeFromPath(currentUrl.toString());
      if (!acceptedContentType) {
        await response.body?.cancel().catch(() => undefined);
        throw new PublicationImageOriginError(
          "content_type",
          "Publication image origin returned a non-raster content type",
        );
      }
      const bytes = await runCloudflareTraceSpan(
        "publication.image.read_body",
        { "publication.image.redirect_count": redirect },
        async (span) => {
          const bytes = await readLimitedBody(response, controller.signal);
          span?.setAttribute("publication.image.bytes", bytes.byteLength);
          return bytes;
        },
      );
      const contentType = detectRasterContentType(bytes);
      if (!contentType) {
        throw new PublicationImageOriginError(
          "content_type",
          "Publication image body has no supported raster signature",
        );
      }
      return { bytes, contentType };
    }
  } finally {
    clearTimeout(timeout);
  }
  throw new PublicationImageOriginError(
    "redirect_limit",
    "Publication image origin redirected too many times",
  );
}

function requirePublicationsBucket() {
  const bucket = getCloudflareR2PublicationsBucket();
  if (!bucket) {
    throw new PublicationImageStorageUnavailableError(
      "R2_PUBLICATIONS binding is required",
    );
  }
  return bucket;
}

function isArchivedImage(object: CloudflareR2Object | null) {
  return (
    object !== null &&
    object.size > 0 &&
    object.size <= PUBLICATION_IMAGE_MAX_BYTES &&
    normalizeRasterContentType(object.httpMetadata?.contentType) !== undefined
  );
}

function storePublicationImage(
  bucket: CloudflareR2Bucket,
  key: string,
  bytes: Uint8Array<ArrayBuffer>,
  contentType: string,
  previousEtag?: string,
) {
  return bucket.put(key, bytes, {
    httpMetadata: { contentType },
    onlyIf: previousEtag
      ? { etagMatches: previousEtag }
      : { etagDoesNotMatch: "*" },
  });
}

export async function listPublicationImagesForArchive(
  after: string,
  limit: number,
) {
  // Keep the owner check per image so the ordered scan can stop at the page limit.
  const rows = await prisma.$queryRaw<Array<{ id: string; url: string }>>`
    SELECT image.id, image.url
    FROM "PublicationImageSource" image
    WHERE image.id > ${after}
      AND (
        SELECT true
        FROM "PublicationRevisionImageSource" ref
        JOIN "PublicationRevision" revision ON revision.id = ref."revisionId"
        JOIN "Publication" publication ON publication.id = revision."publicationId"
          AND publication."currentRevisionId" = revision.id
        WHERE ref."imageSourceId" = image.id
          AND NOT revision."isTombstone"
          AND publication."deletedAt" IS NULL
          AND revision."publicationType" IN ('news', 'notice')
          AND publication."publicationType" IN ('news', 'notice')
        LIMIT 1
      )
    ORDER BY image.id
    LIMIT ${limit + 1}
  `;
  const bucket = requirePublicationsBucket();
  const page = rows.slice(0, limit);
  const listing =
    page.length > 1
      ? await bucket
          .list({
            prefix: PUBLICATION_IMAGE_R2_PREFIX,
            startAfter: after ? publicationImageR2Key(after) : undefined,
            limit: page.length,
            include: ["httpMetadata"],
          })
          .catch(() => null)
      : null;
  const listedObjects = new Map(
    listing?.objects.map((object) => [object.key, object]),
  );
  const lastListedKey = listing?.objects.at(-1)?.key;
  const images: Array<{ hash: string; host: string; archived: boolean }> = [];
  for (let i = 0; i < page.length; i += 6) {
    const batch = await Promise.all(
      page.slice(i, i + 6).map(async ({ id, url }) => {
        let host: string | null;
        try {
          host = normalizeHost(new URL(url).hostname);
        } catch {
          return null;
        }
        if (!host) return null;
        const key = publicationImageR2Key(id);
        // A truncated listing only proves absence up to its last object.
        const covered =
          listing &&
          (!listing.truncated ||
            (lastListedKey !== undefined && key <= lastListedKey));
        return {
          hash: id,
          host,
          archived: isArchivedImage(
            covered ? (listedObjects.get(key) ?? null) : await bucket.head(key),
          ),
        };
      }),
    );
    for (const image of batch) {
      if (image) images.push(image);
    }
  }
  return {
    images,
    nextAfter: rows.length > page.length ? (page.at(-1)?.id ?? null) : null,
  };
}

export async function archivePublicationImage(
  hash: string,
  upload?: {
    request: Request;
    sha256: string;
    size: number;
    contentType: string;
  },
  expectedHost?: string,
) {
  const owner = await findImageSource(hash);
  if (!owner || (await imageUrlHash(owner.originalUrl)) !== hash)
    return "not_found";
  const source = owner.publication.source;
  const origin = parsePublicationImageOrigin(
    owner.originalUrl,
    source,
    owner.registeredHost,
  );
  if (!origin) return "not_found";
  const requiredHost =
    expectedHost === undefined ? undefined : normalizeHost(expectedHost);
  if (
    requiredHost === null ||
    (requiredHost && normalizeHost(origin.hostname) !== requiredHost)
  ) {
    return "serial_archive_required";
  }

  const bucket = requirePublicationsBucket();
  const key = publicationImageR2Key(hash);
  const previous = await bucket.head(key);
  if (isArchivedImage(previous)) {
    await upload?.request.body?.cancel().catch(() => undefined);
    return "already_archived";
  }

  let image: { bytes: Uint8Array<ArrayBuffer>; contentType: string };
  if (upload) {
    if (!normalizeRasterContentType(upload.contentType)) return "invalid_image";
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = await readLimitedBody(upload.request, upload.request.signal);
    } catch (error) {
      if (error instanceof PublicationImageOriginError) return "invalid_image";
      throw error;
    }
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const checksum = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    if (bytes.byteLength !== upload.size || checksum !== upload.sha256) {
      return "invalid_image";
    }
    const contentType = detectRasterContentType(bytes);
    if (!contentType) return "invalid_image";
    image = { bytes, contentType };
  } else {
    image = await fetchPublicationImage(
      origin,
      source,
      owner.registeredHost,
      requiredHost,
    );
  }

  const stored = await storePublicationImage(
    bucket,
    key,
    image.bytes,
    image.contentType,
    previous?.etag,
  );
  return stored === null ? "already_archived" : "archived";
}

export async function getPublicationImageResponse(input: {
  request: Request;
  hash: string;
  defer?: (promise: Promise<unknown>) => void;
}) {
  const record = await runCloudflareTraceSpan(
    "publication.image.find_source",
    {},
    () => findImageSource(input.hash),
  );
  if (!record) return null;
  const originalUrl = record.originalUrl;
  const source = record.publication.source;
  const originUrl = parsePublicationImageOrigin(
    originalUrl,
    source,
    record.registeredHost,
  );
  if (!originUrl || (await imageUrlHash(originalUrl)) !== input.hash) {
    return null;
  }

  const bucket = requirePublicationsBucket();
  const key = publicationImageR2Key(input.hash);
  const condition = input.request.headers.get("If-None-Match");
  const validCondition =
    condition &&
    /^(?:\*|(?:W\/)?"[^"\s,]*"(?:\s*,\s*(?:W\/)?"[^"\s,]*")*)$/.test(condition);
  const options = validCondition
    ? { onlyIf: new Headers({ "If-None-Match": condition }) }
    : undefined;
  const readObject = () =>
    options ? bucket.get(key, options) : bucket.get(key);
  const object = await readObject().catch(async (error: unknown) => {
    // R2 appends its ServiceUnavailable code to the binding error message.
    if (!(error instanceof Error) || !error.message.endsWith("(10043)")) {
      throw error;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    return readObject();
  });
  if (object) {
    const contentType = normalizeRasterContentType(
      object.httpMetadata?.contentType,
    );
    if (contentType && object.size <= PUBLICATION_IMAGE_MAX_BYTES) {
      if (
        object.etag &&
        requestMatchesEtag(input.request, normalizeEtag(object.etag))
      ) {
        await object.body?.cancel();
        return new Response(null, {
          status: 304,
          headers: imageResponseHeaders(normalizeEtag(object.etag)),
        });
      }
      const headers = imageResponseHeaders(
        object.etag ? normalizeEtag(object.etag) : undefined,
      );
      headers.set("Content-Type", contentType);
      headers.set("Content-Length", String(object.size));
      if (object.body) return new Response(object.body, { headers });
    }
    await object.body?.cancel();
  }

  const { bytes, contentType } = await fetchPublicationImage(
    originUrl,
    source,
    record.registeredHost,
  );
  const store = storePublicationImage(
    bucket,
    key,
    bytes,
    contentType,
    object?.etag,
  );
  const persist = store.catch((error: unknown) => {
    logAppEvent(
      "error",
      "Failed to cache publication image in R2",
      { source: "publication-image", hash: input.hash },
      error,
    );
  });
  if (input.defer) {
    input.defer(persist);
  } else {
    await persist;
  }

  const headers = imageResponseHeaders();
  headers.set("Content-Type", contentType);
  headers.set("Content-Length", String(bytes.byteLength));
  return new Response(bytes, { headers });
}
