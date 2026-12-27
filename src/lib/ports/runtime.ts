/**
 * Feature-facing Cloudflare runtime accessors.
 * Concrete wiring lives in `src/lib/adapters/cloudflare-runtime.ts`.
 */
export {
  type CloudflareAnalyticsEngineDataset,
  type CloudflareCache,
  type CloudflareKVNamespace,
  type CloudflareQueue,
  type CloudflareR2Bucket,
  type CloudflareTraceSpan,
  getCloudflareAiGatewayFetch,
  getCloudflareAnalyticsEngineDataset,
  getCloudflareCalendarExportRebuildQueue,
  getCloudflareCalendarExportsNamespace,
  getCloudflareCatalogGenerationNamespace,
  getCloudflareNamedCache,
  getCloudflareOtlp,
  getCloudflarePublicCacheNamespace,
  getCloudflareR2PublicationsBucket,
  getCloudflareRuntimeContext,
  getCloudflareRuntimeTaskScheduler,
  getCloudflareSemesterReadConnectionString,
  getPublicationVectorBindings,
  invalidateCloudflareCatalogRepresentations,
  runCloudflareTraceSpan,
} from "../adapters/cloudflare-runtime";
