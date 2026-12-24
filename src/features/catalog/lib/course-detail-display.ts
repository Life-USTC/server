import { formatMessage } from "@/shared/lib/format-message";
import {
  type CatalogNamed,
  catalogLocalizedDisplayName,
  catalogLocalizedNames,
} from "./catalog-list-display";

export function buildCatalogDetailHeader(
  entity: CatalogNamed,
  locale: string,
  titleTemplate: string,
  courseCode?: string,
) {
  const name = catalogLocalizedDisplayName(entity, locale) || courseCode || "";
  return {
    title: name,
    documentTitle: `${formatMessage(titleTemplate, { name })} - Life@USTC`,
    courseCode,
  };
}

export function teacherNames(teachers: CatalogNamed[], locale?: string | null) {
  return catalogLocalizedNames(teachers, locale);
}
