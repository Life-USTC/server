import type { IntegerFilter } from "@/lib/query-filter-helpers";
import { normalizeCatalogFilters } from "./catalog-query-filters";

export type TeacherListFilters = {
  departmentId?: IntegerFilter;
  departmentIds?: number[];
  teacherTitleIds?: number[];
  teacherTitleId?: IntegerFilter;
  search?: string;
  name?: string;
  code?: string;
  email?: string;
  sectionCount?: string | number;
  sectionCountOp?: string;
  sectionCountMax?: string | number;
};
export const normalizeTeacherFilters = (filters: TeacherListFilters) =>
  normalizeCatalogFilters(filters, ["departmentId", "teacherTitleId"]);
