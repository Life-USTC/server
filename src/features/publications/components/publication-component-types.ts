import type { PublicationSourceOrganizationLevel } from "@/features/publications/lib/publication-source-levels";
import type {
  PublicPublicationList,
  PublicPublicationListItem,
  PublicPublicationObject,
} from "@/features/publications/server/publication-public-read-service";
import type {
  PublicPublicationSourceDirectory,
  PublicPublicationSourceSummary,
} from "@/features/publications/server/publication-source-directory-service";
import type { EndlessScrollLabels } from "@/lib/navigation/endless-list.svelte";
import type { TableFilterLabels } from "@/lib/table-filters";

export type PublicationListFilters = {
  type?: "news" | "notice";
  /** Selected source ids; named after the `source` query parameter. */
  source?: string[];
  /** Selected source organization levels. */
  organizationLevel?: PublicationSourceOrganizationLevel[];
  query?: string;
  fold?: boolean;
};

/** One selectable entry in the list page's source filter. */
export type PublicationSourceOption = {
  id: string;
  name: string;
  organizationLevel: PublicationSourceOrganizationLevel;
};

export type PublicationListPageData = {
  hasPublications: boolean;
  publications: {
    pagination:
      | PublicPublicationList["pagination"]
      | { page: number; pageSize: number; hasNextPage: boolean };
    data: (Pick<
      PublicPublicationListItem,
      "id" | "publicationType" | "source" | "foldGroup"
    > & {
      revision: Pick<
        PublicPublicationListItem["revision"],
        "title" | "summary" | "publishedAt" | "updatedAtSource"
      >;
    })[];
  };
  filters: PublicationListFilters;
  sourceOptions: PublicationSourceOption[];
};

export type PublicationSourceDirectoryPageData = {
  directory: PublicPublicationSourceDirectory;
  tableFilterLabels: TableFilterLabels;
  applyFiltersLabel: string;
};

export type PublicationSourceSummary = PublicPublicationSourceSummary;

export type PublicationObject = PublicPublicationObject;

export type PublicationPageCopy = {
  endlessScroll: EndlessScrollLabels;
  title: string;
  pageTitle: string;
  pageDescription: string;
  news: string;
  notice: string;
  all: string;
  publicationType: string;
  headline: string;
  source: string;
  search: string;
  searchPlaceholder: string;
  applyFilters: string;
  clearFilters: string;
  emptyTitle: string;
  noMatchTitle: string;
  noMatchDescription: string;
  newestFirst: string;
  foldedNewestFirst: string;
  pendingFilters: string;
  emptyDescription: string;
  author: string;
  reporter: string;
  editor: string;
  originalPublisher: string;
  imageCaptions: string;
  category: string;
  attachmentNumber: string;
  publishedAt: string;
  updatedAt: string;
  readMore: string;
  sourcePage: string;
  backToList: string;
  attachments: string;
  media: string;
  openAttachment: string;
  noBody: string;
  notFoundTitle: string;
  notFoundDescription: string;
  missingDate: string;
  objectLabels: Record<string, string>;
  foldToggle: string;
  foldSiblingCount: string;
  foldSiblingCountOne: string;
  alsoPublishedIn: string;
  sourcesTitle: string;
  sourcesPageTitle: string;
  sourcesPageDescription: string;
  sourcesTotals: string;
  sourcesEmptyTitle: string;
  sourcesEmptyDescription: string;
  sourcesGroupSummary: string;
  sourceCountOne: string;
  sourceCountOther: string;
  publicationCountOne: string;
  publicationCountOther: string;
  sourceArticleCount: string;
  lastPublishedAt: string;
  neverPublished: string;
  sourceHosts: string;
  viewSourceArticles: string;
  backToSources: string;
  organizationLevel: string;
  organizationLevelFilter: string;
  sourceFilter: string;
  sourceFilterHint: string;
  advancedFilters: string;
  activeFilters: string;
  removeFilter: string;
  searchSources: string;
  sourceSearchEmpty: string;
  articleInformation: string;
  summaryPrefix: string;
  openImage: string;
  imageFailed: string;
  retry: string;
  sourceFilterEmpty: string;
  organizationLevelLabels: Record<PublicationSourceOrganizationLevel, string>;
};
