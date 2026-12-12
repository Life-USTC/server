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
  getCloudflareAnalyticsEngineDataset,
  getCloudflareCalendarExportRebuildQueue,
  getCloudflareCalendarExportsNamespace,
  getCloudflareCatalogDetailCoreNamespace,
  getCloudflareCatalogGenerationNamespace,
  getCloudflareNamedCache,
  getCloudflareR2PublicationsBucket,
  getCloudflareRuntimeContext,
  getCloudflareRuntimeTaskScheduler,
  getCloudflareSemesterReadConnectionString,
  getCloudflareWeatherNamespace,
  invalidateCloudflareCatalogRepresentations,
  runCloudflareTraceSpan,
} from "../adapters/cloudflare-runtime";
