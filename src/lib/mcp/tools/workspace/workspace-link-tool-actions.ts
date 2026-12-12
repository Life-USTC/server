import type { AuthInfo } from "@modelcontextprotocol/server";
import { filterCatalogLinks } from "@/features/catalog-links/lib/catalog-link-search";
import {
  type CatalogLinkSummary,
  getPublicCatalogLinksData,
} from "@/features/catalog-links/server/catalog-link-data";
import {
  getWorkspaceLinkPinnedSlugs,
  MAX_PINNED_LINKS,
  resolveCatalogLinkBySlug,
  updateWorkspaceLinkPinState,
} from "@/features/catalog-links/server/catalog-link-service";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import {
  getUserId,
  jsonToolResult,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";

type ToolExtra = { http?: { authInfo?: AuthInfo } };
type McpModeInput = Parameters<typeof resolveMcpMode>[0];
function normalizeCatalogLinkQuery(query: string | undefined) {
  const normalized = query?.trim().replace(/\s+/g, " ");
  return normalized ? normalized : null;
}

function catalogLinkToolSummary(link: CatalogLinkSummary) {
  return {
    slug: link.slug,
    title: link.title,
    url: link.url,
    description: link.description,
    icon: link.icon,
    group: link.group,
  };
}

export async function listCatalogLinksTool({
  locale = DEFAULT_LOCALE,
  query,
  page,
  limit,
  mode,
}: {
  query?: string;
  locale?: AppLocale;
  page?: number;
  limit?: number;
  mode?: McpModeInput;
}) {
  const resolvedMode = resolveMcpMode(mode);
  const data = getPublicCatalogLinksData(locale);
  const normalizedQuery = normalizeCatalogLinkQuery(query);
  const links = filterCatalogLinks(data.catalogLinks, normalizedQuery ?? "");
  const {
    page: currentPage,
    pageSize,
    skip,
  } = normalizePagination({
    page,
    pageSize: limit,
  });
  const { data: pageLinks, pagination } = buildPaginatedResponse(
    links.slice(skip, skip + pageSize),
    currentPage,
    pageSize,
    links.length,
  );

  return jsonToolResult(
    {
      success: true,
      query: normalizedQuery,
      total: data.catalogLinks.length,
      returned: pageLinks.length,
      links: pageLinks.map(catalogLinkToolSummary),
      pagination,
    },
    { mode: resolvedMode },
  );
}

export async function listWorkspaceLinkPinsTool(
  { mode }: { mode?: McpModeInput },
  extra: ToolExtra,
) {
  const pinnedSlugs = await getWorkspaceLinkPinnedSlugs(
    getUserId(extra.http?.authInfo),
  );
  return jsonToolResult(
    { success: true, pinnedSlugs, maxPinnedLinks: MAX_PINNED_LINKS },
    { mode: resolveMcpMode(mode) },
  );
}

export async function setWorkspaceLinkPinStateTool(
  {
    action,
    slug,
    mode,
  }: {
    action: "pin" | "unpin";
    slug: string;
    mode?: McpModeInput;
  },
  extra: ToolExtra,
) {
  const resolvedMode = resolveMcpMode(mode);
  const userId = getUserId(extra.http?.authInfo);
  const link = resolveCatalogLinkBySlug(slug);

  if (!link) {
    const pinnedSlugs = await getWorkspaceLinkPinnedSlugs(userId);
    return jsonToolResult(
      {
        success: false,
        error: "invalid_slug",
        message: `Unknown catalog link slug: ${slug}`,
        slug,
        pinnedSlugs,
        maxPinnedLinks: MAX_PINNED_LINKS,
      },
      { mode: resolvedMode },
    );
  }

  const pinnedSlugs = await updateWorkspaceLinkPinState({
    action,
    slug: link.slug,
    userId,
  });

  return jsonToolResult(
    {
      success: true,
      action,
      slug: link.slug,
      pinnedSlugs,
      maxPinnedLinks: MAX_PINNED_LINKS,
    },
    { mode: resolvedMode },
  );
}
