const PUBLICATION_READ_CACHE_CONTROL =
  "public, max-age=0, s-maxage=120, stale-while-revalidate=300";

export const PUBLICATION_READ_CACHE_HEADERS = {
  "Cache-Control": PUBLICATION_READ_CACHE_CONTROL,
  "Cloudflare-CDN-Cache-Control":
    "public, max-age=120, stale-while-revalidate=300",
} as const;

export {
  getPublicPublicationById,
  PublicationReadStorageUnavailableError,
} from "./publication-public-detail";
export {
  hasPublicPublications,
  listPublicationHeadlines,
  listPublicationPreviews,
  listPublications,
  searchPublicationHeadlines,
} from "./publication-public-list";
export { getPublicPublicationObjectResponse } from "./publication-public-objects";
export type {
  PublicationReadFilters,
  PublicationReadPagination,
  PublicPublicationDetail,
  PublicPublicationFoldSummary,
  PublicPublicationImage,
  PublicPublicationList,
  PublicPublicationListItem,
  PublicPublicationObject,
  PublicPublicationRevisionSummary,
  PublicPublicationSibling,
  PublicPublicationSource,
} from "./publication-public-types";
export {
  publicPublicationSqlPredicates,
  publicPublicationWhere,
  publicPublicationWhereSql,
} from "./publication-public-visibility";
