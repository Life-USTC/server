import { error } from "@sveltejs/kit";
import {
  CATALOG_SEARCH_MAX_LENGTH,
  CATALOG_SEARCH_MIN_LENGTH,
} from "@/features/catalog/lib/catalog-list-query";
import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";

export function catalogNotFound(
  locale: AppLocale,
  kind: "courses" | "sections" | "teachers",
): never {
  const copy = getMessages(locale);
  const { title, browse } = copy.notFound[kind];
  error(404, {
    message: title,
    catalogSearch: {
      browse,
      label: copy[kind].searchLabel,
      minlength: CATALOG_SEARCH_MIN_LENGTH,
      maxlength: CATALOG_SEARCH_MAX_LENGTH,
      submit: copy.common.search,
    },
  });
}
