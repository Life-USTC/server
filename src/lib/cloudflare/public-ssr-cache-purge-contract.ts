/**
 * Wire contract for the internal Workers-cache purge endpoint.
 *
 * The Bridge image copies this module from its pinned Server revision. Keep it
 * free of imports so the Worker and importer use the same wire contract.
 */

/** Internal, non-public route. `/_internal` never enters the public SSR cache. */
export const PUBLIC_SSR_CACHE_PURGE_PATH = "/_internal/edge-cache/purge";

/** Shared-secret header, mirroring `X-Publication-Ingestion-Secret`. */
export const PUBLIC_SSR_CACHE_PURGE_SECRET_HEADER = "X-Edge-Cache-Purge-Secret";

/** Worker secret holding the expected value of the header above. */
export const PUBLIC_SSR_CACHE_PURGE_SECRET_ENV = "EDGE_CACHE_PURGE_SECRET";

/** Origin the loader posts to; already configured for the Worker itself. */
export const PUBLIC_SSR_CACHE_PURGE_ORIGIN_ENV = "APP_PUBLIC_ORIGIN";
