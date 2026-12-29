import { Prisma } from "@/generated/prisma/client";
import { publicationArchiveImages } from "@/generated/prisma/sql/publicationArchiveImages";
import type { CloudflareR2Object } from "@/lib/adapters/cloudflare-runtime";
import { prisma } from "@/lib/db/prisma";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { prismaStatement } from "@/lib/db/typed-statement";
import { logAppEvent } from "@/lib/log/app-logger";
import {
  getCloudflareR2PublicationsBucket,
  runCloudflareTraceSpan,
} from "@/lib/ports/runtime";
import {
  imageContentTypeFromPath,
  normalizeRasterContentType,
} from "@/lib/storage/raster-content-type";
import {
  archivedImageType,
  imageResponseHeaders,
  readCachedImage,
  storeRasterImage,
} from "@/lib/storage/raster-image-cache";
import {
  type ImageReadFailure,
  RASTER_IMAGE_MAX_BYTES,
  readRasterImage,
  withImageDeadline,
} from "@/lib/storage/read-raster-image";
import {
  hasContentAddressedImageTarget,
  readContentAddressedImageResponse,
} from "./publication-image-reference";
import {
  IMAGE_DIGEST_PATTERN,
  IMAGE_REFERENCE_TYPE,
  isContentAddressedImageReference,
} from "./publication-image-target";
import { publicationTextHash } from "./publication-ingestion-keys";
import { publicationJpegEnd } from "./publication-jpeg";
import {
  archiveLargePublicationImage,
  type PublicationImageUpload,
} from "./publication-large-image";
import { publicPublicationWhereSql } from "./publication-public-visibility";

const PUBLICATION_IMAGE_ORIGIN = "ustc.edu.cn";
const PUBLICATION_IMAGE_R2_PREFIX = "publications/images/url-sha256/";
const PUBLICATION_IMAGE_MAX_REDIRECTS = 5;
export const PUBLICATION_IMAGE_R2_MAX_BYTES = 192 * 1024 * 1024;

// Keep only a retry deadline per URL hash, never a response or an in-flight
// request. Each isolate can forget deadlines independently.
const originRetryAt = new Map<string, number>();
const originRetryDelayMs = 30_000;
const maxOriginDeadlines = 512;

function deferMissingImage(hash: string) {
  deferOriginFailure(hash);
}

function deferOriginFailure(hash: string, delayMs = originRetryDelayMs) {
  originRetryAt.delete(hash);
  if (originRetryAt.size >= maxOriginDeadlines) {
    const oldest = originRetryAt.keys().next().value;
    if (oldest !== undefined) originRetryAt.delete(oldest);
  }
  originRetryAt.set(hash, Date.now() + Math.max(1000, delayMs));
}

/** Image URLs are mutable upstream resources, so responses use a finite
 * cache lifetime and do not advertise content-addressed immutability. The
 * R2 copy is an archival first successful fetch for this URL hash. */
export const PUBLICATION_IMAGE_CACHE_HEADERS = {
  "Cache-Control":
    "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800, no-transform",
  "Cloudflare-CDN-Cache-Control":
    "public, max-age=86400, stale-while-revalidate=604800, no-transform",
} as const;

export { PUBLICATION_IMAGE_MAX_BYTES } from "./publication-large-image";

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
  | ImageReadFailure
  | "fetch_failed"
  | "redirect_disallowed"
  | "serial_archive_required"
  | "redirect_limit"
  | "redirect_missing_location"
  | "redirect_invalid"
  | "upstream_status";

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

async function findImageSource(hash: string) {
  const sources = await withRuntimeDatabaseAdapter("app", async (adapter) => {
    // A withdrawal must take effect even when Hyperdrive query caching is enabled.
    const query = Prisma.sql`
        SELECT image.url, source."allowedHosts", source."blockedHosts"
        FROM "PublicationImageSource" image
        JOIN "PublicationRevisionImageSource" ref ON ref."imageSourceId" = image.id
        JOIN "PublicationRevision" cr ON cr.id = ref."revisionId"
        JOIN "Publication" p ON p.id = cr."publicationId"
          AND p."currentRevisionId" = cr.id
        JOIN "PublicationSource" source ON source.id = p."sourceId"
        WHERE image.id = ${hash} AND ${publicPublicationWhereSql()}
          AND NOW() IS NOT NULL
      `;
    const result = await adapter.queryRaw(prismaStatement(query));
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

// Only the trusted direct writer can create these markers. A matching URL
// alone is insufficient: pin both the source bytes and the stored version.
async function sharedImage(
  marker: CloudflareR2Object,
  read: (key: string) => Promise<CloudflareR2Object | null>,
) {
  if (
    marker.httpMetadata?.contentType !== IMAGE_REFERENCE_TYPE ||
    marker.size !== 64
  )
    return null;
  const meta = marker.customMetadata;
  const hash = meta?.["image-ref"];
  if (
    !meta ||
    !hash ||
    !IMAGE_DIGEST_PATTERN.test(hash) ||
    !IMAGE_DIGEST_PATTERN.test(meta["original-sha256"] ?? "") ||
    !IMAGE_DIGEST_PATTERN.test(meta["stored-sha256"] ?? "") ||
    !meta["target-etag"]
  )
    return null;
  const key = publicationImageR2Key(hash);
  const object = await read(key);
  if (
    object &&
    archivedImageType(object, RASTER_IMAGE_MAX_BYTES) &&
    object.etag === meta["target-etag"] &&
    object.customMetadata?.["original-sha256"] === meta["original-sha256"] &&
    object.customMetadata?.["stored-sha256"] === meta["stored-sha256"]
  ) {
    return { key, object };
  }
  await object?.body?.cancel();
  return null;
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
  return withImageDeadline(async (signal) => {
    let currentUrl = initialUrl;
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
          signal,
        });
      } catch (error) {
        throw new PublicationImageOriginError(
          signal.aborted ? "timeout" : "fetch_failed",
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

      return runCloudflareTraceSpan(
        "publication.image.read_body",
        { "publication.image.redirect_count": redirect },
        async (span) => {
          const image = await readRasterImage(
            response,
            response.headers.get("Content-Type") ||
              imageContentTypeFromPath(currentUrl.toString()),
            signal,
          );
          if (
            "reason" in image ||
            (image.contentType === "image/jpeg" &&
              !publicationJpegEnd(image.bytes))
          ) {
            throw new PublicationImageOriginError(
              "reason" in image ? image.reason : "content_type",
              "Invalid publication image from origin",
            );
          }
          span?.setAttribute("publication.image.bytes", image.bytes.byteLength);
          return image;
        },
      );
    }
    throw new PublicationImageOriginError(
      "redirect_limit",
      "Publication image origin redirected too many times",
    );
  });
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

async function hasArchivedImageReference(
  bucket: ReturnType<typeof requirePublicationsBucket>,
  key: string,
  object: CloudflareR2Object,
) {
  if (isContentAddressedImageReference(object)) {
    return hasContentAddressedImageTarget(
      object,
      key,
      (key) => bucket.get(key),
      (key) => bucket.head(key),
    );
  }
  return Boolean(await sharedImage(object, (key) => bucket.head(key)));
}

export async function listPublicationImagesForArchive(
  after: string,
  limit: number,
) {
  // Keep the owner check per image so the ordered scan can stop at the page limit.
  const rows = await prisma.$queryRawTyped(
    publicationArchiveImages(after, limit + 1),
  );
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
        // A list includes HTTP metadata only. Re-read a marker to validate
        // its target without adding a head request for ordinary images.
        const listed = covered ? listedObjects.get(key) : undefined;
        const object =
          !covered || listed?.httpMetadata?.contentType === IMAGE_REFERENCE_TYPE
            ? await bucket.head(key)
            : (listed ?? null);
        return {
          hash: id,
          host,
          archived: Boolean(
            archivedImageType(object, PUBLICATION_IMAGE_R2_MAX_BYTES) ||
              (object &&
                (await hasArchivedImageReference(bucket, key, object))),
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

// The uploaded file has already passed the size, checksum and JPEG framing
// checks. Match the exact version we inspected again on the conditional put.
async function matchesArchivedPrefix(
  bucket: ReturnType<typeof requirePublicationsBucket>,
  key: string,
  etag: string,
  size: number,
  bytes: Uint8Array,
) {
  const cached = await bucket.get(key);
  if (!cached || cached.etag !== etag || cached.size !== size) {
    await cached?.body.cancel();
    return false;
  }
  const response = new Response(cached.body);
  const image = await withImageDeadline((signal) =>
    readRasterImage(response, "image/jpeg", signal),
  );
  if ("reason" in image && image.reason === "content_type") return false;
  if ("reason" in image || image.bytes.length !== size) {
    throw new Error("Could not verify archived JPEG prefix");
  }
  return image.bytes.every((value, i) => value === bytes[i]);
}

export async function archivePublicationImage(
  hash: string,
  upload?: PublicationImageUpload,
  expectedHost?: string,
) {
  const owner = await findImageSource(hash);
  if (!owner || publicationTextHash(owner.originalUrl) !== hash)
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
  if (previous && previous.size > PUBLICATION_IMAGE_R2_MAX_BYTES) {
    await upload?.request.body?.cancel().catch(() => undefined);
    throw new PublicationImageOriginError(
      "response_too_large",
      "Stored publication image exceeds the archive limit",
    );
  }
  if (previous && (await hasArchivedImageReference(bucket, key, previous))) {
    await upload?.request.body?.cancel().catch(() => undefined);
    return "already_archived";
  }
  if (previous && isContentAddressedImageReference(previous)) {
    await upload?.request.body?.cancel().catch(() => undefined);
    throw new PublicationImageStorageUnavailableError(
      "Content-addressed publication image target unavailable",
    );
  }
  const archivedType = archivedImageType(
    previous,
    PUBLICATION_IMAGE_R2_MAX_BYTES,
  );
  // Only a larger authenticated upload can finish an existing JPEG. Never
  // refresh an archive just because the origin now serves different bytes.
  const alreadyArchived =
    archivedType &&
    (!upload ||
      archivedType !== "image/jpeg" ||
      !previous?.etag ||
      upload.size <= previous.size ||
      previous.size < 3);

  if (upload && upload.size > RASTER_IMAGE_MAX_BYTES) {
    const status = await archiveLargePublicationImage(
      bucket,
      key,
      upload,
      previous,
      alreadyArchived
        ? "keep"
        : archivedType === "image/jpeg"
          ? "repair-jpeg"
          : "store",
    );
    if (status === "unavailable") {
      throw new PublicationImageStorageUnavailableError(
        "Large publication image upload unavailable",
      );
    }
    return status;
  }
  if (alreadyArchived) return "already_archived";
  if (upload && !normalizeRasterContentType(upload.contentType))
    return "invalid_image";

  let image: { bytes: Uint8Array<ArrayBuffer>; contentType: string };
  if (upload) {
    const uploaded = await readRasterImage(
      upload.request,
      upload.contentType,
      upload.request.signal,
    );
    if ("reason" in uploaded) return "invalid_image";
    const { bytes } = uploaded;
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const checksum = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    if (bytes.byteLength !== upload.size || checksum !== upload.sha256) {
      return "invalid_image";
    }
    const end =
      uploaded.contentType === "image/jpeg"
        ? publicationJpegEnd(bytes)
        : undefined;
    if (uploaded.contentType === "image/jpeg" && !end) return "invalid_image";
    if (archivedType && previous?.etag) {
      if (
        !end ||
        end <= previous.size ||
        !(await matchesArchivedPrefix(
          bucket,
          key,
          previous.etag,
          previous.size,
          bytes,
        ))
      ) {
        return "already_archived";
      }
    }
    image = uploaded;
  } else {
    image = await fetchPublicationImage(
      origin,
      source,
      owner.registeredHost,
      requiredHost,
    );
  }

  const stored = await storeRasterImage(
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
  if (!originUrl || publicationTextHash(originalUrl) !== input.hash) {
    return null;
  }

  const bucket = requirePublicationsBucket();
  const key = publicationImageR2Key(input.hash);
  const cached = await readCachedImage(
    bucket,
    key,
    input.request,
    PUBLICATION_IMAGE_CACHE_HEADERS,
    input.defer,
    PUBLICATION_IMAGE_R2_MAX_BYTES,
    async (marker, read) => {
      if (!isContentAddressedImageReference(marker))
        return sharedImage(marker, read);
      const response = await readContentAddressedImageResponse(
        marker,
        key,
        read,
        input.request,
        PUBLICATION_IMAGE_CACHE_HEADERS,
      );
      return response ? { response } : { unavailableReference: true };
    },
  );
  if ("tooLarge" in cached || "unavailableReference" in cached) return null;
  if ("response" in cached) {
    originRetryAt.delete(input.hash);
    return cached.response;
  }

  // Look up the live reference and archive first so a withdrawal or a repair
  // takes effect immediately. An explicit reader retry can probe the origin.
  const deadline = originRetryAt.get(input.hash);
  if (deadline !== undefined) {
    if (
      Date.now() < deadline &&
      new URL(input.request.url).searchParams.get("retry") !== "1" &&
      !/(?:^|,)\s*no-cache\s*(?:,|$)/i.test(
        input.request.headers.get("Cache-Control") ?? "",
      )
    ) {
      return "retry_deferred" as const;
    }
    originRetryAt.delete(input.hash);
  }

  const { bytes, contentType } = await fetchPublicationImage(
    originUrl,
    source,
    record.registeredHost,
  ).catch((error: unknown) => {
    if (error instanceof PublicationImageOriginError) {
      if (
        error.reason === "upstream_status" &&
        (error.upstreamStatus === 404 || error.upstreamStatus === 410)
      ) {
        deferMissingImage(input.hash);
      } else if (
        error.reason === "fetch_failed" ||
        error.reason === "timeout" ||
        error.upstreamStatus === 429 ||
        (error.upstreamStatus !== undefined && error.upstreamStatus >= 500)
      ) {
        deferOriginFailure(input.hash, (error.retryAfterSeconds ?? 30) * 1000);
      }
    }
    throw error;
  });
  const store = storeRasterImage(
    bucket,
    key,
    bytes,
    contentType,
    cached.previousEtag,
  );
  const persist = store.catch((error: unknown) => {
    logAppEvent(
      "error",
      "Failed to cache publication image in R2",
      { source: "publication-image" },
      error,
    );
  });
  if (input.defer) {
    input.defer(persist);
  } else {
    await persist;
  }

  const headers = imageResponseHeaders(PUBLICATION_IMAGE_CACHE_HEADERS);
  headers.set("Content-Type", contentType);
  headers.set("Content-Length", String(bytes.byteLength));
  return new Response(bytes, { headers });
}
