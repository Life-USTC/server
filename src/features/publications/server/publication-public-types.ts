import type { PublicationsQuery } from "@/features/publications/lib/publication-read-request-schemas";
import type { PublicationSourceOrganizationLevel } from "@/features/publications/lib/publication-source-levels";
import type { PublicationObject } from "@/generated/prisma/client";
import type { normalizePagination } from "@/lib/pagination";

export type PublicationReadFilters = {
  type?: PublicationsQuery["type"];
  keyword?: string;
  /**
   * Source ids to include (issue #1069). Named for its `source` query
   * parameter rather than pluralized so a validated `publicationsQuerySchema`
   * output is still a `PublicationReadFilters` and can be passed straight
   * through by the REST route and the page loader.
   */
  source?: PublicationsQuery["source"];
  /** Source organization levels to include; ANDs with `source`. */
  organizationLevel?: PublicationsQuery["organizationLevel"];
  query?: PublicationsQuery["query"];
  /**
   * Opt-in reprint folding (issue #1068). When true, the list groups
   * same-article reprints across news.ustc.edu.cn sections/columns by
   * (normalized title, published date) and returns one representative row
   * per group. Defaults to false (unfolded) — this is an explicit product
   * choice, not yet a settled default; see the PR description.
   */
  fold?: boolean;
};

export type PublicationReadPagination = Pick<
  ReturnType<typeof normalizePagination>,
  "page" | "pageSize" | "skip"
>;

export type PublicPublicationObject = {
  kind: PublicationObject["kind"];
  sha256: string;
  size: number;
  contentType: string;
  status: "verified" | "linked";
  url: string;
  sortOrder: number | null;
  altText: string | null;
  filename: string | null;
  sourceUrl: string | null;
};

export type PublicPublicationImage = {
  id: string;
  url: string;
  altText: string | null;
  title: string | null;
  caption: string | null;
};

export type PublicPublicationSource = {
  id: string;
  name: string;
  organizationLevel: PublicationSourceOrganizationLevel;
};

export type PublicPublicationRevisionSummary = {
  id: string;
  revisionHash: string;
  observedAt: Date;
  title: string;
  author: string | null;
  reporter: string | null;
  editor: string | null;
  originalPublisher: string | null;
  publishedAt: Date | null;
  updatedAtSource: Date | null;
  category: string | null;
  summary: string | null;
  sourcePageUrl: string | null;
};

/**
 * Present when the list was requested with fold=1 and this row represents a
 * group of 2+ reprints (same normalized title + published date). Absent
 * (rather than `{ siblingCount: 0 }`) for singleton groups and always absent
 * when fold was not requested, so the unfolded response shape is unchanged.
 */
export type PublicPublicationFoldSummary = {
  siblingCount: number;
};

export type PublicPublicationListItem = {
  id: string;
  topics: string[];
  canonicalUrl: string;
  publicationType: "news" | "notice";
  source: PublicPublicationSource;
  revision: PublicPublicationRevisionSummary;
  objects: PublicPublicationObject[];
  foldGroup?: PublicPublicationFoldSummary;
};

/** A sibling reprint of the same article surfaced on the detail page. */
export type PublicPublicationSibling = {
  id: string;
  canonicalUrl: string;
  source: PublicPublicationSource;
  publishedAt: Date | null;
};

export type PublicPublicationDetail = {
  id: string;
  topics: string[];
  canonicalUrl: string;
  publicationType: "news" | "notice";
  source: PublicPublicationSource;
  renderedBodyHtml: string;
  revision: PublicPublicationRevisionSummary & {
    images: PublicPublicationImage[];
    bodyText: string | null;
    bodyMarkdown: string | null;
    extractionMethod: string | null;
    classifierVersion: string | null;
    objects: PublicPublicationObject[];
  };
  /**
   * Other publications sharing this article's normalized title and
   * published date (see issue #1068) — i.e. the same article reprinted
   * under another news.ustc.edu.cn section/column. Always computed
   * (independent of the list `fold` parameter) and empty when there are no
   * siblings.
   */
  alsoPublishedIn: PublicPublicationSibling[];
};

export type PublicPublicationList = {
  data: PublicPublicationListItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};
