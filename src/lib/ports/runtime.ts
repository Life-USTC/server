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
  getAgentVectorBindings,
  getCloudflareAiGatewayFetch,
  getCloudflareAnalyticsEngineDataset,
  getCloudflareCalendarExportRebuildQueue,
  getCloudflareCalendarExportsNamespace,
  getCloudflareCatalogGenerationNamespace,
  getCloudflareDocumentConverter,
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
export { embedTexts, nearestVectors } from "../adapters/cloudflare-vectors";
