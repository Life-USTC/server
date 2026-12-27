import type { CatalogNamed } from "@/features/catalog/lib/catalog-list-display";
import type messages from "../../../../messages/en-us.json";

export type CourseListLabels = typeof messages.courses;

export type CourseListOptionSource = CatalogNamed & {
  id: string | number;
};

export type CourseListFilterOptions = {
  categories: CourseListOptionSource[];
  classTypes: CourseListOptionSource[];
  educationLevels: CourseListOptionSource[];
};

export type CourseListRow = CatalogNamed & {
  category?: CatalogNamed | null;
  classType?: CatalogNamed | null;
  code: string;
  educationLevel?: CatalogNamed | null;
  jwId: number | string;
};
