import type { CatalogLinkSummary } from "@/features/catalog-links/server/catalog-link-data";
import type { getAnonymousHomePageCopy } from "@/lib/shell/page-copy";
import type { AppPageLoadEvent } from "@/lib/shell/page-load-types";

export type { AppPageLoadEvent } from "@/lib/shell/page-load-types";
export type AnonymousHomePageCopy = ReturnType<typeof getAnonymousHomePageCopy>;
export type WorkspacePageLoadEvent = AppPageLoadEvent;

export type CatalogPublicLinks = {
  catalogLinks: CatalogLinkSummary[];
  overviewLinks: CatalogLinkSummary[];
};
