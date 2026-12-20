import { prisma } from "@/lib/db/prisma";
import { logAppEvent } from "@/lib/log/app-logger";
import { getCloudflareR2PublicationsBucket } from "@/lib/ports/runtime";
import { imageContentTypeFromPath } from "@/lib/storage/raster-content-type";
import {
  imageResponseHeaders,
  readCachedImage,
  storeRasterImage,
} from "@/lib/storage/raster-image-cache";
import {
  type ImageReadFailure,
  readRasterImage,
  withImageDeadline,
} from "@/lib/storage/read-raster-image";

const YOUNG_EVENT_IMAGE_ORIGIN = "https://young.ustc.edu.cn/login/";
const YOUNG_EVENT_IMAGE_KEY_PREFIX = "young-events/images/";

export const YOUNG_EVENT_IMAGE_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=31536000, immutable, no-transform",
  "Cloudflare-CDN-Cache-Control": "public, max-age=31536000, immutable",
} as const;

export class YoungEventImageStorageUnavailableError extends Error {
  readonly code = "young_event_image_storage_unavailable";
}

export class YoungEventImageOriginError extends Error {
  readonly code = "young_event_image_origin_error";

  constructor(
    readonly reason: ImageReadFailure | "fetch_failed" | "upstream_status",
    readonly upstreamStatus?: number,
  ) {
    super("Failed to fetch young event image from origin");
  }
}

const IMAGE_PATH_SEGMENT = /^[A-Za-z0-9._~-]+$/;

/**
 * The stored imageUrl is a raw young.ustc.edu.cn `pic` path (for example
 * `group1/M00/31/B5/x.jpg`). Only accept strict relative segments so the value
 * can never escape the origin prefix or the R2 key prefix.
 */
export function normalizeYoungEventImagePath(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const segments = trimmed.split("/");
  for (const segment of segments) {
    if (segment === "." || segment === "..") return null;
    if (!IMAGE_PATH_SEGMENT.test(segment)) return null;
  }
  return trimmed;
}

async function fetchYoungImage(imagePath: string, signal: AbortSignal) {
  let response: Response;
  try {
    response = await fetch(`${YOUNG_EVENT_IMAGE_ORIGIN}${imagePath}`, {
      redirect: "manual",
      signal,
    });
  } catch {
    throw new YoungEventImageOriginError(
      signal.aborted ? "timeout" : "fetch_failed",
    );
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new YoungEventImageOriginError("upstream_status", response.status);
  }
  const image = await readRasterImage(
    response,
    response.headers.get("Content-Type") || imageContentTypeFromPath(imagePath),
    signal,
  );
  if ("reason" in image) throw new YoungEventImageOriginError(image.reason);
  return image;
}

/**
 * Lazily cache an upstream image in R2 and serve it from our own origin.
 * Returns null when the path is not a safe relative pic path.
 *
 * Image bytes are addressed by their upstream path, not by the event that
 * happens to embed them, so poster images and rich-text inline images share
 * one R2 object and one cache entry.
 */
export async function getYoungEventImageByPathResponse(input: {
  request: Request;
  imagePath: string;
  defer?: (promise: Promise<unknown>) => void;
}): Promise<Response | null> {
  const imagePath = normalizeYoungEventImagePath(input.imagePath);
  if (!imagePath) return null;

  const bucket = getCloudflareR2PublicationsBucket();
  if (!bucket) {
    throw new YoungEventImageStorageUnavailableError(
      "R2_PUBLICATIONS binding is required",
    );
  }

  const key = `${YOUNG_EVENT_IMAGE_KEY_PREFIX}${imagePath}`;
  const cached = await readCachedImage(
    bucket,
    key,
    input.request,
    YOUNG_EVENT_IMAGE_CACHE_HEADERS,
    input.defer,
  );
  if ("response" in cached) return cached.response;

  const { bytes, contentType } = await withImageDeadline((signal) =>
    fetchYoungImage(imagePath, signal),
  );
  const store = storeRasterImage(
    bucket,
    key,
    bytes,
    contentType,
    cached.previousEtag,
  );
  if (input.defer) {
    // The deferred write outlives the response; log failures instead of
    // dropping the rejection silently.
    input.defer(
      store.catch((error: unknown) => {
        logAppEvent(
          "error",
          "Failed to cache young event image in R2",
          { source: "young-event-image" },
          error,
        );
      }),
    );
  } else {
    await store;
  }

  const headers = imageResponseHeaders(YOUNG_EVENT_IMAGE_CACHE_HEADERS);
  headers.set("Content-Type", contentType);
  headers.set("Content-Length", String(bytes.byteLength));
  return new Response(bytes, { headers });
}

/** Resolve the current poster without caching the event-to-representation mapping. */
export async function getYoungEventPosterUrl(
  youngId: string,
): Promise<string | null> {
  const record = await prisma.youngEvent.findUnique({
    where: { youngId },
    select: { imageUrl: true },
  });
  return record?.imageUrl ? youngEventImageUrl(record.imageUrl) : null;
}

export function youngEventImageUrl(imagePath: string): string | null {
  const normalized = normalizeYoungEventImagePath(imagePath);
  return normalized ? `/api/catalog/young-events/images/${normalized}` : null;
}
