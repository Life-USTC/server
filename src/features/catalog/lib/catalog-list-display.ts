import { formatSemesterName } from "@/lib/text/format-semester-name";
import { formatMessage } from "@/shared/lib/format-message";
import type messages from "../../../../messages/en-us.json";

export function sectionCreditLabel(
  credits: number | string | null | undefined,
  labels: typeof messages.sectionCredits,
) {
  if (credits == null || credits === "") return labels.unknownCredits;
  if (Number(credits) === 1) return labels.oneCredit;
  return formatMessage(labels.creditCount, { count: credits });
}

export type CatalogNamed = {
  nameCn?: string | null;
  nameEn?: string | null;
  namePrimary?: string | null;
  nameSecondary?: string | null;
};

export function catalogPrimaryName(item: CatalogNamed | null | undefined) {
  return item?.namePrimary ?? item?.nameCn ?? "";
}

export function catalogEducationLevelName(
  item: CatalogNamed | null | undefined,
) {
  const name = catalogPrimaryName(item);
  return name ? `${name.charAt(0).toLocaleUpperCase()}${name.slice(1)}` : name;
}

export function catalogSecondaryName(item: CatalogNamed | null | undefined) {
  return item?.nameSecondary ?? item?.nameEn ?? "";
}

/** Display one localized name, falling back only when the translation is missing. */
export function catalogLocalizedDisplayName(
  item: CatalogNamed | null | undefined,
  locale: string | null | undefined,
) {
  return (
    (locale === "en-us" ? item?.nameEn : item?.nameCn) ||
    catalogPrimaryName(item) ||
    catalogSecondaryName(item)
  );
}

export function catalogLocalizedNames(
  items: CatalogNamed[],
  locale: string | null | undefined,
) {
  return items
    .map((item) => catalogLocalizedDisplayName(item, locale))
    .filter(Boolean)
    .join(", ");
}

export function sectionTeacherPreview(
  teachers: readonly CatalogNamed[],
  locale: string,
) {
  const names = teachers
    .slice(0, 2)
    .map((teacher) => catalogLocalizedDisplayName(teacher, locale))
    .filter(Boolean)
    .join(locale === "en-us" ? ", " : "、");
  return teachers.length > 2 ? `${names} +${teachers.length - 2}` : names;
}

export type SectionIdentity = {
  code?: string | null;
  course?: CatalogNamed | null;
  semester?: CatalogNamed | null;
  teachers?: readonly CatalogNamed[] | null;
};

export function sectionSummaryParts(
  section: SectionIdentity,
  locale = "zh-cn",
) {
  const name = (item?: CatalogNamed | null) =>
    item?.namePrimary?.trim() ||
    (locale === "en-us"
      ? item?.nameEn || item?.nameCn
      : item?.nameCn || item?.nameEn
    )?.trim() ||
    "";
  const course = name(section.course) || section.code || "";
  const semester = section.semester?.nameCn || section.semester?.namePrimary;
  const teachers = section.teachers?.map(name).filter(Boolean);
  const english = locale === "en-us";
  const context = [
    semester && formatSemesterName(locale, semester),
    teachers?.join(english ? ", " : "、"),
  ]
    .filter(Boolean)
    .join(english ? ", " : "，");
  if (!context || !course) return [course || context];
  return [course, english ? ` (${context})` : `（${context}）`];
}

export function sectionSummary(section: SectionIdentity, locale = "zh-cn") {
  return sectionSummaryParts(section, locale).join("");
}
