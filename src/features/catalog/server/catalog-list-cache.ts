import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import type { AppLocale } from "@/i18n/config";
import { canonicalCacheInput } from "@/lib/cache/cache-key";
import type { PublicRuntimeCacheAnalyticsNamespace } from "@/lib/metrics/analytics-engine";
import { getCanonicalOrigin } from "@/lib/site-url";

type CatalogListKind = "courses" | "schedules" | "sections" | "teachers";

export function catalogListReadCacheKey(input: {
  filters: Readonly<Record<string, unknown>>;
  pagination: { page: number; pageSize: number };
  shape: string;
}) {
  const filters = { ...input.filters };
  // ID selections are sets; sort precedence and other arrays are ordered.
  for (const field of ["ids", "jwIds"] as const) {
    if (Array.isArray(filters[field])) {
      filters[field] = [...new Set(filters[field])].sort(
        (a, b) => Number(a) - Number(b),
      );
    }
  }
  return canonicalCacheInput({ ...input, filters });
}

export function catalogListReadCacheNamespace(
  kind: CatalogListKind,
  locale: AppLocale,
): PublicRuntimeCacheAnalyticsNamespace {
  return `catalog:${kind}-list:${locale}`;
}

export function cachedCatalogListRead<T>(input: {
  cacheInKv?: boolean;
  filters: Readonly<Record<string, unknown>>;
  kind: CatalogListKind;
  load: () => Promise<T>;
  locale: AppLocale;
  pagination: { page: number; pageSize: number };
  shape: string;
}) {
  const namespace = catalogListReadCacheNamespace(input.kind, input.locale);
  return cachedCatalogRuntimeData(
    namespace,
    catalogListReadCacheKey({
      filters: input.filters,
      pagination: input.pagination,
      shape: input.shape,
    }),
    getCanonicalOrigin(),
    input.load,
    { cacheInKv: input.cacheInKv },
  );
}
