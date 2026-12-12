import { filterCatalogLinks } from "@/features/catalog-links/lib/catalog-link-search";
import { getPublicCatalogLinksData } from "@/features/catalog-links/server/catalog-link-data";
import { jsonResponse } from "@/lib/api/helpers";
import { resolvePublicCatalogLocale } from "@/lib/api/routes/request-locale";

export function getCatalogLinksRoute(request: Request) {
  const localeResolution = resolvePublicCatalogLocale(request);
  if (localeResolution instanceof Response) return localeResolution;

  return jsonResponse(
    {
      links: filterCatalogLinks(
        getPublicCatalogLinksData(localeResolution.locale).catalogLinks,
        new URL(request.url).searchParams.get("query") ?? "",
      ).map(({ clickCount: _, isPinned: __, ...link }) => link),
    },
    {
      headers: localeResolution.cacheHeaders,
    },
  );
}
