import type { AppPageCopy } from "@/lib/shell/page-copy";

type Labels = AppPageCopy["youngEvents"];

// Preserve the school's category values in existing Web filter URLs.
export const youngCategories = {
  standalone: "单次项目",
  series: "系列项目",
  session: "系列场次",
} as const;

export function youngWebCategory(event: {
  category?: string | null;
  categoryCode?: string | null;
  seriesParentYoungId?: string | null;
}) {
  // Sessions and standalone events both use code 0, often with no label.
  if (event.seriesParentYoungId) return youngCategories.session;
  if (event.categoryCode === "1") return youngCategories.series;
  if (event.categoryCode === "0") return youngCategories.standalone;
  // Legacy rows without a category are standalone activities.
  return event.category?.trim() || youngCategories.standalone;
}

export function youngSeriesWithoutSignupWindow(event: {
  category?: string | null;
  applyStartAt: string | null;
  applyEndAt: string | null;
}) {
  return (
    event.category === youngCategories.series &&
    !event.applyStartAt &&
    !event.applyEndAt
  );
}

export function youngCategoryLabel(value: string | null, copy: Labels) {
  switch (value) {
    case youngCategories.series:
      return copy.series;
    case youngCategories.session:
      return copy.session;
    case youngCategories.standalone:
      return copy.standalone;
    default:
      return value;
  }
}

export function youngSessionCount(count: number, copy: Labels) {
  return count === 1
    ? copy.oneSession
    : copy.sessionCount.replace("{count}", String(count));
}
