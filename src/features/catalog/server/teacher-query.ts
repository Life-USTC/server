import type { Prisma } from "@/generated/prisma/client";
import { type IntegerFilter, ilike } from "@/lib/query-filter-helpers";
import {
  catalogIdCondition,
  normalizeCatalogFilters,
} from "./catalog-query-filters";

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

export function buildTeacherWhere(input: TeacherListFilters) {
  const where: Prisma.TeacherWhereInput = {};
  const departmentId = catalogIdCondition(input.departmentId);
  const teacherTitleId = catalogIdCondition(input.teacherTitleId);
  if (departmentId !== undefined) where.departmentId = departmentId;
  if (teacherTitleId !== undefined) where.teacherTitleId = teacherTitleId;
  if (input.search)
    where.OR = [
      { nameCn: ilike(input.search) },
      { nameEn: ilike(input.search) },
      { code: ilike(input.search) },
    ];
  if (input.name)
    where.AND = [
      { OR: [{ nameCn: ilike(input.name) }, { nameEn: ilike(input.name) }] },
    ];
  if (input.code) where.code = ilike(input.code);
  if (input.email) where.email = ilike(input.email);
  return where;
}
