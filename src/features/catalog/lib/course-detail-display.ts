import { formatMessage } from "@/shared/lib/format-message";
import {
  type CatalogNamed,
  catalogLocalizedDisplayName,
  catalogLocalizedNames,
  catalogPrimaryName,
  catalogSecondaryName,
} from "./catalog-list-display";

export function buildCatalogDetailHeader(
  entity: CatalogNamed,
  locale: string,
  titleTemplate: string,
  courseCode?: string,
) {
  const primary = catalogPrimaryName(entity);
  const secondary = catalogSecondaryName(entity);
  const name = catalogLocalizedDisplayName(entity, locale) || courseCode || "";
  const english = locale === "en-us";
  const labels = english
    ? { course: "Course", teacher: "Teacher" }
    : { course: "课程", teacher: "教师" };
  return {
    title: primary || name,
    documentTitle: `${formatMessage(titleTemplate, { name })} - Life@USTC`,
    eyebrow: courseCode === undefined ? labels.teacher : labels.course,
    courseCode,
    secondaryTitle: english && secondary !== primary ? secondary : "",
  };
}

export function teacherNames(teachers: CatalogNamed[], locale?: string | null) {
  return catalogLocalizedNames(teachers, locale);
}
