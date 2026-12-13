import type {
  SectionCompactDto,
  SectionSummaryDto,
} from "@/features/catalog/lib/academic-section-list-response-schemas";
import {
  extractSubscriptionSectionCodes,
  matchSubscriptionSectionCodes,
} from "@/features/subscriptions/lib/subscription-import-client";
import { apiClient } from "@/lib/api/client";
import { paginatedSectionResponseSchema } from "@/lib/api/schemas/academic-paginated-response-schemas";
import type { WorkspaceSubscriptionsCopy } from "./workspace-controller-types";

export const QUICK_SEARCH_LIMIT = 20;

export type SubscriptionMatches = {
  sections: (SectionCompactDto | SectionSummaryDto)[];
  unmatchedCodes: string[];
  suggestions: Record<string, string[]>;
};

export async function findSubscriptionSections(input: {
  mode: "quick" | "bulk";
  semesterId: string;
  text: string;
  locale: string;
  signal: AbortSignal;
  copy: WorkspaceSubscriptionsCopy["bulkImport"];
}): Promise<SubscriptionMatches | null> {
  const { mode, text, signal, semesterId, copy } = input;
  if (mode === "bulk") {
    const codes = extractSubscriptionSectionCodes(text);
    if (!codes.length) return null;
    return matchSubscriptionSectionCodes({
      codes,
      semesterId: Number(semesterId),
      fetchFailedMessage: copy.fetchFailed,
      signal,
    });
  }

  const result = await apiClient.GET<unknown>("/api/catalog/sections", {
    params: {
      query: {
        locale: input.locale,
        pageSize: QUICK_SEARCH_LIMIT,
        search: text.trim(),
        semesterId,
      },
    },
    signal,
  });
  if (!result.response.ok) throw new Error(copy.fetchFailed);
  const { data } = paginatedSectionResponseSchema.parse(result.data);
  return {
    sections: data,
    unmatchedCodes: [],
    suggestions: {},
  };
}
