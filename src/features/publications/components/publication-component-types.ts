import type { PublicationSourceOrganizationLevel } from "@/features/publications/lib/publication-source-levels";
import type { getPublicationPageCopy } from "@/features/publications/server/publication-page-copy";
import type {
  PublicPublicationListItem,
  PublicPublicationObject,
} from "@/features/publications/server/publication-public-read-service";
import type {
  PublicPublicationSourceDirectory,
  PublicPublicationSourceSummary,
} from "@/features/publications/server/publication-source-directory-service";
import type { ListPageBoundary } from "@/lib/navigation/endless-list.svelte";
import type { TableFilterLabels } from "@/lib/table-filters";

export type PublicationListFilters = {
  type?: "news" | "notice";
  keyword?: string;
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
    pagination: ListPageBoundary & { pageSize: number };
    data: (Pick<
      PublicPublicationListItem,
      "id" | "publicationType" | "source" | "foldGroup" | "topics"
    > & {
      organizerHref?: string;
      reviewed?: {
        summary: string;
        tags: string[];
        state?: keyof PublicationPageCopy["campus"]["state"];
        updated: boolean;
      };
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
  publicationType: NonNullable<PublicationListFilters["type"]>;
  tableFilterLabels: TableFilterLabels;
  applyFiltersLabel: string;
};

export type PublicationSourceSummary = PublicPublicationSourceSummary;

export type PublicationObject = PublicPublicationObject;

export type PublicationPageCopy = ReturnType<typeof getPublicationPageCopy>;
